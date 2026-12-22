"""What one plugin invocation has: the input and the Stash connection."""

from __future__ import annotations

from typing import Any

from ..adapters.stash import StashApi
from ..core.protocol import PluginInput


class Ctx:
    def __init__(self, fragment: Any) -> None:
        self.input = PluginInput(fragment)
        self.stash = StashApi(fragment)

    @property
    def mode(self) -> str:
        return self.input.mode

    def arg(self, key: str, default: Any = "") -> Any:
        return self.input.arg(key, default)
