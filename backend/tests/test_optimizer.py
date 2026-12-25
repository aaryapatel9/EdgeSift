import json

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.providers import Completion, ProviderError

SUGGEST = "/api/v1/optimize/suggest"
COMPARE = "/api/v1/optimize/compare"
DRAFT = {"system_prompt": "Help {{reader}}", "goal": "json"}
JOB = {
    "settings": {
        "system_prompt": "Help {{reader}}",
        "variables": {"reader": "Pat"},
        "user_prompt": "secret",
        "keep_history": True,
    },
    "instructions": "Advise {{reader}}",
    "cases": [
        {"name": s, "text": s, "check": "contains", "expected": "yes"}
        for s in ["first", "second", "third", "fourth"]
    ],
}


@pytest.fixture
def client(tmp_path):
    settings = Settings(
        database_url=f"sqlite:///{tmp_path / 'db'}", gemini_api_key=None, gemini_model="test"
    )
    with TestClient(create_app(settings)) as client:
        yield client


def history(client):
    return client.get("/api/v1/playground/history").json()


def test_local(client):
    draft = client.post(SUGGEST, json=DRAFT).json()
    assert draft["instructions"].startswith("Help {{reader}}")
    assert "JSON" in draft["instructions"]
    assert not history(client)
    pairs = client.post(COMPARE, json=JOB).json()
    assert [p["change"] for p in pairs] == ["unchanged"] * 4
    assert len(history(client)) == 8
    assert all(r["inputs"] is None for r in history(client))


@pytest.mark.parametrize("bad", ["Help {{reader}}", "Help {{other}}", "Hi", "{{reader}}{{reader}}"])
def test_invalid_experiment(client, bad):
    assert client.post(COMPARE, json=JOB | {"instructions": bad}).status_code == 422
    assert not history(client)


def test_simulated_suggestion(client):
    class Writer:
        async def generate(self, prompt, model):
            context = json.loads(prompt.user_prompt)
            assert set(context) == {"original", "failed_check_counts", "goal"}
            assert context["failed_check_counts"] == {"json": 2}
            assert context["original"] == "Help {{reader}}"
            return Completion(
                content=json.dumps(
                    {"instructions": "Guide {{reader}}", "rationale": "More specific."}
                )
            )

    client.app.state.providers["gemini"] = Writer()
    job = DRAFT | {"method": "gemini", "failed_checks": ["json", "json"]}
    assert client.post(SUGGEST, json=job | {"variables": {"reader": "private"}}).status_code == 422
    assert client.post(SUGGEST, json=job).json()["instructions"] == "Guide {{reader}}"
    assert history(client)[0]["inputs"] is None


@pytest.mark.parametrize("payload", ["bad json", '{"instructions":"Hi","rationale":"test"}'])
def test_bad_suggestion(client, payload):
    class Broken:
        async def generate(self, prompt, model):
            return Completion(content=payload)

    client.app.state.providers["gemini"] = Broken()
    assert client.post(SUGGEST, json=DRAFT | {"method": "gemini"}).status_code == 502


def test_paired_comparison(client):
    class Fake:
        async def generate(self, prompt, model):
            assert prompt.system_prompt in ("Help Pat", "Advise Pat")
            draft = prompt.system_prompt == "Advise Pat"
            if prompt.user_prompt == "third" and draft:
                raise ProviderError
            ok = (prompt.user_prompt == "first" and draft) or (
                prompt.user_prompt == "second" and not draft
            )
            return Completion(content="yes" if ok else "no")

    client.app.state.providers["gemini"] = Fake()
    pairs = client.post(
        COMPARE, json=JOB | {"settings": JOB["settings"] | {"provider": "gemini"}}
    ).json()
    assert [p["change"] for p in pairs] == ["fixed", "regressed", "error", "unchanged"]
    assert pairs[2]["original"]["status"] == "fail"
    assert pairs[2]["draft"]["status"] == "error"
