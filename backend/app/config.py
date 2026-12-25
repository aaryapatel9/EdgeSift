from decimal import Decimal

from pydantic import BaseModel, Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Rates(BaseModel):
    """USD per million text tokens."""

    input: Decimal = Field(ge=0)
    output: Decimal = Field(ge=0)
    cached: Decimal | None = Field(default=None, ge=0)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", env_ignore_empty=True)

    database_url: str = "sqlite:///./edgesift.db"
    gemini_api_key: SecretStr | None = None
    gemini_model: str | None = Field(default=None, pattern=r"^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$")
    gemini_rates: dict[str, Rates] = {
        "gemini-3.1-flash-lite": Rates(input="0.25", output="1.50", cached="0.025")
    }
    request_timeout_seconds: float = Field(default=45, gt=0, le=120)
    max_concurrent_requests: int = Field(default=3, ge=1, le=10)
    max_output_tokens: int = Field(default=1024, ge=1, le=8192)
