import unittest

from core.recycle_bin import query_recycle_bin


class RecycleBinAnalysisTests(unittest.TestCase):
    def test_reports_aggregate_count_and_size_without_mutating_items(self):
        calls = []

        def fake_query(root_path, info_pointer):
            calls.append(root_path)
            info = info_pointer._obj
            self.assertGreater(info.cbSize, 0)
            info.i64NumItems = 7
            info.i64Size = 123456
            return 0

        result = query_recycle_bin(shell_query=fake_query)

        self.assertEqual(calls, [None])
        self.assertEqual(result["status"], "available")
        self.assertEqual(result["items"], 7)
        self.assertEqual(result["sizeBytes"], 123456)

    def test_reports_shell_error_without_fabricating_zero_totals(self):
        result = query_recycle_bin(shell_query=lambda _root, _info: 0x80070005)

        self.assertEqual(result["status"], "error")
        self.assertIsNone(result["items"])
        self.assertIsNone(result["sizeBytes"])
        self.assertIn("80070005", result["error"])


if __name__ == "__main__":
    unittest.main()
