"""Uploading and pruning shop icon files."""

import base64
import os
import struct
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

from backend.core.errors import PluginError
from backend.ops import assets


def png_bytes(width: int = 64, height: int = 64) -> bytes:
    header = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    return (
        assets.PNG_SIGNATURE
        + struct.pack(">I", len(header))
        + b"IHDR"
        + header
        + b"\x00\x00\x00\x00"
    )


def data_uri(data: bytes) -> str:
    return assets.DATA_URI_PREFIX + base64.b64encode(data).decode("ascii")


class FakeCtx:
    def __init__(self, args: dict[str, object]) -> None:
        self.args = args

    def arg(self, key: str, default: object = "") -> object:
        return self.args.get(key, default)


class StoreIconTest(unittest.TestCase):
    def test_writes_a_content_addressed_png(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / "assets"
            data = png_bytes()
            path = assets.store_icon(data_uri(data), "shop", root)

            self.assertRegex(path, r"^shops/uploaded-[0-9a-f]{16}\.png$")
            self.assertEqual((root / path).read_bytes(), data)

            again = assets.store_icon(data_uri(data), "shop", root)
            self.assertEqual(again, path)

            other = assets.store_icon(
                data_uri(png_bytes() + b"other"), "shop", root
            )
            self.assertNotEqual(other, path)

    def test_rejects_values_that_are_not_the_expected_png(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / "assets"
            cases: list[tuple[object, str]] = [
                ("", "assets.badImage"),
                ("data:image/jpeg;base64,AA==", "assets.badImage"),
                ("data:image/png;base64,***", "assets.badImage"),
                (data_uri(b"not a png"), "assets.badImage"),
                (data_uri(png_bytes(32, 32)), "assets.badImage"),
                (
                    "data:image/png;base64," + "A" * (assets.MAX_DATA_URI + 4),
                    "assets.tooLarge",
                ),
            ]
            for value, code in cases:
                with self.subTest(value=str(value)[:24]):
                    with self.assertRaises(PluginError) as caught:
                        assets.store_icon(value, "shop", root)
                    self.assertEqual(caught.exception.code, code)

    def test_rejects_an_unknown_kind(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            with self.assertRaises(PluginError) as caught:
                assets.store_icon(
                    data_uri(png_bytes()), "other", Path(temp) / "assets"
                )
            self.assertEqual(caught.exception.code, "assets.badKind")


class PruneIconsTest(unittest.TestCase):
    def test_removes_only_old_unreferenced_uploads(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / "assets"
            directory = root / "shops"
            directory.mkdir(parents=True)
            now = time.time()
            old = now - assets.PRUNE_GRACE_SECONDS - 60

            def make(name: str, mtime: float) -> Path:
                path = directory / name
                path.write_bytes(b"x")
                os.utime(path, (mtime, mtime))
                return path

            kept = make("uploaded-keep.png", old)
            removed = make("uploaded-old.png", old)
            recent = make("uploaded-recent.png", now)
            builtin = make("favicon-dlsite.ico", old)
            other = make("notes.txt", old)

            count = assets.prune_icons(
                root, "shop", ["shops/uploaded-keep.png"], now=now
            )

            self.assertEqual(count, 1)
            self.assertTrue(kept.exists())
            self.assertFalse(removed.exists())
            self.assertTrue(recent.exists())
            self.assertTrue(builtin.exists())
            self.assertTrue(other.exists())

    def test_ignores_keep_entries_outside_the_shop_folder(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / "assets"
            directory = root / "shops"
            directory.mkdir(parents=True)
            path = directory / "uploaded-elsewhere.png"
            path.write_bytes(b"x")
            old = time.time() - assets.PRUNE_GRACE_SECONDS - 60
            os.utime(path, (old, old))

            count = assets.prune_icons(
                root,
                "shop",
                ["icons/uploaded-elsewhere.png", "shops/nested/file.png"],
            )
            self.assertEqual(count, 1)
            self.assertFalse(path.exists())

    def test_a_missing_directory_removes_nothing(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            self.assertEqual(
                assets.prune_icons(Path(temp) / "assets", "shop", []), 0
            )


class HandlerTest(unittest.TestCase):
    def test_upload_returns_the_written_path(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            with mock.patch.object(
                assets, "plugin_assets_dir", return_value=root / "assets"
            ):
                result = assets.upload(
                    FakeCtx(  # type: ignore[arg-type]
                        {"kind": "shop", "data": data_uri(png_bytes())}
                    )
                )
            self.assertRegex(
                str(result.get("path")),
                r"^shops/uploaded-[0-9a-f]{16}\.png$",
            )

    def test_prune_answers_the_removed_count(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            directory = root / "assets" / "shops"
            directory.mkdir(parents=True)
            path = directory / "uploaded-gone.png"
            path.write_bytes(b"x")
            old = time.time() - assets.PRUNE_GRACE_SECONDS - 60
            os.utime(path, (old, old))

            with mock.patch.object(
                assets, "plugin_assets_dir", return_value=root / "assets"
            ):
                result = assets.prune(
                    FakeCtx({"kind": "shop", "keep": []})  # type: ignore[arg-type]
                )
            self.assertEqual(result, {"removed": 1})


class EntryDispatchTest(unittest.TestCase):
    def test_asset_modes_have_handlers(self) -> None:
        from backend.entry.main import handler_for

        self.assertIs(handler_for("asset.upload"), assets.upload)
        self.assertIs(handler_for("asset.prune"), assets.prune)


if __name__ == "__main__":
    unittest.main()
