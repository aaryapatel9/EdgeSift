"""Shared request and response contract for local and hosted models."""

import asyncio
from typing import Literal, Protocol

import httpx
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator


class ModelTarget(BaseModel):
    model_config = ConfigDict(extra="forbid")
    provider: Literal["mock", "gemini"] = "mock"
    model: str | None = Field(default=None, pattern=r"^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$")


class Prompt(ModelTarget):
    system_prompt: str = Field(default="", max_length=8000)
    user_prompt: str = Field(min_length=1, max_length=32000)
    max_tokens: int = Field(default=256, ge=1, le=8192, strict=True)

    @field_validator("user_prompt")
    @classmethod
    def require_text(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Enter a prompt")
        return value


class Completion(BaseModel):
    content: str
    input_tokens: int | None = Field(default=None, ge=0)
    output_tokens: int | None = Field(default=None, ge=0)
    thinking: int = Field(default=0, ge=0)
    cached: int = Field(default=0, ge=0)
    finish_reason: str | None = None


class RunResult(Completion):
    provider: str
    model: str
    latency_ms: float
    estimated_cost: float | None = None


class Provider(Protocol):
    async def generate(self, request: Prompt, model: str) -> Completion: ...


class MockProvider:
    async def generate(self, request: Prompt, model: str) -> Completion:
        return Completion(content=request.user_prompt, finish_reason="echo")


class ProviderError(Exception):
    pass


class GeminiProvider:
    def __init__(self, client: httpx.AsyncClient, key: str):
        self.client = client
        self.key = key

    async def generate(self, request: Prompt, model: str) -> Completion:
        payload = {
            "contents": [{"role": "user", "parts": [{"text": request.user_prompt}]}],
            "generationConfig": {"maxOutputTokens": request.max_tokens},
        }
        if request.system_prompt:
            payload["systemInstruction"] = {"parts": [{"text": request.system_prompt}]}
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
        headers = {"x-goog-api-key": self.key}
        response = await self.client.post(url, json=payload, headers=headers)
        # Retry only an explicit service outage, within the caller's overall timeout.
        if response.status_code == 503:
            delay = response.headers.get("Retry-After", "1")
            if delay.isascii() and delay.isdigit() and len(delay) <= 2 and int(delay) <= 5:
                await asyncio.sleep(max(1, int(delay)))
                response = await self.client.post(url, json=payload, headers=headers)
        response.raise_for_status()
        try:
            data = response.json()
            candidate = data["candidates"][0]
            usage = data.get("usageMetadata", {})
            content = "".join(
                part.get("text", "")
                for part in candidate["content"]["parts"]
                if not part.get("thought")
            )
            if not content.strip():
                raise ProviderError
            return Completion(
                content=content,
                input_tokens=usage.get("promptTokenCount"),
                output_tokens=usage.get("candidatesTokenCount"),
                thinking=usage.get("thoughtsTokenCount", 0),
                cached=usage.get("cachedContentTokenCount", 0),
                finish_reason=candidate.get("finishReason"),
            )
        except (
            KeyError,
            IndexError,
            AttributeError,
            TypeError,
            ValueError,
            ValidationError,
        ) as exc:
            raise ProviderError from exc
