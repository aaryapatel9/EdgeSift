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


REDUCE = "/api/v1/datasets/reduce"
FAILURE = ROW | {"text": "prefix 🐍 suffix", "check": "excludes", "expected": "🐍"}


def test_reduce_literal_failure(client):
    settings = SEED | {"keep_history": True}
    response = client.post(REDUCE, json={"settings": settings, "case": FAILURE, "budget": 32})
    report = response.json()
    assert report["reason"] == "finished"
    assert report["text"] == report["result"]["content"] == "🐍"
    assert len(history(client)) == len(report["trials"])
    assert all(row["inputs"] is None for row in history(client))
    assert any(t["status"] == "pass" for t in report["trials"])


def test_passing_original_stops(client):
    report = client.post(REDUCE, json={"settings": SEED, "case": ROW}).json()
    assert report["reason"] == "not_reproduced"
    assert report["text"] is None
    assert len(history(client)) == 1


@pytest.mark.parametrize(
    ("text", "trigger"),
    [("Please remove the word purple from this example.", "purple"), ("keep x ", "x ")],
)
def test_edge_whitespace(client, text, trigger):
    case = FAILURE | {"text": text, "expected": trigger}
    report = client.post(REDUCE, json={"settings": SEED, "case": case, "budget": 24}).json()
    assert report["text"] == trigger
    assert report["reason"] == "finished"
    assert len(report["trials"]) <= 24


def test_budget_includes_original(client):
    case = FAILURE | {"text": "ABCD🐍"}
    report = client.post(REDUCE, json={"settings": SEED, "case": case, "budget": 2}).json()
    assert report["reason"] == "budget"
    assert report["text"] == "CD🐍"
    assert len(history(client)) == 2


@pytest.mark.parametrize("provider,budget", [("mock", 1), ("mock", 33), ("gemini", 9)])
def test_invalid_reduction(client, provider, budget):
    data = {"settings": SEED | {"provider": provider}, "case": FAILURE, "budget": budget}
    assert client.post(REDUCE, json=data).status_code == 422
    assert not history(client)


def test_reduction_error_preserves_best(client):
    class Flaky:
        async def generate(self, prompt, model):
            assert prompt.system_prompt == "Review world"
            if len(prompt.user_prompt) < 4:
                raise ProviderError
            return Completion(content="🐍")

    client.app.state.providers["gemini"] = Flaky()
    settings = SEED | {"provider": "gemini", "model": "test", "system_prompt": "Review {{who}}"}
    case = FAILURE | {"text": "{{name}}"}
    report = client.post(REDUCE, json={"settings": settings, "case": case}).json()
    assert report["reason"] == "error"
    assert report["trials"][-1]["status"] == "error"
    assert report["text"] == "me}}"
    assert len(history(client)) == 3
