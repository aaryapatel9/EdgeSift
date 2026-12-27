import asyncio
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.analytics import router as analytics_router
from app.config import Settings
from app.database import open_database
from app.datasets import router as datasets_router
from app.history import router as history_router
from app.library import router as library_router
from app.optimizer import router as optimizer_router
from app.playground import router
from app.providers import GeminiProvider, MockProvider
from app.retention import run_maintenance


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        engine = open_database(settings.database_url)
        app.state.engine = engine
        try:
            app.state.settings = settings
            app.state.slots = asyncio.Semaphore(settings.max_concurrent_requests)
            app.state.providers = {"mock": MockProvider()}
            async with httpx.AsyncClient(timeout=settings.request_timeout_seconds) as client:
                if settings.gemini_api_key:
                    app.state.providers["gemini"] = GeminiProvider(
                        client, settings.gemini_api_key.get_secret_value()
                    )
                stop = asyncio.Event()
                worker = asyncio.create_task(run_maintenance(engine, settings, stop))
                try:
                    yield
                finally:
                    stop.set()
                    await worker
        finally:
            engine.dispose()

    app = FastAPI(title="EdgeSift", version="1.0.0", lifespan=lifespan)

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, exc: RequestValidationError):
        # FastAPI's default errors include raw input, potentially an entire prompt.
        detail = [{k: e[k] for k in ("loc", "type", "msg")} for e in exc.errors()]
        return JSONResponse(status_code=422, content={"detail": detail})

    app.include_router(router)
    app.include_router(history_router)
    app.include_router(analytics_router)
    app.include_router(datasets_router)
    app.include_router(optimizer_router)
    app.include_router(library_router)

    @app.get("/health")
    def health():
        with app.state.engine.connect() as db:
            db.execute(text("SELECT 1"))
        return {"status": "ok"}

    return app


app = create_app()
