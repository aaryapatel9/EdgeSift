# EdgeSift user guide

[Overview](../README.md) · [Run the demo](demo.md) · [Architecture](architecture.md)

All terminal commands start in the repository root unless a section specifies another directory. The Docker app serves the UI and API at the same address. The source setup runs them on separate ports.

## Quick start with Docker

Start Docker with Linux containers and Compose v2.24 or newer. From the repository root run

```sh
docker compose up --build --wait
```

Open the [dashboard](http://127.0.0.1:8080/) or [playground](http://127.0.0.1:8080/playground). Choose **Mock · local** and click **Run flow**. No API key, Python or Node installation is needed. The first build downloads the dependencies. The same container serves the [API docs](http://127.0.0.1:8080/docs) and [health check](http://127.0.0.1:8080/health).

- **Stop** with `docker compose down`. Run the quick start command again to rebuild and start.
- **Keep your data.** Docker stores prompts, history and summaries in the named `history` volume at `/data/edgesift.db`. The development database in `backend/` stays separate. Removing the volume permanently deletes the Docker workspace.
- **Enable Gemini** by setting `GEMINI_API_KEY` and `GEMINI_MODEL` in `backend/.env`, then running `docker compose up --force-recreate --wait`. Compose reads this optional file at runtime. The container always uses its own SQLite path.
- **Change the port** by setting `EDGESIFT_PORT=8081` in a `.env` file at the repository root and rerunning the quick start command. Open `http://127.0.0.1:8081/`.
- **Troubleshoot** with `docker compose ps` and `docker compose logs --tail 50 edgesift`. Keep the loopback binding. The local app has no authentication.

## Run from source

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

Open the [dashboard](http://127.0.0.1:5173/) and select a sample prompt if the workspace is empty, or go straight to the [playground](http://127.0.0.1:5173/playground). Choose **Run flow** with **Mock · local** selected. The offline provider echoes your input and measures local execution time. It ignores system instructions and token limits. You can also send JSON to `POST /api/v1/playground/run` through the [API docs](http://127.0.0.1:8000/docs).

```json
{
  "provider": "mock",
  "user_prompt": "Which pull requests were merged this week?"
}
```

The canvas connects **Prompt**, **Model** and **Response**. Use the model card to switch providers or pause its decorative animation. Open **History** in the navbar to review recent calls, latency and status.

## Use Gemini

Copy `backend/.env.example` to `backend/.env`. Set `GEMINI_API_KEY` and `GEMINI_MODEL` to a key and a bare model ID supporting [generateContent](https://ai.google.dev/api/generate-content). Restart the development API or recreate the Docker container, refresh the page and select Google Gemini. Live calls send both prompts to Google and may incur charges. Keep the API local. It has no authentication.

For a single live check, run `uv run --locked python smoke_gemini.py` inside `backend/`. This sends one short, fixed prompt. The automated tests use simulated responses and require no credentials.

## Templates and history

Open the folder beside the prompt title to switch templates or reopen a recent prompt. Use **Library** and **History** in the top navigation to browse all saved versions and recent runs.

1. Name a prompt and enter `Explain {{topic}} to a {{reader}}.` in the editor.
2. Fill in the two generated fields. Use **Preview** to see exactly what EdgeSift will send. You can use the same variable in both prompts. Values are inserted once and never executed as code.
3. Choose **Save version**. Edit the text and save again under the same name. Open **Compare versions** in the library to inspect changes. Select any version to restore it, then save to create another revision.
4. Choose **Run flow** with **Mock · local** selected to test the rendered user prompt offline. The response panel supports copying and formatted JSON when the response is valid JSON.

**Storage.** Source installs keep call metrics in `backend/edgesift.db`. Docker uses its own named volume. History loads 25 calls per page on demand. Use **Older** and **Newer** to navigate. Search filters the current page. Select **Save inputs & response locally** before a run to keep its inputs, variable values and available output for later. This resets after each run. Loading a run never sends a new request. Existing calls without snapshots show metrics only.

Saved versions and JSON exports include the template text and model settings but omit the values entered in the variable fields. Local database contents are plain text and remain on disk beyond the history display limit. Keep secrets out of templates and saved runs.

### Manage local history

**History → Retention** previews how many snapshots, calls and daily summaries would expire. Automatic deletion is **off by default**. Settings live in `backend/.env`. The defaults are `SNAPSHOT_DAYS=7`, `HISTORY_DAYS=30` and `ANALYTICS_DAYS=365`. Windows count UTC calendar days including today. Keep the values in ascending order. Only snapshots can use zero, which disables new snapshots immediately on restart.

To enable permanent deletion, review the preview, set `AUTO_PRUNE=true` and restart the API. Cleanup runs on startup and hourly. Expired snapshots lose their inputs and responses. Expired calls leave History, while their totals remain in Analytics until the summary expires. Saved prompt versions and exported datasets are independent. SQLite may reuse freed space without shrinking the file.

Deleting a single run also removes its contribution to analytics. **Clear history** deletes all calls, snapshots and daily summaries across every page. Both actions require confirmation in the UI. They cannot be undone.

For cursor pagination, pass the last returned ID as `before` on the next request, for example `GET /api/v1/playground/history?limit=25&before=601`. The default API limit remains 50 and the maximum is 100.

**API.** Send a `variables` object with string values to `POST /api/v1/playground/run`. Use up to 64 names of at most 64 ASCII letters, digits or underscores, starting with a letter or underscore. Missing or blank values return HTTP 422 before the provider call. Set `keep_history` to true for a snapshot. Browse `GET /api/v1/playground/history` and `GET /api/v1/prompts` in the interactive docs.

## Compare models

Fill in a playground prompt and its variables, then choose **Compare** in the top navigation. A starts with the playground model. B defaults to the local echo. Choose **Run comparison** with both sides on Mock for an offline check. To compare live models, select Google Gemini on both sides and enter different model IDs. Each Gemini side sends the rendered prompts to Google and may incur charges.

Both calls use the same instructions, user message and output limit. The panel compares exact text and latency for this run. A shorter duration does not imply a better answer. Missing token counts appear as dashes. Each side gets its own history entry. The comparison has its own one-run checkbox for storing both snapshots.

Send a baseline playground request and a second provider and model to `POST /api/v1/playground/compare`.

```json
{
  "baseline": {"provider": "mock", "user_prompt": "Explain {{topic}}", "variables": {"topic": "caching"}},
  "challenger": {"provider": "mock", "model": "echo"}
}
```

Local validation runs before either call. Results are always ordered A then B. If a provider fails during execution, its entry contains an `error` field and the other result remains available.

## Datasets and automated checks

For a ready-made dataset, try the [release-note walkthrough](demo.md).

1. Start with **Code review** and the local Mock provider. Open **Datasets** and choose **Generate cases**. Local variations change spacing, casing, line breaks, repetition and punctuation. Alternatively, **Gemini edge cases** sends the rendered user message to the configured Gemini model to draft alternatives. Generation and running the tests are separate actions.
2. Review the cases. Each replaces the entire user message, keeping the playground system instructions, model and output limit. Braces in case text are literal. Generated cases start with **Not blank**, which only checks for a response. Choose a stronger assertion to test behaviour.
3. Try **Valid JSON** on the first code review case. Select **Run dataset**. The mock echoes plain text, so the first case fails. Choose **Failures & errors only** to inspect it. Provider errors are counted separately. The filter changes the view only. Running always evaluates the whole dataset.
4. **Export** saves case names, literal inputs and checks as JSON. This can include rendered variable values. Drafts stay in the tab until you reload. Use **Import** to restore a file. History records metrics per request, with optional one-run input and response snapshots.

Each batch accepts 1–12 cases. With Gemini selected in the playground, each case sends a request to Google and may incur charges. Local generation works independently of that selection.

Example import file

```json
[
  {"name":"Sentiment","text":"I love it!","check":"contains","expected":"positive"},
  {"name":"Structured output","text":"The package arrived late.","check":"json"}
]
```

Use `POST /api/v1/datasets/generate` with a playground request, selecting `mock` for local variations or `gemini` for generated cases. Send the array as `cases` alongside a playground request named `settings` to `POST /api/v1/datasets/run`. Checks are `nonempty`, `json`, `equals`, `contains` and `excludes`. The last three require case-sensitive `expected` text.

## Reduce a failure

1. Choose **Mock · local** and open **Datasets**. Add a case with the input `Please remove the word purple from this example.` and the check **Excludes** with expected text `purple`.
2. Run the dataset. Mock echoes the input, so that check fails. Expand **Reduce failure** on the failed row, leave the limit at 24 evaluations and choose **Start reduction**.
3. Inspect the shorter input, its response and the evaluation log. **Add as new case** preserves the original and appends the shorter example with the same assertion if the dataset has room. Rerun both to check reproducibility.

The reducer retests the original first, then tries removing whitespace and progressively smaller chunks. It keeps an edit only when the same assertion fails. Provider errors stop the search. The result is the shortest failure observed during this search. Other shorter examples may exist, and a model can behave differently on another run.

Use `POST /api/v1/datasets/reduce` with playground `settings`, one `case` and an integer `budget` (default 8). The original counts toward the limit of 2–32 evaluations for Mock or 2–8 for Gemini. Gemini sends each attempted input and the system instructions to Google. Charges may apply and the provider may retry a temporary outage once. Reduction saves only call metrics in history, regardless of the dataset snapshot setting.

## Optimise system instructions

Open **Optimize** in the playground or Datasets. Choose clearer answers, shorter answers or strict JSON. **Suggest rewrite** uses local rules by default. You can also edit the draft directly. The system variables and their occurrence counts must match the original.

Choosing **Gemini** for drafting sends the system template, goal and counts of failed check types to the configured Gemini model. This can include sensitive text written directly into the template. The drafting request omits variable values, dataset inputs, expected answers and model outputs. Review the proposed instructions before testing or applying them.

**Test both** uses the playground model independently of the drafting method. It runs both versions on the same dataset and shows which assertions improved, regressed or stayed the same. Provider errors exclude the pair from both scores. With Gemini selected in the playground, this sends the rendered instructions and case inputs to Google for two evaluations per case. Charges may apply. Mock ignores system instructions, so use it to check the workflow only. Use meaningful assertions and verify changes on fresh cases before relying on them.

**Apply draft** changes the system instructions in the editor. Use **Save version** to persist the change. Optimiser calls record metrics only. The API routes are `POST /api/v1/optimize/suggest` and `POST /api/v1/optimize/compare`.

## Explore usage and performance

The homepage shows a 7, 14 or 30 day overview in UTC. Select a metric card to change the daily chart. The success gauge counts provider responses, independent of dataset checks. Recent failures show up to three retained failed calls for the selected window without loading saved inputs or outputs. Recent prompts show the latest saved version of each of the three most recently saved prompt names, regardless of date range. Loading a prompt does not run it.

Choose **Full analytics** on the dashboard ([Docker](http://127.0.0.1:8080/analytics) or [source](http://127.0.0.1:5173/analytics)) and select a provider and the last 7, 14, 30, 90 or 365 UTC calendar days (including today). Switch the daily chart between calls, reported tokens, estimated cost and P95 latency. Hover over or focus a bar to inspect a day. The table breaks down results by model. Refresh to include new runs.

Each provider operation counts once, including any internal retry. Success means the provider responded successfully, regardless of dataset assertions. Median and P95 latency include only successful calls. `GET /api/v1/analytics?days=7&provider=all` aggregates local history across workflows without returning prompts or responses. It accepts 1–365 days and providers `all`, `mock` and `gemini`.

On startup and hourly, EdgeSift groups completed UTC days by provider and model. The dashboard combines these summaries with unsummarized calls. It merges latency distributions with three significant digits of precision for completed days, so historical median and P95 values are approximate. Current-day calls are read directly. The first summary build on a large database can take longer than later refreshes.

Cost estimates use [Google's standard Gemini 3.1 Flash-Lite text rates](https://ai.google.dev/gemini-api/docs/pricing#gemini-3.1-flash-lite) by default. Per million tokens, input costs $0.25, cached input $0.025 and output including thinking $1.50. Older records only have input and visible output counts. Mock is free. Estimates omit failed calls and flag successful Gemini calls with missing prices or incomplete usage. Actual charges can differ due to free allowances, discounts and retries.

To change rates, set `GEMINI_RATES` in `backend/.env` using the JSON example in `backend/.env.example` and restart the API. This replaces the entire rate table and applies to historical estimates too.

## Development checks

Run `uv run --locked pytest -q`, `uv run --locked ruff check .` and `uv run --locked ruff format --check .` inside `backend/`. Run `npm run build` inside `frontend/` to type-check and bundle the client.

### Browser tests

Inside `frontend/`, run `npx playwright install chromium --only-shell` once after `npm ci`, then `npm test`. The tests use headless Chromium, a separate Vite server on port 15173 and a FastAPI test server on port 18009. Leave those ports free. The API starts through `uv` with a temporary SQLite database and no Gemini key. The suite checks real Mock workflows and responsive page layouts. Test screenshots are local to `frontend/test-results/`.

With Docker running, use `npm run test:docker` in `frontend/` to run the same browser suite on the packaged app. This starts an isolated Compose project on a random loopback port without the local Gemini configuration, recreates its container, verifies that prompts and history survived, then removes the test resources.
