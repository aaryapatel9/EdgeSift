# How EdgeSift runs a check

[Overview](../README.md) · [User guide](guide.md) · [Reproduce the example](demo.md)

```mermaid
flowchart TB
    UI["React + TypeScript · browser"]
    subgraph local["Local FastAPI server"]
      API["Validate requests and render templates"]
      Bench["Playground and model comparison"]
      Suite["Datasets and prompt experiments"]
      Reduce["Failure reduction"]
      Run["Shared execution · concurrency limit and timeout"]
      Echo["Mock · local echo"]
      Reports["History and analytics"]
      Job["Hourly summaries and optional expiry"]
    end
    DB[("SQLite")]
    Google["Google Gemini · optional"]
    UI -->|HTTP| API
    API --> Bench
    API --> Suite
    API --> Reduce
    Bench --> Run
    Suite --> Run
    Reduce --> Run
    Run --> Echo
    Run -.->|Selected live calls| Google
    Run -->|Metrics and optional snapshots| DB
    API -->|Saved prompt versions| DB
    DB --> Reports
    Reports --> UI
    Job <--> DB
```

The [Docker image](../Dockerfile) serves the built React app and FastAPI from one origin. In development, [Vite](../frontend/vite.config.ts) forwards `/api` to FastAPI. Both setups use the same [client contract](../frontend/src/api.ts). The server has no authentication and is intended for local use.

## Follow one dataset case

1. **Prepare the request.** [Datasets](../frontend/src/Datasets.tsx) submits the playground settings and the cases. The server validates each case before starting the batch. The system instructions use the playground variables. Each case replaces the user message literally, so braces inside a test input stay intact.
2. **Call the provider.** [The shared executor](../backend/app/playground.py) acquires a concurrency slot and applies the request timeout. The [Mock provider](../backend/app/providers.py) echoes the rendered user message. Gemini uses a server-side key and can retry a temporary service outage within the timeout.
3. **Record the operation.** The executor saves provider status, model, latency and available usage counts. The dashboard success rate measures whether a provider responded successfully. The dataset evaluates the response separately.
4. **Check the output.** [The evaluator](../backend/app/datasets.py) reports `pass`, `fail` or `error`. In the [example](../examples/release-notes.json), Mock returns the word `ORBIT` successfully and the Excludes assertion fails. A timeout instead produces an error.
5. **Compare instructions.** [Optimize](../backend/app/optimizer.py) runs a baseline and draft over the same cases. If either call in a pair errors, both scores exclude that pair. This keeps the denominators comparable.

## How reduction works

The [reducer](../backend/app/datasets.py) rechecks the original input, then tries removing surrounding whitespace and chunks of text. If a candidate still fails the same assertion, it becomes the new input. Otherwise the search tries another deletion or smaller chunks. The reducer skips duplicate and blank candidates.

The original recheck consumes one evaluation. The search stops if the original passes, a provider errors, no more edits work, or the budget runs out. Mock allows up to 32 evaluations and Gemini up to 8. The result is the shortest failure seen during that search. There is no general guarantee of a global minimum.

## Storage and privacy

| Data | Where it lives | When it is written |
| --- | --- | --- |
| Drafts and dataset cases | Browser memory | While editing. Export a dataset to keep it across reloads. |
| Prompt versions | SQLite | Explicit save. Includes template text and settings, excluding variable values. |
| Call metrics | SQLite | Each executed provider operation, including errors. |
| Input and response snapshots | SQLite | Per-run opt-in when enabled. Reduction and optimization always skip them. |
| Daily usage | SQLite | [Maintenance](../backend/app/retention.py) groups completed UTC days by model and provider on startup and hourly. |

[Analytics](../backend/app/analytics.py) combines daily summaries with raw calls for unsummarized days. It merges latency distributions before computing median and P95. Completed days use three significant digits for latency. Cost estimates use current configured rates, including for historical calls.

The local database and exported files can contain plain text. Gemini operations send the relevant input to Google. The API key stays on the server. Automatic expiry is off by default. See [retention settings](guide.md#manage-local-history) before enabling it.
