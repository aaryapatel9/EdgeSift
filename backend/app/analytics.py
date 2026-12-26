"""UTC usage summaries from call metadata, independent of opt-in prompt snapshots."""

from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from math import ceil
from typing import Literal

from fastapi import APIRouter, Query, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings
from app.database import DailyUsage, ModelCall, UsageDetail

router = APIRouter(prefix="/api/v1")
ZERO = Decimal(0)


def estimate(
    settings: Settings,
    provider: str,
    model: str,
    inputs: int | None,
    outputs: int | None,
    thinking: int = 0,
    cached: int = 0,
) -> Decimal | None:
    if provider == "mock":
        return ZERO
    rates = settings.gemini_rates.get(model)
    if not rates or inputs is None or outputs is None or cached > inputs:
        return None
    if cached and rates.cached is None:
        return None
    return (
        (inputs - cached) * rates.input
        + cached * (rates.cached or ZERO)
        + (outputs + thinking) * rates.output
    ) / 1_000_000


@dataclass
class Usage:
    calls: int = 0
    errors: int = 0
    input_tokens: int = 0
    output_tokens: int = 0
    thinking: int = 0
    cached: int = 0
    legacy: int = 0
    measured: int = 0
    # Separate billable token sums so rate changes also apply to archived days.
    standard: list[int] = field(default_factory=lambda: [0] * 4)
    discounted: list[int] = field(default_factory=lambda: [0] * 4)
    bins: dict[str, int] = field(default_factory=dict)

    def add(self, call, detail, compact):
        self.calls += 1
        if call.status != "ok":
            self.errors += 1
            return
        bucket = format(call.latency_ms, ".3g") if compact else str(call.latency_ms)
        self.bins[bucket] = self.bins.get(bucket, 0) + 1
        inputs, outputs = call.input_tokens, call.output_tokens
        thinking, cached = (detail.thinking, detail.cached) if detail else (0, 0)
        self.input_tokens += inputs or 0
        self.output_tokens += outputs or 0
        self.thinking += thinking
        self.cached += cached
        if inputs is None or outputs is None:
            return
        self.measured += 1
        if call.provider == "gemini" and detail is None:
            self.legacy += 1
        if cached <= inputs:
            group = self.discounted if cached else self.standard
            group[0] += 1
            group[1] += inputs
            group[2] += outputs + thinking
            group[3] += cached

    def price(self, settings, provider, model):
        if provider == "mock":
            return self.calls - self.errors, ZERO
        priced, cost = 0, ZERO
        for count, inputs, outputs, cached in (self.standard, self.discounted):
            value = estimate(settings, provider, model, inputs, outputs, cached=cached)
            if value is not None:
                cost += value
                priced += count
        return priced, cost


def aggregate(db, start, end, provider="all", compact=False):
    groups = defaultdict(Usage)
    query = (
        select(ModelCall, UsageDetail)
        .outerjoin(UsageDetail)
        .where(ModelCall.created_at >= start, ModelCall.created_at < end)
    )
    if provider != "all":
        query = query.where(ModelCall.provider == provider)
    for call, detail in db.execute(query.execution_options(yield_per=500)):
        groups[call.provider, call.model].add(call, detail, compact)
    return groups


class Totals:
    def __init__(self):
        self.stats = Counter(
            dict.fromkeys(
                (
                    "calls",
                    "errors",
                    "input_tokens",
                    "output_tokens",
                    "thinking",
                    "cached",
                    "legacy",
                    "measured",
                ),
                0,
            )
        )
        self.bins = Counter()
        self.priced = 0
        self.cost = ZERO

    def merge(self, usage, priced, cost):
        for name in self.stats:
            self.stats[name] += getattr(usage, name)
        for key, count in usage.bins.items():
            self.bins[float(key)] += count
        self.priced += priced
        self.cost += cost

    def summary(self):
        n = self.stats["calls"] - self.stats["errors"]
        ranks = [(n + 1) // 2, n // 2 + 1, ceil(n * 0.95)]
        values = []
        seen = 0
        for latency, count in sorted(self.bins.items()):
            seen += count
            while ranks and seen >= ranks[0]:
                values.append(latency)
                ranks.pop(0)
            if not ranks:
                break
        return dict(
            **self.stats,
            unpriced=n - self.priced,
            cost_usd=float(self.cost) if self.priced else None,
            median_ms=(values[0] + values[1]) / 2 if n else None,
            p95_ms=values[-1] if n else None,
        )


@router.get("/analytics")
def analytics(
    request: Request,
    days: int = Query(7, ge=1, le=365),
    provider: Literal["all", "mock", "gemini"] = "all",
):
    now = datetime.now(UTC)
    start = now.replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=days - 1)
    state = request.app.state
    models = defaultdict(Totals)
    total = Totals()
    daily = []
    with Session(state.engine) as db:
        # A consistent snapshot avoids counting both raw and archived data during cleanup.
        if state.engine.dialect.name == "sqlite":
            db.connection().exec_driver_sql("BEGIN")
        failed = select(
            ModelCall.id, ModelCall.created_at, ModelCall.model, ModelCall.latency_ms
        ).where(
            ModelCall.status == "error", ModelCall.created_at >= start, ModelCall.created_at <= now
        )
        if provider != "all":
            failed = failed.where(ModelCall.provider == provider)
        failures = [
            dict(
                id=row.id,
                model=row.model,
                latency_ms=row.latency_ms,
                created_at=row.created_at.replace(tzinfo=UTC),
            )
            for row in db.execute(
                failed.order_by(ModelCall.created_at.desc(), ModelCall.id.desc()).limit(3)
            )
        ]
        saved = defaultdict(dict)
        for row in db.scalars(select(DailyUsage).where(DailyUsage.day >= start.date())):
            saved[row.day][row.provider, row.model] = Usage(**row.metrics)
        for i in range(days):
            day = start + timedelta(days=i)
            groups = saved.pop(day.date(), None)
            if groups is None:
                groups = aggregate(
                    db, day, min(day + timedelta(days=1), now + timedelta(microseconds=1)), provider
                )
            bucket = Totals()
            for (p, m), usage in groups.items():
                if provider != "all" and provider != p:
                    continue
                priced, cost = usage.price(state.settings, p, m)
                for group in (bucket, total, models[p, m]):
                    group.merge(usage, priced, cost)
            daily.append({"date": day.date(), **bucket.summary()})
    return {
        "summary": total.summary(),
        "daily": daily,
        "recent_failures": failures,
        "models": [
            {"provider": p, "model": m, **group.summary()}
            for (p, m), group in sorted(models.items(), key=lambda x: -x[1].stats["calls"])
        ],
        "rates": state.settings.gemini_rates,
    }
