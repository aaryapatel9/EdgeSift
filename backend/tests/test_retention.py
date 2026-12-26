from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, inspect, select
from sqlalchemy.orm import Session

from app.config import Settings
from app.database import DailyUsage, ModelCall, UsageDetail, open_database
from app.library import Snapshot
from app.main import create_app
from app.retention import maintain

H = "/api/v1/playground/history"
A = "/api/v1/analytics"
MODEL = "gemini-3.1-flash-lite"


@pytest.fixture
def config(tmp_path):
    return Settings(
        _env_file=None,
        database_url=f"sqlite:///{tmp_path / 'usage.db'}",
        auto_prune=False,
        history_days=30,
        snapshot_days=7,
        analytics_days=365,
    )


def seed(engine, ages):
    now = datetime.now(UTC)
    with Session(engine) as db, db.begin():
        for i, age in enumerate(ages):
            call = ModelCall(
                provider="gemini",
                model=MODEL,
                latency_ms=i + 1,
                status="ok",
                input_tokens=100,
                output_tokens=10,
                created_at=now - timedelta(days=age),
            )
            db.add(call)
            db.flush()
            db.add(UsageDetail(call_id=call.id, thinking=5, cached=20))
            db.add(Snapshot(call_id=call.id, inputs={"secret": "private"}))


def counts(engine):
    with Session(engine) as db:
        return [
            db.scalar(select(func.count()).select_from(t))
            for t in (ModelCall, UsageDetail, Snapshot, DailyUsage)
        ]


def test_retention(config):
    engine = open_database(config.database_url)
    seed(engine, [0, 6, 7, 29, 30, 30, 364, 365])
    maintain(engine, config)
    assert counts(engine) == [8, 8, 8, 5]
    assert "ix_model_calls_created_at" in [
        i["name"] for i in inspect(engine).get_indexes("model_calls")
    ]
    config.auto_prune = True
    maintain(engine, config)
    maintain(engine, config)
    assert counts(engine) == [4, 4, 2, 5]
    with TestClient(create_app(config)) as client:
        report = client.get(A + "?days=365&provider=gemini")
        assert "private" not in report.text
        stats = report.json()["summary"]
        assert stats["calls"] == 7
        assert stats["median_ms"] == 4 and stats["p95_ms"] == 7
        assert stats["cost_usd"] == pytest.approx(7 * 0.000043)
        assert client.get(A + "?days=30").json()["summary"]["calls"] == 4
        assert client.get(A + "?days=365&provider=mock").json()["summary"]["calls"] == 0
    engine.dispose()


def test_cursor(config):
    with TestClient(create_app(config)) as client:
        seed(client.app.state.engine, [0] * 4)
        page = client.get(H + "?limit=2").json()
        seed(client.app.state.engine, [0])
        more = client.get(H + "?limit=2&before=" + str(page[-1]["id"])).json()
        assert [r["id"] for r in page + more] == [4, 3, 2, 1]
        assert client.get(H + "?before=0").status_code == 422


def test_disable_snapshots(config):
    config.snapshot_days = 0
    with TestClient(create_app(config)) as client:
        client.post("/api/v1/playground/run", json={"user_prompt": "hi", "keep_history": True})
        assert client.get(H).json()[0]["inputs"] is None
