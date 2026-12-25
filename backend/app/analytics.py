"""UTC usage summaries from call metadata, independent of opt-in prompt snapshots."""

from collections import defaultdict
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from math import ceil
from statistics import median
from typing import Literal

from fastapi import APIRouter, Query, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings
from app.database import ModelCall, UsageDetail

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


class Totals:
    def __init__(self):
        self.calls = self.errors = self.inputs = self.outputs = self.thinking = self.cached = 0
        self.legacy = self.unpriced = self.measured = self.priced = 0
        self.latencies: list[float] = []
        self.cost = ZERO

    def add(self, call: ModelCall, detail: UsageDetail | None, cost: Decimal | None):
        self.calls += 1
        if call.status != "ok":
            self.errors += 1
            return
        self.latencies.append(call.latency_ms)
        self.inputs += call.input_tokens or 0
        self.outputs += call.output_tokens or 0
        self.thinking += detail.thinking if detail else 0
        self.cached += detail.cached if detail else 0
        if call.input_tokens is not None and call.output_tokens is not None:
            self.measured += 1
        if cost is None:
            self.unpriced += 1
        else:
            self.cost += cost
            self.priced += 1
            if call.provider == "gemini" and not detail:
                self.legacy += 1

    def summary(self):
        times = sorted(self.latencies)
        return dict(
            calls=self.calls,
            errors=self.errors,
            input_tokens=self.inputs,
            output_tokens=self.outputs,
            thinking=self.thinking,
            cached=self.cached,
            measured=self.measured,
            legacy=self.legacy,
            unpriced=self.unpriced,
            cost_usd=float(self.cost) if self.priced else None,
            median_ms=median(times) if times else None,
            p95_ms=times[ceil(len(times) * 0.95) - 1] if times else None,
        )


@router.get("/analytics")
def analytics(
    request: Request,
    days: int = Query(7, ge=1, le=90),
    provider: Literal["all", "mock", "gemini"] = "all",
):
    now = datetime.now(UTC)
    start = now.replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=days - 1)
    daily = {(start + timedelta(days=i)).date(): Totals() for i in range(days)}
    models = defaultdict(Totals)
    total = Totals()
    state = request.app.state
    query = (
        select(ModelCall, UsageDetail)
        .outerjoin(UsageDetail)
        .where(ModelCall.created_at >= start, ModelCall.created_at <= now)
    )
    if provider != "all":
        query = query.where(ModelCall.provider == provider)
    with Session(state.engine) as session:
        for call, detail in session.execute(query.execution_options(yield_per=500)):
            cost = estimate(
                state.settings,
                call.provider,
                call.model,
                call.input_tokens,
                call.output_tokens,
                detail.thinking if detail else 0,
                detail.cached if detail else 0,
            )
            for group in (total, daily[call.created_at.date()], models[call.provider, call.model]):
                group.add(call, detail, cost)

    return {
        "summary": total.summary(),
        "daily": [{"date": date, **group.summary()} for date, group in daily.items()],
        "models": [
            {"provider": p, "model": m, **group.summary()}
            for (p, m), group in sorted(models.items(), key=lambda item: -item[1].calls)
        ],
        "rates": state.settings.gemini_rates,
    }
