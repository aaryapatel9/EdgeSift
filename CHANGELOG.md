# EdgeSift 1.0.0

First stable release for local, single-user evaluation of LLM prompts.

- Save prompt revisions, render variables and compare responses side by side.
- Run datasets against Mock or Google Gemini and inspect failed assertions.
- Reduce a failing input with delta debugging and retest a revised prompt.
- Review call history, latency, token usage and failures in the dashboard.
- Start the app with `docker compose up --build --wait`. The Mock provider needs no API key.

## Try the example

[Follow the walkthrough](https://github.com/aaryapatel9/EdgeSift/blob/v1.0.0/docs/demo.md) or download the attached video. In the recorded Mock run, EdgeSift reduced a 100-character failure to the five characters `ORBIT` in 16 evaluations.

## Before using real data

The app has no login and stores local data in SQLite. Keep it on a trusted machine. Gemini sends prompts to Google and may incur charges. Repeated model calls can produce different results.
