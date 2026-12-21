from fastapi.testclient import TestClient
from sqlalchemy import inspect

from app.config import Settings
from app.main import create_app


def test_health_and_database(tmp_path):
    url = f"sqlite:///{tmp_path / 'test.db'}"
    app = create_app(Settings(database_url=url))
    with TestClient(app) as client:
        assert client.get("/health").json() == {"status": "ok"}
        assert inspect(app.state.engine).has_table("model_calls")
