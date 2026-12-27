"""Serve the packaged React client and API on a single origin."""

from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.main import create_app


def mount_client(api: FastAPI, root: Path):
    def index():
        return FileResponse(root / "index.html", headers={"Cache-Control": "no-cache"})

    # Only client routes receive the SPA shell. Missing assets and API routes stay 404s.
    for route in (
        "",
        "playground",
        "compare",
        "datasets",
        "optimize",
        "library",
        "history",
        "analytics",
    ):
        api.add_api_route(f"/{route}", index, methods=["GET", "HEAD"], include_in_schema=False)
        if route:
            api.add_api_route(f"/{route}/", index, methods=["GET", "HEAD"], include_in_schema=False)
    api.mount("/", StaticFiles(directory=root), name="web")


def packaged_app() -> FastAPI:
    app = create_app()
    mount_client(app, Path(__file__).resolve().parents[1] / "web")
    return app
