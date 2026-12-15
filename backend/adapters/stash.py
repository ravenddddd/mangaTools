"""The Stash instance this process was started by.

Stash authenticates a plugin process with a signed session cookie, not an API
key, and reports its own bind address — both handled here so the rest of the
backend only knows `graphql`.
"""

from __future__ import annotations

import json
from typing import Any, Optional


class StashApi:
    def __init__(self, fragment: Any) -> None:
        data = fragment if isinstance(fragment, dict) else {}
        connection = data.get("server_connection", {}) or {}
        if not isinstance(connection, dict):
            connection = {}
        self._scheme: str = (
            connection.get("scheme") or connection.get("Scheme") or "http"
        )
        host = connection.get("host") or connection.get("Host") or "localhost"
        # Stash may report its bind address, which is not connectable on Windows.
        if host in ("0.0.0.0", "::", "[::]", ""):
            host = "127.0.0.1"
        self._host: str = str(host)
        self._port: Any = connection.get("port") or connection.get("Port") or 9999
        self._apikey: str = str(
            connection.get("apikey") or connection.get("ApiKey") or ""
        )
        cookie = (
            connection.get("SessionCookie") or connection.get("sessionCookie") or {}
        )
        if not isinstance(cookie, dict):
            cookie = {}
        name = cookie.get("name") or cookie.get("Name") or ""
        value = cookie.get("value") or cookie.get("Value") or ""
        self._cookie: str = f"{name}={value}" if name and value else ""

    def graphql(
        self,
        query: str,
        variables: Optional[dict[str, Any]] = None,
    ) -> dict[str, Any]:
        import urllib.error
        import urllib.request

        url = f"{self._scheme}://{self._host}:{self._port}/graphql"
        payload: dict[str, Any] = {"query": query}
        if variables:
            payload["variables"] = variables
        headers = {"Content-Type": "application/json"}
        if self._cookie:
            headers["Cookie"] = self._cookie
        if self._apikey:
            headers["ApiKey"] = self._apikey
        request = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers=headers,
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                body = json.loads(response.read().decode("utf-8"))
        except urllib.error.HTTPError as error:
            detail = ""
            try:
                detail = error.read().decode("utf-8", errors="replace")[:300]
            except Exception:  # noqa: BLE001
                detail = ""
            raise RuntimeError(
                "Stash GraphQL request failed (HTTP {}): {}".format(error.code, detail)
            ) from error
        if body.get("errors"):
            raise RuntimeError(f"GQL error: {body['errors']}")
        data = body.get("data", {})
        return data if isinstance(data, dict) else {}
