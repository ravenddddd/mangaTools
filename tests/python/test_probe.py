"""The startup probe's Python version check."""

import sys
import unittest
from unittest import mock

from backend.ops import probe


class FakeCtx:
    pass


class ProbeTest(unittest.TestCase):
    def test_reports_the_running_python_as_supported(self) -> None:
        result = probe.run(FakeCtx())  # type: ignore[arg-type]
        self.assertEqual(
            result["python"],
            ".".join(str(part) for part in sys.version_info[:3]),
        )
        self.assertEqual(result["minimum"], "3.10")
        self.assertTrue(result["supported"])

    def test_reports_an_old_python_as_unsupported(self) -> None:
        old = (3, 8, 18, "final", 0)
        with mock.patch.object(probe.sys, "version_info", old):
            result = probe.run(FakeCtx())  # type: ignore[arg-type]
        self.assertEqual(result["python"], "3.8.18")
        self.assertFalse(result["supported"])


class EntryDispatchTest(unittest.TestCase):
    def test_the_probe_mode_has_a_handler(self) -> None:
        from backend.entry.main import handler_for

        self.assertIs(handler_for("probe"), probe.run)


if __name__ == "__main__":
    unittest.main()
