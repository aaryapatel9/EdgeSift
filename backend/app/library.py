from datetime import UTC, datetime
from difflib import unified_diff
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, StringConstraints
from sqlalchemy import JSON, UniqueConstraint, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Mapped, Session, mapped_column

from app.database import Base, ModelCall
from app.providers import Prompt

router = APIRouter(prefix="/api/v1")
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]


class Revision(Base):
    __tablename__ = "prompt_versions"
    __table_args__ = (UniqueConstraint("name", "version"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str]
    version: Mapped[int]
    created_at: Mapped[datetime] = mapped_column(default=lambda: datetime.now(UTC))
    template: Mapped[dict] = mapped_column(JSON)


class Snapshot(Base):
    __tablename__ = "run_snapshots"
    call_id: Mapped[int] = mapped_column(primary_key=True)
    inputs: Mapped[dict] = mapped_column(JSON)
    output: Mapped[dict | None] = mapped_column(JSON)


class SaveVersion(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: Name
    template: Prompt


def describe(row: Revision):
    return dict(
        id=row.id,
        name=row.name,
        version=row.version,
        created_at=row.created_at.replace(tzinfo=UTC),
        template=row.template,
    )


@router.post("/prompts", status_code=201)
def save(item: SaveVersion, request: Request):
    with Session(request.app.state.engine) as db:
        last = db.scalar(select(func.max(Revision.version)).where(Revision.name == item.name))
        version = Revision(
            name=item.name, version=(last or 0) + 1, template=item.template.model_dump()
        )
        db.add(version)
        try:
            db.commit()
        except IntegrityError as exc:
            raise HTTPException(409, "Another version was saved. Refresh and retry.") from exc
        return describe(version)


@router.get("/prompts")
def versions(request: Request):
    with Session(request.app.state.engine) as db:
        return [describe(row) for row in db.scalars(select(Revision).order_by(Revision.id.desc()))]


def lines(template):
    return [
        f"Provider: {template['provider']}",
        f"Model: {template['model']}",
        f"Max tokens: {template['max_tokens']}",
        "System instructions",
        *template["system_prompt"].split("\n"),
        "User prompt",
        *template["user_prompt"].split("\n"),
    ]


@router.get("/prompts/{version_id}/diff")
def diff(version_id: int, other: int, request: Request):
    with Session(request.app.state.engine) as db:
        left, right = db.get(Revision, version_id), db.get(Revision, other)
        if not left or not right or left.name != right.name:
            raise HTTPException(404, "Select two versions of the same prompt.")
        return list(
            unified_diff(
                lines(left.template),
                lines(right.template),
                f"v{left.version}",
                f"v{right.version}",
                lineterm="",
            )
        )


@router.get("/playground/history")
def history(
    request: Request,
    limit: int = Query(default=50, ge=1, le=100),
    before: int | None = Query(None, gt=0, le=2**63 - 1),
):
    with Session(request.app.state.engine) as db:
        query = (
            select(ModelCall, Snapshot)
            .outerjoin(Snapshot, ModelCall.id == Snapshot.call_id)
            .order_by(ModelCall.id.desc())
            .limit(limit)
        )
        if before is not None:
            query = query.where(ModelCall.id < before)
        return [
            dict(
                id=call.id,
                created_at=call.created_at.replace(tzinfo=UTC),
                status=call.status,
                model=call.model,
                provider=call.provider,
                latency_ms=call.latency_ms,
                input_tokens=call.input_tokens,
                output_tokens=call.output_tokens,
                inputs=snap.inputs if snap else None,
                output=snap.output if snap else None,
            )
            for call, snap in db.execute(query)
        ]
