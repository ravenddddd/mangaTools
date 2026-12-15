"""Mode dispatch and the only writer of the result line.

Stash reads the plugin's answer from a single stdout line: a handler's return
value becomes `{"output": ...}`, a `PluginError` becomes `{"error": ...}`, and
anything else is reported as an error with a traceback on stderr.
"""

from __future__ import annotations

import sys
from typing import Any, Callable, Optional, Sequence

from ..core import protocol
from ..core.errors import PluginError

Handler = Callable[[Any], Any]


def handler_for(mode: str) -> Optional[Handler]:
    if mode != "task":
        return None
    from ..ops import tasks

    return tasks.run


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
