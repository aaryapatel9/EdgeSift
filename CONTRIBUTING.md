# Contributing to EdgeSift

Start with the [Mock walkthrough](docs/demo.md) and [architecture overview](docs/architecture.md). Use synthetic examples that anyone can reproduce without a provider account.

## Check a change

From `backend/` with Python 3.12 and uv installed, run

```sh
uv sync --locked
uv run ruff check .
uv run ruff format --check .
uv run pytest -q
```

From `frontend/` with Node.js 24 and uv installed, run

```sh
npm ci
npm run build
npx playwright install chromium --only-shell
npm test
```

For container or storage changes, start Docker and run `npm run test:docker` from `frontend/`.

## Open a pull request

Describe what broke, how to reproduce it and what changed. Include a regression test for fixes. For UI changes, try keyboard navigation and a narrow screen and include a screenshot with synthetic data. Keep real prompts, local databases, provider keys and environment files out of commits and issue reports.

Contributions are covered by the [MIT license](LICENSE).
