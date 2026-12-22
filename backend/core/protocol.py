"""The process boundary: one JSON fragment in, one JSON line out.

Stash writes the plugin input to stdin as JSON and reads the answer from a single
stdout line shaped `{"output": ...}` or `{"error": ...}`. Arguments arrive as
plain values in the `args` map.
"""

from __future__ import annotations

import json
import sys
from typing import Any, Optional, Sequence


class PluginInput:
    def __init__(self, fragment: Any) -> None:
        self._fragment: dict[str, Any] = fragment if isinstance(fragment, dict) else {}
        args = self._fragment.get("args", {}) or {}
        self._args: dict[str, Any] = args if isinstance(args, dict) else {}

    @property
    def mode(self) -> str:
        return str(self._args.get("mode", "") or "")

    def arg(self, key: str, default: Any = "") -> Any:
        return self._args.get(key, default)


def read_fragment(argv: Optional[Sequence[str]] = None) -> dict[str, Any]:
    arguments = list(sys.argv if argv is None else argv)
    if len(arguments) > 1:
        fragment = json.loads(arguments[1])
    else:
        fragment = json.loads(sys.stdin.read())
    return fragment if isinstance(fragment, dict) else {}


def emit(payload: dict[str, Any]) -> None:
    """Write the one line Stash reads. ASCII off: titles are Japanese."""
    sys.stdout.write(json.dumps(payload, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def emit_result(value: Any) -> None:
    emit({"output": value})


def emit_error(message: str) -> None:
    emit({"error": message})
