<p align="center">
  <img src="frontend/public/mark.svg" alt="" width="58">
</p>

<h1 align="center">EdgeSift</h1>

<p align="center">
  Test LLM prompts locally, compare revisions, and shrink failing inputs into repeatable test cases.
</p>

<p align="center">
  <a href="https://github.com/aaryapatel9/EdgeSift/actions/workflows/checks.yml"><img alt="Build and tests" src="https://github.com/aaryapatel9/EdgeSift/actions/workflows/checks.yml/badge.svg"></a>
</p>
<p align="center">
  <a href="https://github.com/aaryapatel9/EdgeSift/raw/main/docs/media/edgesift-demo.mp4"><strong>Download the 40-second demo</strong></a>
  &nbsp;·&nbsp; <a href="docs/demo.md">Walkthrough</a>
  &nbsp;·&nbsp; <a href="docs/architecture.md">Architecture</a>
  &nbsp;·&nbsp; <a href="docs/guide.md">User guide</a>
  &nbsp;·&nbsp; <a href="CHANGELOG.md">Changelog</a>
  &nbsp;·&nbsp; <a href="CONTRIBUTING.md">Contributing</a>
  &nbsp;·&nbsp; <a href="LICENSE">MIT license</a>
</p>

![EdgeSift dashboard with daily requests, success rate, model performance and recent failures](docs/media/dashboard.png)

*Dashboard preview with synthetic data. The [recorded demo](docs/media/edgesift-demo.mp4) runs the local Mock provider.*

## Try it with no API key

You can run the entire [sample data walkthrough](docs/demo.md) without API keys or a Google account. Mock echoes your input locally, so the example failure is reproducible.

From a clone of this repository, run Docker Compose v2.24 or newer with Linux containers.

```sh
docker compose up --build --wait
```

Open [EdgeSift](http://127.0.0.1:8080/) and choose **Playground**. The default Mock provider echoes your input. Run `docker compose down` to stop the app. Your saved prompts and history stay in a Docker volume.

[Run from source](docs/guide.md#run-from-source) · [Configure Gemini](docs/guide.md#use-gemini) · [Local API docs](http://127.0.0.1:8080/docs)

## Turn a failed check into a regression test

Suppose a public release note must never mention the internal codename `ORBIT`. A request can succeed while its response breaks that rule. EdgeSift checks the output and searches for a shorter input that triggers the same failure.

1. Leave **Mock · local** selected. Open **Datasets → Import** and choose [examples/release-notes.json](examples/release-notes.json).
2. Select **Run dataset**. Three checks pass. The fourth fails because Mock echoes the codename.
3. Choose **Failures & errors only → Reduce failure → Start reduction**. The default search reduces the 100-character input to **`ORBIT`** in 16 evaluations.
4. Choose **Add as new case** and rerun the dataset. Both the original and the five-character input fail. **Export** saves the cases for future runs.

[Follow the illustrated walkthrough](docs/demo.md) · [Inspect the automated test](frontend/tests/demo.spec.ts) · [Read the reduction algorithm](backend/app/datasets.py)

<details>
<summary>See the original input and the five-character result</summary>

![Failed release-note assertion reduced to ORBIT in 16 evaluations](docs/media/reduction.png)

</details>

## What you can evaluate

| Question | Where to look |
| --- | --- |
| What will the model receive? | [Playground](docs/guide.md#templates-and-history) renders template variables and saves named prompt versions. |
| Do two models respond differently? | [Compare](docs/guide.md#compare-models) sends the same rendered prompt to both and shows output and latency side by side. |
| Which inputs break a rule? | [Datasets](docs/guide.md#datasets-and-automated-checks) runs up to 12 cases with text, JSON and nonempty checks. |
| Did a rewrite introduce regressions? | [Optimize](docs/guide.md#optimise-system-instructions) tests original and revised instructions against the same cases. |
| Where did tokens and time go? | [Analytics](docs/guide.md#explore-usage-and-performance) tracks usage, estimated cost, errors, median and P95 latency by model. |

Mock is useful for deterministic workflow tests. It ignores system instructions. Use a configured Gemini model to measure the effect of changing those instructions. Live calls send data to Google and may incur charges.

## Under the hood

**React and TypeScript** provide the browser workspace. **FastAPI** validates requests, limits concurrent calls and runs the checks. **SQLite** stores prompt versions, call metrics and daily summaries. Docker packages the UI and API in one container.

The local API has no authentication. Keep it on loopback. Input and response snapshots are opt-in, and the database stores plain text. [Review storage and retention](docs/guide.md#manage-local-history) before working with sensitive data.

[Architecture diagram and request flow](docs/architecture.md) · [Backend tests](backend/tests) · [Browser tests](frontend/tests) · [Development checks](docs/guide.md#development-checks)


## Contributing

Try the [Mock walkthrough](docs/demo.md), then pick an [unassigned good first issue](https://github.com/aaryapatel9/EdgeSift/issues?q=is%3Aopen+is%3Aissue+label%3A%22good+first+issue%22+no%3Aassignee) or suggest a small improvement. See [CONTRIBUTING.md](CONTRIBUTING.md) for local checks and the review process.

Thanks to [everyone who contributed](https://github.com/aaryapatel9/EdgeSift/graphs/contributors).

[![EdgeSift contributors](https://contrib.rocks/image?repo=aaryapatel9/EdgeSift)](https://github.com/aaryapatel9/EdgeSift/graphs/contributors)
