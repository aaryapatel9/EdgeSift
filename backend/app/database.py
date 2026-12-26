from datetime import UTC, date, datetime

from sqlalchemy import JSON, ForeignKey, Index, create_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


class ModelCall(Base):
    """Record usage without retaining prompts, responses or provider secrets."""

    __tablename__ = "model_calls"
    id: Mapped[int] = mapped_column(primary_key=True)
    created_at: Mapped[datetime] = mapped_column(default=lambda: datetime.now(UTC))
    provider: Mapped[str]
    model: Mapped[str]
    latency_ms: Mapped[float]
    input_tokens: Mapped[int | None]
    output_tokens: Mapped[int | None]
    status: Mapped[str]


class UsageDetail(Base):
    """Optional Gemini metadata, stored separately for compatibility with older databases."""

    __tablename__ = "usage_details"
    call_id: Mapped[int] = mapped_column(ForeignKey("model_calls.id"), primary_key=True)
    thinking: Mapped[int]
    cached: Mapped[int]


class DailyUsage(Base):
    __tablename__ = "daily_usage"
    day: Mapped[date] = mapped_column(primary_key=True)
    provider: Mapped[str] = mapped_column(primary_key=True)
    model: Mapped[str] = mapped_column(primary_key=True)
    metrics: Mapped[dict] = mapped_column(JSON)


failure_index = Index(
    "ix_model_calls_status_time", ModelCall.status, ModelCall.created_at, ModelCall.id
)
created_index = Index("ix_model_calls_created_at", ModelCall.created_at)


def open_database(url: str):
    engine = create_engine(url)
    Base.metadata.create_all(engine)
    created_index.create(engine, checkfirst=True)
    failure_index.create(engine, checkfirst=True)
    return engine
