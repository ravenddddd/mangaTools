"""Mode dispatch and the only writer of the result line.

Stash reads the plugin's answer from a single stdout line: a handler's return
value becomes `{"output": ...}`, a `PluginError` becomes `{"error": ...}`, and
anything else is reported as an error with a traceback on stderr.

Handlers are imported per mode, so a page call does not pay for the task module
and vice versa.
"""

from __future__ import annotations

import importlib
import sys
from typing import Any, Callable, Optional, Sequence, cast

from ..core import protocol
from ..core.errors import PluginError

Handler = Callable[[Any], Any]

MODES: dict[str, tuple[str, str]] = {
    "task": ("backend.ops.tasks", "run"),
}


def handler_for(mode: str) -> Optional[Handler]:
    spec = MODES.get(mode)
    if spec is None:
        return None
    module, attribute = spec
    return cast(Handler, getattr(importlib.import_module(module), attribute))


def main(plugin_dir: str, argv: Optional[Sequence[str]] = None) -> None:
    try:
        from .context import Ctx

        fragment = protocol.read_fragment(argv)
        ctx = Ctx(fragment, plugin_dir)
        mode = (ctx.mode or "").strip()
        handler = handler_for(mode)
        if handler is None:
            raise PluginError("main.unknownMode", mode=mode or "(empty)")
        protocol.emit_result(handler(ctx))
    except PluginError as error:
        protocol.emit_error(error.wire())
    except Exception as error:  # noqa: BLE001 - the one line back is the channel
        import traceback

        print("FATAL: {!r}".format(error), file=sys.stderr, flush=True)
        traceback.print_exc(file=sys.stderr)
        protocol.emit_error("{}: {}".format(type(error).__name__, error))
        sys.exit(1)
