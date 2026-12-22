"""Single-pass interpolation. No expressions, attribute access or recursive rendering."""

import re
from typing import Annotated

from pydantic import Field

from app.providers import Prompt

PLACEHOLDER = re.compile(r"{{\s*([A-Za-z_][A-Za-z0-9_]{0,63})\s*}}")
Value = Annotated[str, Field(max_length=32000)]


class PlaygroundInput(Prompt):
    variables: dict[str, Value] = Field(default_factory=dict, max_length=64)
    keep_history: bool = Field(default=False, strict=True)

    def render(self) -> Prompt:
        def expand(template: str, limit: int) -> str:
            size = len(template)

            def replace(match: re.Match[str]) -> str:
                nonlocal size
                name = match[1]
                value = self.variables.get(name)
                if value is None or not value.strip():
                    raise ValueError(f"Enter a value for {name}.")
                size += len(value) - len(match[0])
                if size > limit:
                    raise ValueError(f"Rendered prompt exceeds {limit} characters.")
                return value

            return PLACEHOLDER.sub(replace, template)

        return Prompt(
            provider=self.provider,
            model=self.model,
            max_tokens=self.max_tokens,
            system_prompt=expand(self.system_prompt, 8000),
            user_prompt=expand(self.user_prompt, 32000),
        )
