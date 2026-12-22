import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app

RUN = "/api/v1/playground/run"
PROMPTS = "/api/v1/prompts"
HISTORY = "/api/v1/playground/history"


@pytest.fixture
def client(tmp_path):
    with TestClient(
        create_app(Settings(database_url=f"sqlite:///{tmp_path / 'lib.db'}", gemini_api_key=None))
    ) as app:
        yield app


def test_render_and_history(client):
    data = {"user_prompt": "{{ name }} + {{name}}", "variables": {"name": "{{other}}"}}
    assert client.post(RUN, json=data).json()["content"] == "{{other}} + {{other}}"
    assert client.get(HISTORY).json()[0]["inputs"] is None
    response = client.post(RUN, json={**data, "keep_history": True})
    item = client.get(HISTORY + "?limit=1").json()[0]
    assert item["inputs"]["variables"] == data["variables"]
    assert item["output"]["content"] == response.json()["content"]


def test_reject_before_call(client):
    data = {"user_prompt": "hello", "system_prompt": "{{role}}"}
    for values in ({}, {"role": "  "}, {"role": "x" * 8001}):
        assert client.post(RUN, json={**data, "variables": values}).status_code == 422
    assert not client.get(HISTORY).json()


def test_library(client):
    for name, text, n in ((" A ", "{{who}}", 1), ("B", "B", 1), ("A", "new", 2)):
        saved = client.post(PROMPTS, json={"name": name, "template": {"user_prompt": text}})
        assert saved.status_code == 201
        assert saved.json()["version"] == n
    items = client.get(PROMPTS).json()
    assert items[-1]["template"]["user_prompt"] == "{{who}}"
    assert "+new" in client.get(PROMPTS + "/1/diff?other=3").json()
    assert client.get(PROMPTS + "/1/diff?other=2").status_code == 404
    assert (
        client.post(PROMPTS, json={"name": " ", "template": {"user_prompt": "x"}}).status_code
        == 422
    )


def test_snapshot_requires_explicit_boolean(client):
    result = client.post(RUN, json={"user_prompt": "hello", "keep_history": "yes"})
    assert result.status_code == 422
    assert client.get(HISTORY).json() == []
