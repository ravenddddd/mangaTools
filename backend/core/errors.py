"""A failure the page can translate.

The backend holds no sentences: it answers with a code and parameters, and the
UI's catalogs own the wording (the same rule the rest of the plugin follows).
"""

from __future__ import annotations

import json
from typing import Any


class PluginError(Exception):
    def __init__(self, code: str, **params: Any) -> None:
        super().__init__(code)
        self.code = code
        self.params = params

    def wire(self) -> str:
        return json.dumps(
            {"code": self.code, "params": self.params}, ensure_ascii=False
        )
