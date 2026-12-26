"""Roll up completed UTC days before expiring local history."""

import asyncio
import logging
from dataclasses import asdict
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.analytics import aggregate
from app.database import DailyUsage, ModelCall, UsageDetail
from app.library import Snapshot

DAY = timedelta(days=1)


def begin_write(db):
    if db.get_bind().dialect.name == "sqlite":
        db.connection().exec_driver_sql("BEGIN IMMEDIATE")


def remove_calls(db, ids):
    for table in (Snapshot, UsageDetail):
        db.execute(delete(table).where(table.call_id.in_(ids)))
    db.execute(delete(ModelCall).where(ModelCall.id.in_(ids)))


def maintain(engine, settings, now=None):
    today = (now or datetime.now(UTC)).replace(hour=0, minute=0, second=0, microsecond=0)
    archive = today - DAY * (settings.analytics_days - 1)
    history = today - DAY * (settings.history_days - 1)
    snapshots = today - DAY * (settings.snapshot_days - 1)
    with Session(engine) as db, db.begin():
        begin_write(db)
        if settings.auto_prune:
            db.execute(delete(DailyUsage).where(DailyUsage.day < archive.date()))
        cached = set(db.scalars(select(DailyUsage.day).distinct()))
        first = db.scalar(
            select(ModelCall.created_at)
            .where(ModelCall.created_at >= archive)
            .order_by(ModelCall.created_at)
            .limit(1)
        )

    day = first.replace(hour=0, minute=0, second=0, microsecond=0, tzinfo=UTC) if first else today
    while day < today:
        if day.date() not in cached:
            with Session(engine) as db, db.begin():
                begin_write(db)
                if not db.scalar(select(DailyUsage.day).where(DailyUsage.day == day.date())):
                    for (p, m), usage in aggregate(db, day, day + DAY, compact=True).items():
                        db.add(
                            DailyUsage(day=day.date(), provider=p, model=m, metrics=asdict(usage))
                        )
        day += DAY

    if settings.auto_prune:
        prune(engine, history, snapshots, archive)


def prune(engine, history, snapshots, archive):
    # Recheck the cache under the write lock. A user may have deleted a run
    # and invalidated a day since the aggregation step.
    with Session(engine) as db, db.begin():
        begin_write(db)
        db.execute(
            delete(Snapshot).where(
                Snapshot.call_id.in_(
                    select(Snapshot.call_id)
                    .join(ModelCall, Snapshot.call_id == ModelCall.id)
                    .where(ModelCall.created_at < snapshots)
                )
            )
        )
        cached = set(db.scalars(select(DailyUsage.day).distinct()))
        while True:
            batch = db.execute(
                select(ModelCall.id, ModelCall.created_at)
                .where(ModelCall.created_at < history)
                .order_by(ModelCall.created_at)
                .limit(500)
            ).all()
            if not batch:
                break
            if any(
                stamp.date() >= archive.date() and stamp.date() not in cached for _, stamp in batch
            ):
                break
            remove_calls(db, [key for key, _ in batch])


async def run_maintenance(engine, settings, stop):
    while not stop.is_set():
        try:
            await asyncio.to_thread(maintain, engine, settings)
        except Exception:
            logging.getLogger(__name__).exception("History maintenance failed")
        try:
            await asyncio.wait_for(stop.wait(), timeout=3600)
        except TimeoutError:
            pass
