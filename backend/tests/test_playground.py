import json
from unittest.mock import AsyncMock

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings
from app.database import ModelCall
from app.main import create_app
from app.providers import GeminiProvider

RUN = "/api/v1/playground/run"
LIVE = {"provider": "gemini", "user_prompt": "Private input", "system_prompt": "Be concise"}


@pytest.fixture
def client(tmp_path):
    settings = Settings(
        database_url=f"sqlite:///{tmp_path / 'db'}",
        gemini_api_key=None,
        gemini_model="test-model",
        max_output_tokens=512,
    )
    with TestClient(create_app(settings)) as client:
        yield client


def test_invalid_prompt_does_not_echo_input(client):
    response = client.post(RUN, json={"user_prompt": ["private-sentinel"]})
    assert response.status_code == 422
    assert "private-sentinel" not in response.text
    assert response.json()["detail"][0]["loc"] == ["body", "user_prompt"]


def test_mock(client):
    response = client.post(RUN, json={"user_prompt": "hello"}).json()
    assert response["content"] == "hello"
    assert response["provider"] == "mock"
    assert response["latency_ms"] >= 0
    assert response["input_tokens"] is None
    with Session(client.app.state.engine) as db:
        call = db.scalars(select(ModelCall)).one()
        assert call.status == "ok"
        assert "hello" not in str(vars(call))


@pytest.mark.parametrize(
    "patch",
    [
        {"user_prompt": "  "},
        {"max_tokens": 0},
        {"max_tokens": 513},
        {"model": "../other"},
        {"provider": "unknown"},
        {"api_key": "forbidden"},
    ],
)
def test_invalid(client, patch):
    assert client.post(RUN, json={"user_prompt": "hello", **patch}).status_code == 422


def test_no_key(client):
    assert client.get("/api/v1/models").json()["gemini_configured"] is False
    assert client.post(RUN, json=LIVE).status_code == 503


def install_provider(client, handler):
    transport = httpx.MockTransport(handler)
    client.app.state.providers["gemini"] = GeminiProvider(
        httpx.AsyncClient(transport=transport), "placeholder"
    )


def test_gemini_contract(client):
    def handle(request):
        assert request.url.path.endswith("/test-model:generateContent")
        assert request.headers["x-goog-api-key"] == "placeholder"
        data = json.loads(request.content)
        assert data["systemInstruction"]["parts"][0]["text"] == "Be concise"
        assert data["contents"][0]["parts"][0]["text"] == "Private input"
        return httpx.Response(
            200,
            json={
                "candidates": [
                    {
                        "content": {
                            "parts": [
                                {"thought": True, "text": "hidden"},
                                {"text": "A"},
                                {"text": "B"},
                            ]
                        },
                        "finishReason": "STOP",
                    }
                ],
                "usageMetadata": {"promptTokenCount": 8, "candidatesTokenCount": 2},
            },
        )

    install_provider(client, handle)
    result = client.post(RUN, json=LIVE).json()
    assert result["content"] == "AB"
    assert (result["input_tokens"], result["output_tokens"]) == (8, 2)
    assert result["estimated_cost"] is None


@pytest.mark.parametrize(("code", "expected"), [(200, 502), (403, 502), (429, 429)])
def test_upstream_error(client, code, expected):
    install_provider(client, lambda _: httpx.Response(code, text="upstream-sensitive-value"))
    response = client.post(RUN, json=LIVE)
    assert response.status_code == expected
    assert "upstream-sensitive-value" not in response.text
    with Session(client.app.state.engine) as db:
        assert db.scalars(select(ModelCall)).one().status == "error"


def test_timeout(client):
    client.app.state.providers["mock"].generate = AsyncMock(side_effect=httpx.ReadTimeout("x"))
    assert client.post(RUN, json={"user_prompt": "hello"}).status_code == 504


@pytest.mark.parametrize("recovers", [True, False])
def test_temporary_outage(client, recovers):
    calls = []

    def handle(request):
        calls.append(request.content)
        if recovers and len(calls) == 2:
            return httpx.Response(
                200, json={"candidates": [{"content": {"parts": [{"text": "ok"}]}}]}
            )
        return httpx.Response(503, text="private provider details")

    install_provider(client, handle)
    response = client.post(RUN, json=LIVE)
    assert len(calls) == 2 and calls[0] == calls[1]
    assert "private provider details" not in response.text
    if recovers:
        assert response.status_code == 200
        assert response.json()["content"] == "ok"
    else:
        assert response.status_code == 503
        assert "temporarily unavailable" in response.json()["detail"]


@pytest.mark.parametrize(
    ("code", "message"),
    [
        (404, "model not found"),
        (403, "permissions"),
        (429, "quota"),
        (503, "temporarily unavailable"),
    ],
)
def test_actionable_errors_without_retry(client, code, message):
    calls = []

    def handle(request):
        calls.append(request)
        return httpx.Response(code, headers={"Retry-After": "60"})

    install_provider(client, handle)
    assert message in client.post(RUN, json=LIVE).json()["detail"]
    assert len(calls) == 1
