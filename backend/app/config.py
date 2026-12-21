from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", env_ignore_empty=True)

    database_url: str = "sqlite:///./edgesift.db"
    gemini_api_key: SecretStr | None = None
    gemini_model: str | None = Field(default=None, pattern=r"^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$")
    request_timeout_seconds: float = Field(default=45, gt=0, le=120)
    max_concurrent_requests: int = Field(default=3, ge=1, le=10)
    max_output_tokens: int = Field(default=1024, ge=1, le=8192)
