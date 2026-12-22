"""The task's argument handling, which is the part the dialog depends on."""

import contextlib
import io
import unittest

from backend.ops import tasks


class ChosenFieldsTest(unittest.TestCase):
    def test_all(self) -> None:
        self.assertEqual(tasks.chosen_fields("all"), tasks.FIELDS)

    def test_empty_means_all(self) -> None:
        self.assertEqual(tasks.chosen_fields(""), tasks.FIELDS)

    def test_a_list_is_case_insensitive_and_ordered(self) -> None:
        self.assertEqual(
            tasks.chosen_fields(
                "PLUGIN.MANGATOOLS.CHAPTERS,plugin.mangaTools.language"
            ),
            ["plugin.mangaTools.chapters", "plugin.mangaTools.language"],
        )

    def test_unknown_names_are_dropped(self) -> None:
        self.assertEqual(tasks.chosen_fields("bogus"), [])


class ArgTrueTest(unittest.TestCase):
    def test_strings_from_the_dialog(self) -> None:
        self.assertTrue(tasks.arg_true("true"))
        self.assertTrue(tasks.arg_true("1"))
        self.assertFalse(tasks.arg_true("false"))
        self.assertFalse(tasks.arg_true(""))


class FakeStash:
    def __init__(
        self,
        galleries: dict[str, list[str]],
        fail_writes: bool = False,
    ) -> None:
        self.galleries = galleries
        self.fail_writes = fail_writes
        self.mutations: list[tuple[str, dict[str, object]]] = []

    def graphql(self, query: str, variables: dict[str, object]) -> dict[str, object]:
        if "findGalleries" in query:
            fields = variables["fields"]
            field = fields[0]["field"]  # type: ignore[index]
            return {
                "findGalleries": {
                    "galleries": [
                        {"id": gallery_id}
                        for gallery_id in self.galleries.get(field, [])
                    ]
                }
            }
        if self.fail_writes:
            raise RuntimeError("write failed")
        self.mutations.append((query, variables))
        return {"bulkGalleryUpdate": []}


class FakeCtx:
    def __init__(self, args: dict[str, object], stash: FakeStash) -> None:
        self.args = args
        self.stash = stash

    def arg(self, key: str, default: object = "") -> object:
        return self.args.get(key, default)


class RunTest(unittest.TestCase):
    def test_missing_dry_run_defaults_to_no_writes(self) -> None:
        stash = FakeStash({"plugin.mangaTools.manga": ["1"]})
        result = tasks.run(
            FakeCtx({"fields": "plugin.mangaTools.manga"}, stash)  # type: ignore[arg-type]
        )
        self.assertTrue(result.get("dryRun"))
        self.assertEqual(stash.mutations, [])

    def test_no_usable_fields_is_an_error(self) -> None:
        stash = FakeStash({})
        with self.assertRaises(tasks.PluginError) as caught:
            tasks.run(
                FakeCtx({"fields": "bogus"}, stash)  # type: ignore[arg-type]
            )
        self.assertEqual(caught.exception.code, "tasks.noFields")

    def test_messages_use_stash_log_levels_and_progress(self) -> None:
        stash = FakeStash({"plugin.mangaTools.manga": ["1"]})
        output = io.StringIO()
        with contextlib.redirect_stderr(output):
            tasks.run(
                FakeCtx({"fields": "plugin.mangaTools.manga"}, stash)  # type: ignore[arg-type]
            )
        lines = output.getvalue().splitlines()
        self.assertTrue(lines[0].startswith("\x01i\x02"))
        self.assertIn("\x01p\x021.0000", lines)

    def test_failed_batches_raise_with_counts(self) -> None:
        stash = FakeStash(
            {"plugin.mangaTools.manga": ["1", "2"]}, fail_writes=True
        )
        with self.assertRaises(tasks.PluginError) as caught:
            tasks.run(
                FakeCtx(
                    {
                        "fields": "plugin.mangaTools.manga",
                        "dryRun": "false",
                    },
                    stash,  # type: ignore[arg-type]
                )
            )
        self.assertEqual(caught.exception.code, "tasks.clearFailed")
        self.assertEqual(caught.exception.params["cleared"], 0)
        self.assertEqual(caught.exception.params["failed"], 2)


class EntryDispatchTest(unittest.TestCase):
    def test_the_task_mode_has_a_handler(self) -> None:
        from backend.entry.main import handler_for

        self.assertIs(handler_for("task"), tasks.run)
        self.assertIsNone(handler_for("unknown"))


if __name__ == "__main__":
    unittest.main()
