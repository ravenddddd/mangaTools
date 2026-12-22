"""Uploading and pruning the plugin's static assets.

Stash serves the plugin directory's `assets` folder at `/plugin/<id>/assets`, so
a shop icon is stored there as a content-addressed PNG and referenced from the
settings by its path. Uploads are validated before writing; pruning removes only
files this module wrote that the saved settings no longer reference and that are
older than a grace period.
"""

from __future__ import annotations

import base64
import binascii
import hashlib
import os
import stat
import struct
import tempfile
import time
from pathlib import Path
from typing import TYPE_CHECKING, Any

from ..core.errors import PluginError

if TYPE_CHECKING:
    from ..entry.context import Ctx

SHOP_DIR = "shops"

ICON_SIZE = 64
MAX_ICON_BYTES = 512 * 1024
MAX_DATA_URI = 1024 * 1024
PRUNE_GRACE_SECONDS = 24 * 60 * 60

UPLOADED_PREFIX = "uploaded-"
UPLOADED_SUFFIX = ".png"
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
DATA_URI_PREFIX = "data:image/png;base64,"

KINDS = {"shop": SHOP_DIR}


def plugin_dir() -> Path:
    """Return the installed plugin directory."""
    return Path(__file__).resolve().parents[2]


def plugin_assets_dir() -> Path:
    """Return the plugin's assets directory."""
    return plugin_dir() / "assets"


def folder_for(kind: Any) -> str:
    """Map an asset kind to its folder under assets.

    Args:
        kind: Asset kind name from the operation arguments.

    Returns:
        The folder name for the kind.

    Raises:
        PluginError: When the kind is unknown.
    """
    name = str(kind or "").strip()
    folder = KINDS.get(name)
    if folder is None:
        raise PluginError("assets.badKind", kind=name)
    return folder


def valid_png(data: bytes) -> bool:
    """Whether `data` is a PNG of the one size the uploader stores."""
    if len(data) < 33 or not data.startswith(PNG_SIGNATURE):
        return False
    if data[12:16] != b"IHDR":
        return False
    width, height = struct.unpack(">II", data[16:24])
    return int(width) == ICON_SIZE and int(height) == ICON_SIZE


def decode_icon(raw: Any) -> bytes:
    """Validate and decode a 64px PNG data URI.

    Args:
        raw: Data URI value from the operation arguments.

    Returns:
        The decoded PNG bytes.

    Raises:
        PluginError: When the value is malformed, oversized or not a 64px PNG.
    """
    text = str(raw or "").strip()
    if not text.startswith(DATA_URI_PREFIX):
        raise PluginError("assets.badImage")
    if len(text) > MAX_DATA_URI:
        raise PluginError("assets.tooLarge")
    try:
        data = base64.b64decode(text[len(DATA_URI_PREFIX) :], validate=True)
    except (binascii.Error, ValueError) as error:
        raise PluginError("assets.badImage") from error
    if len(data) > MAX_ICON_BYTES:
        raise PluginError("assets.tooLarge")
    if not valid_png(data):
        raise PluginError("assets.badImage")
    return data


def store_icon(data_uri: Any, kind: Any, assets_root: Path) -> str:
    """Writes a validated icon into `assets/<kind>/` and answers its path."""
    folder = folder_for(kind)
    data = decode_icon(data_uri)
    digest = hashlib.sha256(data).hexdigest()[:16]
    name = UPLOADED_PREFIX + digest + UPLOADED_SUFFIX
    directory = assets_root / folder
    target = directory / name
    if target.is_file():
        try:
            os.utime(target, None)
        except OSError:
            pass
        return folder + "/" + name

    temp_name = ""
    try:
        directory.mkdir(parents=True, exist_ok=True)
        handle, temp_name = tempfile.mkstemp(
            dir=directory, prefix=".upload-", suffix=".tmp"
        )
        with os.fdopen(handle, "wb") as stream:
            stream.write(data)
        os.replace(temp_name, target)
    except OSError as error:
        if temp_name:
            try:
                os.unlink(temp_name)
            except OSError:
                pass
        raise PluginError("assets.writeFailed") from error
    return folder + "/" + name


def prune_icons(
    assets_root: Path,
    kind: Any,
    keep: Any,
    now: float | None = None,
) -> int:
    """Deletes old unreferenced uploaded icons and answers how many went."""
    folder = folder_for(kind)
    directory = assets_root / folder
    if not directory.is_dir():
        return 0

    prefix = folder + "/"
    keep_names: set[str] = set()
    for item in keep if isinstance(keep, list) else []:
        text = str(item or "").strip()
        if not text.startswith(prefix):
            continue
        name = text[len(prefix) :]
        if name and "/" not in name and "\\" not in name:
            keep_names.add(name)

    cutoff = (time.time() if now is None else now) - PRUNE_GRACE_SECONDS
    removed = 0
    for entry in directory.iterdir():
        name = entry.name
        if not (name.startswith(UPLOADED_PREFIX) and name.endswith(UPLOADED_SUFFIX)):
            continue
        if name in keep_names:
            continue
        try:
            info = entry.stat()
            if not stat.S_ISREG(info.st_mode) or info.st_mtime > cutoff:
                continue
            entry.unlink()
            removed += 1
        except OSError:
            continue
    return removed


def upload(ctx: Ctx) -> dict[str, Any]:
    """Store one uploaded icon and return its asset path.

    Args:
        ctx: Plugin invocation context carrying `kind` and `data`.

    Returns:
        A dictionary with `path` relative to the assets directory.
    """
    path = store_icon(
        ctx.arg("data", ""),
        ctx.arg("kind", ""),
        plugin_assets_dir(),
    )
    return {"path": path}


def prune(ctx: Ctx) -> dict[str, Any]:
    """Delete unreferenced old icons and return the removed count.

    Args:
        ctx: Plugin invocation context carrying `kind` and `keep`.

    Returns:
        A dictionary with the number of files removed.
    """
    removed = prune_icons(
        plugin_assets_dir(),
        ctx.arg("kind", ""),
        ctx.arg("keep", []),
    )
    return {"removed": removed}
