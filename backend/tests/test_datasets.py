import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.datasets import Case
from app.main import create_app
from app.providers import Completion, ProviderError

GENERATE = "/api/v1/datasets/generate"
RUN = "/api/v1/datasets/run"
SEED = {"user_prompt": "Hello {{who}}", "variables": {"who": "world"}}
ROW = {"name": "Example", "text": "{{literal}}"}


@pytest.fixture
def client(tmp_path):
    with TestClient(
        create_app(Settings(database_url=f"sqlite:///{tmp_path / 'db'}", gemini_api_key=None))
    ) as c:
        yield c


def history(client):
    return client.get("/api/v1/playground/history").json()


def test_local_drafts(client):
    rows = client.post(GENERATE, json=SEED).json()
    assert rows[0]["text"] == "Hello world"
    assert len({row["text"] for row in rows}) == len(rows) == 6
    assert not history(client)


def test_batch(client):
    rows = [ROW | {"check": "equals", "expected": "{{literal}}"}, ROW | {"check": "json"}]
    results = client.post(RUN, json={"settings": SEED, "cases": rows}).json()
    assert [row["status"] for row in results] == ["pass", "fail"]
    assert len(history(client)) == 2
    assert all(row["inputs"] is None for row in history(client))


@pytest.mark.parametrize(
    "cases", [[], [ROW] * 13, [ROW, ROW | {"text": " "}], [ROW, ROW | {"check": "contains"}]]
)
def test_no_partial_dispatch(client, cases):
    assert client.post(RUN, json={"settings": SEED, "cases": cases}).status_code == 422
    assert not history(client)


@pytest.mark.parametrize(
    ("check", "expected", "text", "ok"),
    [
        ("json", "", "NaN", False),
        ("json", "", "{}", True),
        ("contains", "A", "abc", False),
        ("excludes", "X", "abc", True),
        ("nonempty", "", " ", False),
        ("equals", "a", "a ", False),
    ],
)
def test_checks(check, expected, text, ok):
    assert Case(**ROW, check=check, expected=expected).matches(text) is ok


def test_simulated_gemini(client):
    class Fake:
        async def generate(self, prompt, model):
            if prompt.user_prompt == "Hello world":
                return Completion(content='```json\n[{"name":"Short","text":"Hi"}]\n```')
            if prompt.user_prompt == "bad":
                raise ProviderError
            assert prompt.system_prompt == "Review world"
            return Completion(content="done")

    client.app.state.providers["gemini"] = Fake()
    settings = SEED | {"provider": "gemini", "model": "test", "system_prompt": "Review {{who}}"}
    rows = client.post(GENERATE, json=settings).json()
    assert rows[1]["text"] == "Hi"
    results = client.post(
        RUN, json={"settings": settings, "cases": [ROW | {"text": "bad"}, rows[1]]}
    ).json()
    assert [row["status"] for row in results] == ["error", "pass"]
