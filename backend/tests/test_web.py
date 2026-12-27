from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.web import mount_client


def test_packaged_routes_and_api(tmp_path):
    web = tmp_path / "web"
    web.mkdir()
    (web / "index.html").write_text("<title>EdgeSift</title>")
    (web / "mark.svg").write_text("<svg/>")
    settings = Settings(
        _env_file=None, database_url=f"sqlite:///{tmp_path / 'local.db'}", gemini_api_key=None
    )
    app = create_app(settings)
    mount_client(app, web)
    with TestClient(app) as client:
        for path in (
            "/",
            "/playground",
            "/compare",
            "/datasets",
            "/optimize",
            "/library",
            "/history",
            "/analytics",
            "/history/",
        ):
            response = client.get(path)
            assert response.text == "<title>EdgeSift</title>"
            assert response.headers["cache-control"] == "no-cache"
        assert client.head("/").status_code == 200
        assert client.get("/mark.svg").text == "<svg/>"
        assert client.get("/health").json() == {"status": "ok"}
        assert client.get("/api/v1/models").json()["mock"] == "echo"
        assert client.get("/docs").status_code == 200
        for missing in ("/api/unknown", "/assets/missing.js", "/.env", "/local.db"):
            assert client.get(missing).status_code == 404
