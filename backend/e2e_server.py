"""Local-only test API. Never use the workspace database or a live provider."""

from pathlib import Path
from tempfile import TemporaryDirectory

import uvicorn

from app.config import Settings
from app.main import create_app

if __name__ == "__main__":
    with TemporaryDirectory(prefix="edgesift-browser-") as folder:
        settings = Settings(
            _env_file=None,
            database_url=f"sqlite:///{Path(folder) / 'test.db'}",
            gemini_api_key=None,
            auto_prune=False,
            snapshot_days=7,
            history_days=30,
            analytics_days=365,
        )
        uvicorn.run(create_app(settings), host="127.0.0.1", port=18009)
