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


## Your first pull request

Fork EdgeSift, clone your fork and create a branch with `git switch -c fix/short-description`. Open the folder in a dev container or follow the [local setup](docs/guide.md#run-from-source). Start with Mock and run the walkthrough before changing the code. A documentation fix only needs a check of the affected links, commands and rendered text.

Choose an unassigned issue marked **good first issue** or **help wanted**. Comment `/assign` on one issue at a time. Use `/unassign` if your plans change. Post an update within seven days or ask for help. Maintainers can free inactive claims after checking for linked work. Discuss larger changes before starting.

Push your branch and open a PR against main. Link the issue with `Closes #123`, replacing 123 with the issue number. Reviewers check reproducibility, tests, privacy and scope. See the [code of conduct](CODE_OF_CONDUCT.md) and [security policy](SECURITY.md).

## AI-assisted contributions

AI tools are welcome. Mention how you used them in the PR, verify the results locally and be ready to explain each change. Never submit private data to a model.

## Becoming a maintainer

Start with a small fix, help reproduce reports and review changes in an area you know. After sustained contributions, discuss responsibility for that area with @aaryapatel9, who makes final release and access decisions.
