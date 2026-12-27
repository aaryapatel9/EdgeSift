FROM node:24-bookworm-slim AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim-bookworm AS dependencies
WORKDIR /srv
RUN pip install --no-cache-dir uv==0.12.7
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --locked --no-dev --no-install-project --no-python-downloads

FROM python:3.12-slim-bookworm
WORKDIR /srv
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 \
    DATABASE_URL=sqlite:////data/edgesift.db
RUN groupadd --gid 10001 edgesift && useradd --uid 10001 --gid edgesift --no-create-home edgesift \
    && install -d -o edgesift -g edgesift /data
COPY --from=dependencies /srv/.venv ./.venv
COPY backend/app/ ./app/
COPY --from=web /web/dist/ ./web/
USER edgesift
EXPOSE 8000
HEALTHCHECK --interval=10s --timeout=4s --start-period=10s --retries=5 \
    CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=3).close()"]
CMD ["/srv/.venv/bin/python", "-m", "uvicorn", "app.web:packaged_app", "--factory", "--host", "0.0.0.0", "--port", "8000"]
