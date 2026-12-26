"""History policy preview and explicit local deletion."""

from datetime import UTC, datetime
from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.database import DailyUsage, ModelCall, UsageDetail
from app.library import Snapshot
from app.retention import DAY, begin_write, remove_calls

router = APIRouter(prefix="/api/v1/playground/history")


@router.get("/retention")
def preview(request: Request):
    config = request.app.state.settings
    today = datetime.now(UTC).replace(hour=0, minute=0, second=0, microsecond=0)

    def cutoff(days):
        return today - DAY * (days - 1)

    with Session(request.app.state.engine) as db:
        calls = db.scalar(
            select(func.count())
            .select_from(ModelCall)
            .where(ModelCall.created_at < cutoff(config.history_days))
        )
        snapshots = db.scalar(
            select(func.count())
            .select_from(Snapshot)
            .join(ModelCall, Snapshot.call_id == ModelCall.id)
            .where(ModelCall.created_at < cutoff(config.snapshot_days))
        )
        summaries = db.scalar(
            select(func.count())
            .select_from(DailyUsage)
            .where(DailyUsage.day < cutoff(config.analytics_days).date())
        )
    return dict(
        enabled=config.auto_prune,
        history_days=config.history_days,
        snapshot_days=config.snapshot_days,
        analytics_days=config.analytics_days,
        calls=calls,
        snapshots=snapshots,
        summaries=summaries,
    )


@router.delete("/{call_id}")
def remove(request: Request, call_id: int, created_at: datetime):
    with Session(request.app.state.engine) as db, db.begin():
        begin_write(db)
        call = db.get(ModelCall, call_id)
        # SQLite can reuse the highest deleted id. Reject stale browser tabs.
        if not call or call.created_at.replace(tzinfo=UTC) != created_at:
            raise HTTPException(409, "History changed. Refresh and retry.")
        db.execute(delete(DailyUsage).where(DailyUsage.day == call.created_at.date()))
        remove_calls(db, [call_id])
    return {"removed": call_id}


@router.delete("")
def clear(request: Request, confirm: Literal["clear-all"]):
    with Session(request.app.state.engine) as db, db.begin():
        begin_write(db)
        for table in (Snapshot, UsageDetail, ModelCall, DailyUsage):
            db.execute(delete(table))
    return {"cleared": True}
