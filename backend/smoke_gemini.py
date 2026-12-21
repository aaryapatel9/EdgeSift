"""Run one real Gemini request through the API. Explicit opt-in only."""

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app

if __name__ == "__main__":
    settings = Settings()
    if not settings.gemini_model or not settings.gemini_api_key:
        raise SystemExit("Set GEMINI_MODEL and GEMINI_API_KEY in backend/.env first.")
    with TestClient(create_app(settings)) as client:
        response = client.post(
            "/api/v1/playground/run",
            json={
                "provider": "gemini",
                "user_prompt": "Reply with the single word READY.",
                "max_tokens": min(settings.max_output_tokens, 256),
            },
        )
        if response.status_code != 200:
            raise SystemExit(f"Gemini smoke check failed (HTTP {response.status_code}).")
        data = response.json()
        print(f"Gemini returned text in {data['latency_ms']} ms.")
