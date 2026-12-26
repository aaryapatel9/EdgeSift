from datetime import UTC, datetime, timedelta

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.config import Settings
from app.database import ModelCall
from app.main import create_app
from app.providers import GeminiProvider

URL = "/api/v1/analytics"
MODEL = "gemini-3.1-flash-lite"


@pytest.fixture
def client(tmp_path):
    config = Settings(
        _env_file=None, database_url=f"sqlite:///{tmp_path / 'db'}", gemini_model=MODEL
    )
    with TestClient(create_app(config)) as client:
        yield client


def test_empty(client):
    data = client.get(URL).json()
    assert len(data["daily"]) == 7
    assert data["summary"]["calls"] == 0
    assert data["summary"]["median_ms"] is data["summary"]["cost_usd"] is None
    assert data["models"] == []


@pytest.mark.parametrize("query", ["days=0", "days=366", "provider=other"])
def test_bounds(client, query):
    assert client.get(URL + "?" + query).status_code == 422


def test_gemini_cost_and_privacy(client):
    def handler(request):
        return httpx.Response(
            200,
            json={
                "candidates": [{"content": {"parts": [{"text": "private answer"}]}}],
                "usageMetadata": {
                    "promptTokenCount": 100,
                    "cachedContentTokenCount": 20,
                    "candidatesTokenCount": 10,
                    "thoughtsTokenCount": 5,
                },
            },
        )

    client.app.state.providers["gemini"] = GeminiProvider(
        httpx.AsyncClient(transport=httpx.MockTransport(handler)), "private key"
    )
    response = client.post(
        "/api/v1/playground/run",
        json={"provider": "gemini", "user_prompt": "private question", "keep_history": True},
    )
    assert response.json()["estimated_cost"] == pytest.approx(0.000043)
    report = client.get(URL)
    assert "private" not in report.text
    stats = report.json()["summary"]
    assert stats["cost_usd"] == pytest.approx(0.000043)
    assert (stats["input_tokens"], stats["output_tokens"], stats["thinking"], stats["cached"]) == (
        100,
        10,
        5,
        20,
    )
    assert stats["unpriced"] == stats["legacy"] == 0


def test_window_filters_legacy_and_failures(client):
    now = datetime.now(UTC)
    with Session(client.app.state.engine) as db, db.begin():
        for i in range(60):
            db.add(
                ModelCall(
                    provider="gemini",
                    model=MODEL,
                    input_tokens=100,
                    output_tokens=50,
                    latency_ms=i + 1,
                    status="ok",
                    created_at=now,
                )
            )
        for model, status, age in [("unknown", "ok", 0), (MODEL, "error", 0), (MODEL, "ok", 10)]:
            db.add(
                ModelCall(
                    provider="gemini",
                    model=model,
                    latency_ms=500,
                    status=status,
                    created_at=now - timedelta(days=age),
                )
            )
    client.post("/api/v1/playground/run", json={"user_prompt": "test"})
    report = client.get(URL + "?provider=gemini").json()
    stats = report["summary"]
    assert (stats["calls"], stats["errors"], stats["legacy"], stats["unpriced"]) == (62, 1, 60, 1)
    assert stats["cost_usd"] == pytest.approx(0.006)
    assert stats["median_ms"] == 31
    assert stats["p95_ms"] == 58
    assert report["models"][1]["cost_usd"] is None
    assert sum(day["calls"] for day in report["daily"]) == 62
    assert client.get(URL + "?days=30").json()["summary"]["calls"] == 64
    mock = client.get(URL + "?provider=mock").json()["summary"]
    assert mock["calls"] == 1
    assert mock["cost_usd"] == mock["measured"] == 0


def test_recent_failed_calls(client):
    now = datetime.now(UTC)
    with Session(client.app.state.engine) as db, db.begin():
        for age in [20, 5, 4, 3, 2, 1]:
            db.add(
                ModelCall(
                    provider="gemini",
                    model="model-" + str(age),
                    status="error",
                    created_at=now - timedelta(days=age),
                    latency_ms=10,
                )
            )
    rows = client.get(URL).json()["recent_failures"]
    assert [r["model"] for r in rows] == ["model-1", "model-2", "model-3"]
    assert set(rows[0]) == {"id", "model", "created_at", "latency_ms"}
    assert not client.get(URL + "?provider=mock").json()["recent_failures"]
    assert not client.get(URL + "?days=1").json()["recent_failures"]
