"""One HTTP helper. Returns `(status, body, headers)` and never raises."""

from __future__ import annotations

from typing import Any, Callable, Optional


def get(
    url: str,
    headers: Optional[dict[str, str]] = None,
    timeout: int = 20,
) -> tuple[int, str, Any]:
    import urllib.error
    import urllib.request

    request = urllib.request.Request(url, headers=headers or {}, method="GET")
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            body = response.read().decode("utf-8", errors="replace")
            return response.status, body, response.headers
    except urllib.error.HTTPError as error:
        body = error.read().decode("utf-8", errors="replace") if error.fp else ""
        return error.code, body, (error.headers or {})
    except Exception as error:  # noqa: BLE001 - the caller reports it
        return 0, str(error), {}


def download(
    url: str,
    dest: str,
    headers: Optional[dict[str, str]] = None,
    timeout: int = 120,
    form: Optional[dict[str, str]] = None,
    on_progress: Optional[Callable[[int, int], None]] = None,
) -> tuple[int, str, int]:
    """Streams a response into `dest`. Returns `(status, content-type, bytes)`.

    An archive is hundreds of megabytes; reading it into a string the way `get`
    does would hold all of it in memory and then decode it as text. The caller
    looks at the content type to tell an archive from one more HTML page, which
    is why it is returned rather than dropped.

    `form` turns the request into a form POST — the archiver starts an archive
    from a form rather than a link, and the answer can still be either the file
    or one more page.

    `on_progress(done, total)` is called about fifty times over a body whose
    length the server declared; `total` is 0 when it did not. It is reporting,
    not control: the call cannot stop the download.
    """
    import urllib.error
    import urllib.parse
    import urllib.request

    body = urllib.parse.urlencode(form).encode("utf-8") if form else None
    request_headers = dict(headers or {})
    if body is not None:
        request_headers["Content-Type"] = "application/x-www-form-urlencoded"
    request = urllib.request.Request(
        url,
        data=body,
        headers=request_headers,
        method="POST" if body is not None else "GET",
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            content_type = str(response.headers.get("Content-Type", "") or "")
            try:
                total = int(response.headers.get("Content-Length", 0) or 0)
            except (TypeError, ValueError):
                total = 0
            # Pages are hops, not the download: their bytes are not progress.
            report = on_progress if "html" not in content_type.lower() else None
            # About fifty reports, not one per 64 KiB chunk.
            step = max(total // 50, 1) if total else 0
            next_report = step
            size = 0
            with open(dest, "wb") as out:
                while True:
                    chunk = response.read(1 << 16)
                    if not chunk:
                        break
                    out.write(chunk)
                    size += len(chunk)
                    if report and step and size >= next_report:
                        report(size, total)
                        next_report += step
            if report and total:
                report(size, total)
            return int(getattr(response, "status", 200) or 200), content_type, size
    except urllib.error.HTTPError as error:
        content_type = str(
            (error.headers.get("Content-Type", "") if error.headers else "") or ""
        )
        return error.code, content_type, 0
    except Exception as error:  # noqa: BLE001 - the caller reports it
        return 0, str(error), 0
