import asyncio

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.providers import Completion, ProviderError

URL = "/api/v1/playground/compare"
BASE = {"user_prompt": "Hello {{name}}", "variables": {"name": "Aarya"}}


@pytest.fixture
def client(tmp_path):
    settings = Settings(
        database_url=f"sqlite:///{tmp_path / 'db'}", gemini_api_key=None, max_concurrent_requests=2
    )
    with TestClient(create_app(settings)) as client:
        yield client


def history(client):
    return client.get("/api/v1/playground/history").json()


def test_offline(client):
    response = client.post(URL, json={"baseline": BASE, "challenger": {"provider": "mock"}})
    assert [r["content"] for r in response.json()] == ["Hello Aarya"] * 2
    assert len(history(client)) == 2
    assert all(row["inputs"] is None for row in history(client))


@pytest.mark.parametrize(
    "target,status",
    [
        ({"provider": "mock", "model": "invalid"}, 422),
        ({"provider": "gemini", "model": "test"}, 503),
        ({"provider": "mock", "user_prompt": "override"}, 422),
    ],
)
def test_validate_before_dispatch(client, target, status):
    response = client.post(URL, json={"baseline": BASE, "challenger": target})
    assert response.status_code == status
    assert history(client) == []


def test_parallel_partial_failure(client):
    class Simulated:
        ready = asyncio.Event()

        async def generate(self, request, model):
            if model == "first":
                await asyncio.wait_for(self.ready.wait(), timeout=2)
                return Completion(content=request.user_prompt, output_tokens=3)
            self.ready.set()
            raise ProviderError("private details")

    client.app.state.providers["gemini"] = Simulated()
    response = client.post(
        URL,
        json={
            "baseline": BASE | {"provider": "gemini", "model": "first", "keep_history": True},
            "challenger": {"provider": "gemini", "model": "second"},
        },
    )
    a, b = response.json()
    assert (a["model"], a["content"], a["output_tokens"]) == ("first", "Hello Aarya", 3)
    assert b == {
        "model": "second",
        "provider": "gemini",
        "error": "No usable response from the provider.",
    }
    assert all(row["inputs"]["model"] == row["model"] for row in history(client))
