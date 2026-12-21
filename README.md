# EdgeSift

A local workbench for testing prompts, comparing language models and finding small examples that reproduce failures.

## Try the playground

Run the API with Python 3.12 and [uv](https://docs.astral.sh/uv/). From the repo root run

```sh
cd backend
uv sync --locked
uv run --locked uvicorn app.main:app --host 127.0.0.1 --port 8000
```

In another terminal at the repo root, start the React client with Node.js 24 and npm.

```sh
cd frontend
npm ci
npm run dev
```

Open [the playground](http://127.0.0.1:5173) and choose **Run mock**. The offline provider echoes your input and measures local execution time. It ignores system instructions and token limits. You can also send JSON to `POST /api/v1/playground/run` through the [API docs](http://127.0.0.1:8000/docs).

```json
{
  "provider": "mock",
  "user_prompt": "Which pull requests were merged this week?"
}
```

## Use Gemini

Copy `backend/.env.example` to `backend/.env`. Set `GEMINI_API_KEY` and `GEMINI_MODEL` to a key and a bare model ID supporting [generateContent](https://ai.google.dev/api/generate-content). Restart the API, refresh the page and select Google Gemini. Live calls send both prompts to Google and may incur charges. Keep the API local. It has no authentication.

For a single live check, run `uv run --locked python smoke_gemini.py` inside `backend/`. This sends one short, fixed prompt. The automated tests use simulated responses and require no credentials.

SQLite stores provider, model, timestamp, status, latency and available token counts in `backend/edgesift.db`. The table omits prompt text and model responses. Latency measures the provider call. Gemini cost remains unknown until pricing is configured in a future release.

## Development checks

Run `uv run --locked pytest -q`, `uv run --locked ruff check .` and `uv run --locked ruff format --check .` inside `backend/`. Run `npm run build` inside `frontend/` to type-check and bundle the client.

## Roadmap

The first implementation supports single prompts. Planned features include prompt versioning, model comparisons, dataset generation, failure reduction, prompt optimisation and cost analytics.
