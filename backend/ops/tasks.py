"""The plugin's server-side tasks, dispatched on the `action` argument.

The clear task is this module's whole work — ported from the JavaScript task
Stash used to run (`mangaToolsTasks.js`): the same two steps, find the galleries
carrying each field and clear the union, and the same dry run. A library-wide
write belongs in Stash's job queue rather than in a page that can be closed
halfway, which is why it is a task at all.
"""

from __future__ import annotations

import sys
from typing import TYPE_CHECKING, Any

from ..core.errors import PluginError

if TYPE_CHECKING:
    from ..adapters.stash import StashApi
    from ..entry.context import Ctx

FIELDS = [
    "plugin.mangaTools.manga",
    "plugin.mangaTools.language",
    "plugin.mangaTools.censorship",
    "plugin.mangaTools.original",
    "plugin.mangaTools.translationGroup",
    "plugin.mangaTools.chapters",
]

CHUNK = 200

FIND_QUERY = """
query($fields: [CustomFieldCriterionInput!]) {
  findGalleries(gallery_filter: { custom_fields: $fields }, filter: { per_page: -1 }) {
    galleries { id }
  }
}
"""

CLEAR_MUTATION = """
mutation($input: BulkGalleryUpdateInput!) {
  bulkGalleryUpdate(input: $input) { id }
}
"""


def log(message: str, level: str = "i") -> None:
    print("\x01{}\x02{}".format(level, message), file=sys.stderr, flush=True)


def progress(fraction: float) -> None:
    log("{:.4f}".format(fraction), "p")


def chosen_fields(raw: Any) -> list[str]:
    wanted = str(raw or "").strip().lower()
    if wanted in ("", "all"):
        return list(FIELDS)
    chosen: list[str] = []
    for part in wanted.split(","):
        name = part.strip().lower()
        for field in FIELDS:
            if field.lower() == name and field not in chosen:
                chosen.append(field)
    return chosen


def arg_true(value: Any) -> bool:
    if value is True:
        return True
    return str(value or "").strip().lower() in ("true", "1", "yes")


def galleries_with(stash: StashApi, field: str) -> list[str]:
    data = stash.graphql(
        FIND_QUERY, {"fields": [{"field": field, "modifier": "NOT_NULL"}]}
    )
    page = data.get("findGalleries") or {}
    return [str(gallery.get("id")) for gallery in page.get("galleries") or []]


def run(ctx: Ctx) -> dict[str, Any]:
    raw_fields = ctx.arg("fields", "all")
    fields = chosen_fields(raw_fields)
    dry_run = arg_true(ctx.arg("dryRun", "true"))

    if not fields:
        raise PluginError("tasks.noFields", requested=str(raw_fields))

    seen: set[str] = set()
    ids: list[str] = []
    parts: list[str] = []
    for field in fields:
        found = galleries_with(ctx.stash, field)
        for gallery_id in found:
            if gallery_id in seen:
                continue
            seen.add(gallery_id)
            ids.append(gallery_id)
        parts.append(
            "{} {}".format(field.replace("plugin.mangaTools.", ""), len(found))
        )

    log(
        "Galleries with any of these fields: {} ({})".format(
            len(ids), ", ".join(parts)
        )
    )

    if dry_run:
        log("Dry run complete; nothing was removed.")
        progress(1)
        return {
            "dryRun": True,
            "galleries": len(ids),
            "message": "dry run: {} gallery(ies) would be cleared".format(len(ids)),
        }

    cleared = 0
    failed = 0
    for start in range(0, len(ids), CHUNK):
        batch = ids[start : start + CHUNK]
        try:
            ctx.stash.graphql(
                CLEAR_MUTATION,
                {"input": {"ids": batch, "custom_fields": {"remove": fields}}},
            )
            cleared += len(batch)
        except Exception as error:  # noqa: BLE001 - one batch failing is reported
            failed += len(batch)
            log(
                "could not clear galleries {}-{}: {}".format(
                    start, start + len(batch) - 1, error
                ),
                "e",
            )
        progress((start + len(batch)) / len(ids))

    if not ids:
        progress(1)
    summary = "{} cleared, {} failed".format(cleared, failed)
    log("Done: " + summary)
    if failed:
        raise PluginError(
            "tasks.clearFailed",
            cleared=cleared,
            failed=failed,
            message=summary,
        )
    return {"cleared": cleared, "failed": failed}
