import asyncio
from time import perf_counter

import httpx
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict
from sqlalchemy.orm import Session

from app.analytics import estimate
from app.database import ModelCall, UsageDetail
from app.library import Snapshot
from app.providers import Completion, ModelTarget, Prompt, Provider, ProviderError, RunResult
from app.templates import PlaygroundInput

router = APIRouter(prefix="/api/v1")


@router.get("/models")
def models(request: Request):
    state = request.app.state
    return {
        "mock": "echo",
        "gemini": state.settings.gemini_model,
        "gemini_configured": "gemini" in state.providers,
        "max_tokens": state.settings.max_output_tokens,
        "snapshot_days": state.settings.snapshot_days,
    }


class Comparison(BaseModel):
    model_config = ConfigDict(extra="forbid")
    baseline: PlaygroundInput
    challenger: ModelTarget


class FailedRun(ModelTarget):
    error: str


def prepare(inputs: PlaygroundInput, request: Request) -> tuple[Prompt, Provider, str]:
    try:
        prompt = inputs.render()
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    state = request.app.state
    config = state.settings
    provider: Provider | None = state.providers.get(prompt.provider)
    if provider is None:
        raise HTTPException(503, "Set GEMINI_API_KEY in backend/.env and restart the API.")
    model = prompt.model or ("echo" if prompt.provider == "mock" else config.gemini_model)
    if not model or (prompt.provider == "mock" and model != "echo"):
        raise HTTPException(422, "Choose a valid model for this provider.")
    if prompt.max_tokens > config.max_output_tokens:
        raise HTTPException(422, f"Output limit is {config.max_output_tokens} tokens.")

    return prompt, provider, model


@router.post("/playground/run")
async def run(inputs: PlaygroundInput, request: Request) -> RunResult:
    return await execute(inputs, request, *prepare(inputs, request))


@router.post("/playground/compare")
async def compare(inputs: Comparison, request: Request) -> list[RunResult | FailedRun]:
    baseline = inputs.baseline
    challenger = baseline.model_copy(update=inputs.challenger.model_dump())
    # Validate both targets before starting either potentially billable request.
    targets = [(item, prepare(item, request)) for item in (baseline, challenger)]

    async def attempt(item: PlaygroundInput, target: tuple[Prompt, Provider, str]):
        try:
            return await execute(item, request, *target)
        except HTTPException as exc:
            return FailedRun(provider=item.provider, model=target[2], error=exc.detail)

    return await asyncio.gather(*(attempt(*pair) for pair in targets))


async def execute(
    inputs: PlaygroundInput, request: Request, prompt: Prompt, provider: Provider, model: str
) -> RunResult:
    state = request.app.state
    config = state.settings
    async with state.slots:
        started = perf_counter()
        completion: Completion | None = None
        status = "error"
        try:
            async with asyncio.timeout(config.request_timeout_seconds):
                completion = await provider.generate(prompt, model)
            status = "ok"
        except (TimeoutError, httpx.TimeoutException) as exc:
            raise HTTPException(504, "Model request timed out.") from exc
        except httpx.HTTPStatusError as exc:
            code = exc.response.status_code
            if code == 503:
                raise HTTPException(
                    503,
                    "Gemini is temporarily unavailable. Try again later or choose another model.",
                ) from exc
            if code == 429:
                raise HTTPException(429, "Provider quota or rate limit reached.") from exc
            if code in (401, 403):
                raise HTTPException(
                    502, "Gemini denied access. Check API key permissions."
                ) from exc
            if code == 404:
                raise HTTPException(502, "Gemini model not found. Check the model ID.") from exc
            if code == 400:
                raise HTTPException(
                    502, "Gemini rejected the request. Check the API key and generation settings."
                ) from exc
            raise HTTPException(502, f"Gemini returned HTTP {code}. Try again later.") from exc
        except (httpx.HTTPError, ProviderError) as exc:
            raise HTTPException(502, "No usable response from the provider.") from exc
        finally:
            elapsed = round((perf_counter() - started) * 1000, 2)
            with Session(state.engine) as session, session.begin():
                call = ModelCall(
                    provider=prompt.provider,
                    model=model,
                    latency_ms=elapsed,
                    status=status,
                    input_tokens=completion.input_tokens if completion else None,
                    output_tokens=completion.output_tokens if completion else None,
                )
                session.add(call)
                keep = inputs.keep_history and config.snapshot_days > 0
                if keep or (completion and prompt.provider == "gemini"):
                    session.flush()
                if completion and prompt.provider == "gemini":
                    session.add(
                        UsageDetail(
                            call_id=call.id, thinking=completion.thinking, cached=completion.cached
                        )
                    )
                if keep:
                    session.add(
                        Snapshot(
                            call_id=call.id,
                            inputs=inputs.model_dump(exclude={"keep_history"}) | {"model": model},
                            output=completion.model_dump() if completion else None,
                        )
                    )
    return RunResult(
        provider=prompt.provider,
        model=model,
        latency_ms=elapsed,
        estimated_cost=estimate(
            config,
            prompt.provider,
            model,
            completion.input_tokens,
            completion.output_tokens,
            completion.thinking,
            completion.cached,
        ),
        **completion.model_dump(),
    )
