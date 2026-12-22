"""Fetching site icons from shop domains."""

import base64
import http.server
import struct
import threading
import unittest
from typing import Any
from unittest import mock

from backend.core.errors import PluginError
from backend.ops import site_icon


def png_bytes() -> bytes:
    header = struct.pack(">IIBBBBB", 64, 64, 8, 6, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + struct.pack(">I", len(header))
        + b"IHDR"
        + header
        + b"\x00\x00\x00\x00"
    )


DATA_URI_PREFIX = "data:image/png;base64,"


class FakeCtx:
    def __init__(self, args: dict[str, object]) -> None:
        self.args = args

    def arg(self, key: str, default: object = "") -> object:
        return self.args.get(key, default)


class IconParseTest(unittest.TestCase):
    def test_prefers_touch_icons_and_resolves_links(self) -> None:
        html = (
            '<link rel="icon" href="small.png">'
            '<link rel="apple-touch-icon" href="/touch.png">'
            '<link rel="shortcut icon" href="https://cdn.test/fav.ico">'
            '<link rel="stylesheet" href="/style.css">'
        )
        self.assertEqual(
            site_icon.parse_icon_links(html, "https://shop.test/page"),
            [
                "https://shop.test/touch.png",
                "https://shop.test/small.png",
                "https://cdn.test/fav.ico",
            ],
        )

    def test_sniff_icon_accepts_raster_formats_only(self) -> None:
        self.assertEqual(site_icon.sniff_icon(png_bytes()), "image/png")
        self.assertEqual(site_icon.sniff_icon(b"\xff\xd8\xff\xe0rest"), "image/jpeg")
        self.assertEqual(site_icon.sniff_icon(b"GIF89a...."), "image/gif")
        self.assertEqual(
            site_icon.sniff_icon(b"RIFF\x00\x00\x00\x00WEBPrest"), "image/webp"
        )
        self.assertEqual(site_icon.sniff_icon(b"\x00\x00\x01\x00rest"), "image/x-icon")
        self.assertIsNone(site_icon.sniff_icon(b"<svg></svg>"))
        self.assertIsNone(site_icon.sniff_icon(b"<html></html>"))

    def test_normalizes_only_bare_domains(self) -> None:
        self.assertEqual(
            site_icon.normalize_fetch_domain("DLSite.com."), "dlsite.com"
        )
        self.assertEqual(
            site_icon.normalize_fetch_domain("example.test"), "example.test"
        )
        for bad in (
            "",
            "localhost",
            "example.test:8080",
            "https://example.test/",
            "user@example.test",
            "*.example.test",
        ):
            with self.subTest(bad=bad):
                self.assertEqual(site_icon.normalize_fetch_domain(bad), "")


class IconFetchTest(unittest.TestCase):
    def serve(self, routes: dict[str, tuple[bytes, str]]) -> str:
        class Handler(http.server.BaseHTTPRequestHandler):
            def do_GET(self) -> None:
                route = routes.get(self.path)
                if route is None:
                    self.send_response(404)
                    self.end_headers()
                    return
                body, content_type = route
                self.send_response(200)
                self.send_header("Content-Type", content_type)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, format: str, *args: Any) -> None:
                return

        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        port = int(server.server_address[1])
        return "http://127.0.0.1:{}".format(port)

    def test_uses_the_page_icon_link_first(self) -> None:
        data = png_bytes()
        base = self.serve(
            {
                "/": (
                    b'<link rel="icon" href="/bad.png">'
                    b'<link rel="apple-touch-icon" href="/touch.png">',
                    "text/html",
                ),
                "/touch.png": (data, "image/png"),
                "/bad.png": (b"not an icon", "text/html"),
            }
        )
        self.assertEqual(
            site_icon.icon_from_site_url(base + "/"), ("image/png", data)
        )

    def test_falls_back_to_favicon_ico(self) -> None:
        ico = b"\x00\x00\x01\x00" + b"\x00" * 32
        base = self.serve(
            {
                "/": (b"<html><body>no icon link</body></html>", "text/html"),
                "/favicon.ico": (ico, "image/x-icon"),
            }
        )
        self.assertEqual(
            site_icon.icon_from_site_url(base + "/"), ("image/x-icon", ico)
        )

    def test_skips_an_invalid_icon_link_and_refuses_oversized_icons(self) -> None:
        ico = b"\x00\x00\x01\x00" + b"\x00" * 32
        big = png_bytes() + b"x" * (site_icon.MAX_ICON_BYTES + 1)
        base = self.serve(
            {
                "/": (b'<link rel="icon" href="/big.png">', "text/html"),
                "/big.png": (big, "image/png"),
                "/favicon.ico": (ico, "image/x-icon"),
            }
        )
        self.assertEqual(
            site_icon.icon_from_site_url(base + "/"), ("image/x-icon", ico)
        )

    def test_fetch_handler_answers_a_data_uri_or_raises(self) -> None:
        data = png_bytes()
        ctx = FakeCtx({"domains": ["first.test", "second.test"]})
        with mock.patch.object(
            site_icon,
            "fetch_icon_for_domain",
            side_effect=[None, ("image/png", data)],
        ) as fetch_one:
            result = site_icon.fetch(ctx)  # type: ignore[arg-type]
        self.assertEqual(
            result["dataUrl"],
            DATA_URI_PREFIX + base64.b64encode(data).decode("ascii"),
        )
        self.assertEqual(
            [call.args[0] for call in fetch_one.call_args_list],
            ["first.test", "second.test"],
        )

        with mock.patch.object(site_icon, "fetch_icon_for_domain", return_value=None):
            with self.assertRaises(PluginError) as caught:
                site_icon.fetch(ctx)  # type: ignore[arg-type]
        self.assertEqual(caught.exception.code, "assets.fetchFailed")


class EntryDispatchTest(unittest.TestCase):
    def test_the_site_icon_mode_has_a_handler(self) -> None:
        from backend.entry.main import handler_for

        self.assertIs(handler_for("icon.fetch"), site_icon.fetch)
