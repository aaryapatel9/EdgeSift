from datetime import UTC, datetime

from sqlalchemy import create_engine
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


def open_database(url: str):
    engine = create_engine(url)
    Base.metadata.create_all(engine)
    return engine
