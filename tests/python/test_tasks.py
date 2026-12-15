"""The task's argument handling, which is the part the dialog depends on."""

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


class EntryDispatchTest(unittest.TestCase):
    def test_the_task_mode_has_a_handler(self) -> None:
        from backend.entry.main import handler_for

        self.assertIs(handler_for("task"), tasks.run)
        self.assertIsNone(handler_for("unknown"))


if __name__ == "__main__":
    unittest.main()
