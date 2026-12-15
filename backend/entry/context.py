"""What one plugin invocation has: the input, the Stash connection, the directory."""

from __future__ import annotations

from typing import Any

from ..adapters.stash import StashApi
from ..core.protocol import PluginInput


class Ctx:
    def __init__(self, fragment: Any, plugin_dir: str) -> None:
        self.input = PluginInput(fragment)
        self.stash = StashApi(fragment)
        self.plugin_dir = plugin_dir

    @property
    def mode(self) -> str:
        return self.input.mode

    def arg(self, key: str, default: Any = "") -> Any:
        return self.input.arg(key, default)

    def raw_arg(self, key: str, default: Any = None) -> Any:
        return self.input.raw_arg(key, default)
