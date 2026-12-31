from __future__ import annotations

import ast
import os
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from core import cleaner, scanner, system, db, diagnostics, registry  # noqa: E402
from core import diagnostic_engine, repair_execution  # noqa: E402


class UiImportScopeTests(unittest.TestCase):
    def test_threading_imports_are_module_scoped_for_worker_pages(self):
        ui_dir = ROOT / "ui"
        modules = (
            "junk_cleaner.py", "deep_clean.py", "large_files.py", "downloads.py",
            "installed_apps.py", "smart_scan.py", "shortcuts.py", "startup.py",
        )
        for name in modules:
            with self.subTest(module=name):
                tree = ast.parse((ui_dir / name).read_text(encoding="utf-8"))
                module_imports = [node for node in tree.body if isinstance(node, ast.Import)]
                self.assertTrue(any(alias.name == "threading" for node in module_imports for alias in node.names))
                local_imports = [
                    node for node in ast.walk(tree)
                    if isinstance(node, ast.Import)
                    and any(alias.name == "threading" for alias in node.names)
                    and node not in module_imports
                ]
                self.assertEqual(local_imports, [])

    def test_junk_scan_start_constructs_cancel_event_and_worker(self):
        from ui import junk_cleaner

        view = object.__new__(junk_cleaner.JunkCleanerView)
        view.scan_btn = mock.Mock()
        view.clean_btn = mock.Mock()
        view.frame = mock.Mock()
        view.palette = {}
        dialog = mock.Mock()
        with mock.patch.object(view, "_clear_results"), \
             mock.patch.object(junk_cleaner, "ProgressDialog", return_value=dialog), \
             mock.patch.object(junk_cleaner.threading, "Thread") as thread_factory:
            view._start_scan()

        dialog.set_cancel_handler.assert_called_once()
        thread_factory.assert_called_once()
        thread_factory.return_value.start.assert_called_once()

    def test_smart_scan_keeps_cleanup_disabled_after_scan(self):
        from types import SimpleNamespace
        from ui import smart_scan

        view = object.__new__(smart_scan.SmartScanView)
        view.scan_btn = mock.Mock()
        view.clean_btn = mock.Mock()
        view._render_results = mock.Mock()
        result = SimpleNamespace(
            scan_id="scan-test", scan_type="quick", status="completed",
            files_found=0, space_recoverable_bytes=0, categories={},
        )
        dialog = mock.Mock()
        with mock.patch.object(smart_scan.cleanmod, "CLEANUP_ENABLED", False), \
             mock.patch.object(smart_scan, "record_scan"):
            view._scan_done(result, dialog)
        view.clean_btn.configure.assert_called_once_with(state="disabled")
        view._render_results.assert_called_once_with(result)

    def test_smart_scan_unavailable_bytes_are_not_shown_as_zero(self):
        from ui.smart_scan import SmartScanView

        view = object.__new__(SmartScanView)
        self.assertEqual(view._fmt_bytes(None), "Unavailable")
        self.assertEqual(view._fmt_bytes(0), "0 B")


class PathSafetyTests(unittest.TestCase):
    def test_path_prefix_is_not_path_containment(self):
        self.assertFalse(scanner._is_within(r"C:\Users\A\TempSibling\x", r"C:\Users\A\Temp"))

    def test_only_descendants_of_fixed_user_temp_are_allowed(self):
        with tempfile.TemporaryDirectory() as base:
            local = Path(base) / "Local"
            temp = local / "Temp"
            temp.mkdir(parents=True)
            child = temp / "sample.tmp"
            child.write_bytes(b"test")
            outside = local / "Elsewhere" / "sample.tmp"
            outside.parent.mkdir()
            outside.write_bytes(b"test")
            with mock.patch.dict(os.environ, {"LOCALAPPDATA": str(local)}):
                self.assertFalse(scanner.is_path_allowed(str(temp)))
                self.assertTrue(scanner.is_path_allowed(str(child)))
                self.assertFalse(scanner.is_path_allowed(str(outside)))

    def test_browser_scan_excludes_profile_storage(self):
        with tempfile.TemporaryDirectory() as base:
            local = Path(base)
            cache = local / "Google" / "Chrome" / "User Data" / "Default" / "Cache"
            storage = local / "Google" / "Chrome" / "User Data" / "Default" / "Local Storage"
            cache.mkdir(parents=True)
            storage.mkdir()
            with mock.patch.dict(os.environ, {"LOCALAPPDATA": str(local)}):
                paths = [path for _, path in scanner._browser_cache_dirs()]
                self.assertIn(str(cache), paths)
                self.assertNotIn(str(storage), paths)


class ScanProgressTests(unittest.TestCase):
    def test_duplicate_scan_hashes_synthetic_files_without_deleting(self):
        with tempfile.TemporaryDirectory() as base:
            root = Path(base) / "chosen"
            root.mkdir()
            first = root / "first.bin"
            second = root / "second.bin"
            unique = root / "unique.bin"
            first.write_bytes(b"same-content")
            second.write_bytes(b"same-content")
            unique.write_bytes(b"unique")
            events = []
            result = scanner.ScanEngine(progress_cb=events.append).find_duplicate_files(str(root))
            self.assertEqual(result["status"], "completed")
            self.assertEqual(result["filesScanned"], 3)
            self.assertEqual(len(result["groups"]), 1)
            self.assertEqual(result["groups"][0]["fileCount"], 2)
            self.assertEqual(result["groups"][0]["bytesRecoverable"], len(b"same-content"))
            self.assertTrue(first.exists())
            self.assertTrue(second.exists())
            self.assertEqual(events[-1]["percent"], 100)

    def test_full_scan_progress_uses_completed_phases_and_only_finishes_at_100(self):
        events = []
        engine = scanner.ScanEngine(progress_cb=events.append)
        engine._scan_temp_files = lambda: ([], 0, 0)
        engine._scan_browser_caches = lambda: []
        engine._scan_broken_shortcuts = lambda: []
        engine._scan_startup = lambda: []
        engine._scan_installed_apps = lambda: []

        result = engine.scan_full()
        percentages = [event["percent"] for event in events if event["percent"] is not None]
        self.assertEqual(result.status, "completed")
        self.assertEqual(percentages[-1], 100)
        self.assertEqual(percentages, sorted(percentages))
        self.assertEqual(percentages[-5:], [20, 40, 60, 80, 100])

    def test_scan_can_be_cancelled_without_reporting_success(self):
        events = []
        cancel = threading.Event()
        engine = scanner.ScanEngine(cancel_event=cancel, progress_cb=events.append)
        engine._scan_temp_files = lambda: ([], 0, 0)
        engine._scan_browser_caches = lambda: (cancel.set() or [])
        engine._scan_broken_shortcuts = lambda: self.fail("cancelled scan continued")
        result = engine.scan_full()
        self.assertEqual(result.status, "cancelled")
        self.assertNotEqual(events[-1]["percent"], 100)

    def test_downloads_scan_reports_known_entry_count(self):
        with tempfile.TemporaryDirectory() as base:
            downloads = Path(base) / "Downloads"
            downloads.mkdir()
            (downloads / "one.txt").write_text("1")
            (downloads / "two.txt").write_text("22")
            events = []
            with mock.patch.dict(os.environ, {"USERPROFILE": base}):
                engine = scanner.ScanEngine(progress_cb=events.append)
                items = engine.scan_downloads()
            self.assertEqual(len(items), 2)
            self.assertEqual(events[-1]["percent"], 100)
            self.assertEqual(events[-1]["current"], 2)


class CleanupSafetyTests(unittest.TestCase):
    def test_desktop_cleanup_is_disabled_until_safety_validation(self):
        self.assertFalse(cleaner.CLEANUP_ENABLED)

    def test_cleanup_gate_when_explicitly_disabled_prevents_shell_call(self):
        with mock.patch.object(cleaner, "CLEANUP_ENABLED", False), \
             mock.patch.object(cleaner, "_delete_to_recycle_bin") as shell_delete:
            result = cleaner.delete_to_recycle_bin([r"C:\fixture\item.tmp"])
        shell_delete.assert_not_called()
        self.assertEqual(result["status"], "disabled")

    def test_unapproved_target_is_skipped_without_shell_call(self):
        with tempfile.TemporaryDirectory() as base:
            path = Path(base) / "synthetic.tmp"
            path.write_bytes(b"safe fixture")
            with mock.patch.object(cleaner, "_delete_to_recycle_bin") as shell_delete:
                result = cleaner.delete_to_recycle_bin([str(path)], allowed_path=lambda _p: False)
            shell_delete.assert_not_called()
            self.assertEqual(result["itemsMoved"], 0)
            self.assertEqual(result["itemsSkipped"], 1)
            self.assertEqual(result["diskSpaceReclaimedBytes"], 0)

    def test_cleanup_measurements_distinguish_recycle_bin_from_disk_reclaim(self):
        with tempfile.TemporaryDirectory() as base:
            path = Path(base) / "synthetic.tmp"
            path.write_bytes(b"safe fixture")

            def fake_move(paths):
                for item in paths:
                    os.remove(item)
                return len(paths), 12, []

            with mock.patch.object(cleaner, "CLEANUP_ENABLED", True), \
                 mock.patch.object(cleaner, "_delete_to_recycle_bin", side_effect=fake_move):
                result = cleaner.delete_to_recycle_bin([str(path)], allowed_path=lambda _p: True)
            self.assertEqual(result["status"], "completed")
            self.assertEqual(result["itemsMoved"], 1)
            self.assertEqual(result["spaceMovedToRecycleBinBytes"], 12)
            self.assertEqual(result["diskSpaceReclaimedBytes"], 0)
            self.assertEqual(result["spaceFreedBytes"], 0)

    def test_downloads_cleanup_is_rejected(self):
        result = cleaner.CleanerEngine().cleanup_downloads(
            [{"path": r"C:\Users\test\Downloads\notes.txt", "selected": True}]
        )
        self.assertEqual(result["status"], "rejected")
        self.assertEqual(result["itemsMoved"], 0)

    def test_concurrent_cleanup_is_rejected(self):
        with tempfile.TemporaryDirectory() as base:
            path = Path(base) / "synthetic.tmp"
            path.write_bytes(b"safe fixture")
            with mock.patch.object(cleaner, "CLEANUP_ENABLED", True):
                cleaner._CLEANUP_LOCK.acquire()
                try:
                    result = cleaner.delete_to_recycle_bin([str(path)])
                finally:
                    cleaner._CLEANUP_LOCK.release()
            self.assertEqual(result["status"], "busy")


class SystemAndHistoryTests(unittest.TestCase):
    def test_system_snapshot_has_raw_metrics_without_composite_score(self):
        with mock.patch.object(system, "get_cpu_info", return_value=system.CpuInfo(12, True)), \
             mock.patch.object(system, "get_ram_info", return_value=system.RamInfo(100, 40, 60, 40)), \
             mock.patch.object(system, "get_disk_info", return_value=[]):
            snapshot = system.get_system_snapshot()
        self.assertEqual(snapshot["cpu"]["usage_percent"], 12)
        self.assertNotIn("health", snapshot)

    def test_cleanup_history_keeps_moved_bytes_separate(self):
        with tempfile.TemporaryDirectory() as base:
            original = db.DB_PATH
            db.DB_PATH = Path(base) / "history.db"
            try:
                db.init_db()
                db.record_cleanup(
                    "test-cleanup", "test", "completed", 2, 0, 0,
                    {"test": True}, space_moved_bytes=4096,
                )
                row = db.get_cleanup_history()[0]
                self.assertEqual(row["space_freed_bytes"], 0)
                self.assertEqual(row["space_moved_to_recycle_bin_bytes"], 4096)
            finally:
                db.DB_PATH = original

    def test_diagnostic_allowlist_rejects_injected_action_and_drive(self):
        self.assertIsNone(diagnostics.get_action("arbitrary_command"))
        self.assertIsNone(diagnostics.get_action("disk_scan", "C: & whoami"))
        action = diagnostics.get_action("disk_scan", "d:")
        self.assertEqual(action.args, ("D:", "/scan"))
        self.assertIn("D:", diagnostics.command_preview(action))

    def test_diagnostic_commands_are_fixed_system_paths(self):
        actions = diagnostics.list_actions()
        self.assertTrue(actions)
        for action in actions:
            if action.executable:
                self.assertTrue(action.executable.lower().endswith("\\system32\\" + os.path.basename(action.executable).lower()))
                self.assertFalse(any("&" in arg or "|" in arg for arg in action.args))

    def test_diagnostic_history_records_real_result(self):
        with tempfile.TemporaryDirectory() as base:
            original = db.DB_PATH
            db.DB_PATH = Path(base) / "history.db"
            try:
                db.init_db()
                db.record_diagnostic("network_config", {
                    "status": "completed", "command": "ipconfig /all", "returnCode": 0,
                    "stdout": "fixture output", "requiresAdmin": False,
                })
                row = db.get_diagnostic_history()[0]
                self.assertEqual(row["action_id"], "network_config")
                self.assertEqual(row["result"]["stdout"], "fixture output")
            finally:
                db.DB_PATH = original

    def test_registry_backup_is_persisted_before_value_delete(self):
        issue = registry.RegistryIssue(
            "broken", "broken_startup_entries", "HKEY_CURRENT_USER",
            r"SOFTWARE\Microsoft\Windows\CurrentVersion\Run", "MissingApp",
            "C:\\missing.exe", "missing startup target", "remove value", True,
        )
        backup = registry.BackupRecord("backup-1", issue.hive, issue.key_path,
                                       issue.value_name, issue.current_value, "REG_SZ", "now")
        events = []
        class FakeKey:
            def __enter__(self): return self
            def __exit__(self, *_args): return False
        with mock.patch.object(registry, "_open_key", return_value=FakeKey()), \
             mock.patch.object(db, "add_registry_backup", side_effect=lambda *_a: events.append("backup")), \
             mock.patch.object(registry.winreg, "DeleteValue", side_effect=lambda *_a: events.append("delete")):
            result = registry.apply_fix(issue, backup)
        self.assertTrue(result["success"])
        self.assertEqual(events, ["backup", "delete"])

    def test_registry_subkey_removal_is_disabled_without_subtree_backup(self):
        issue = registry.RegistryIssue(
            "orphan", "unused_uninstall_entries", "HKEY_LOCAL_MACHINE",
            r"SOFTWARE\Vendor\Uninstall\App", "UninstallString", None,
            "orphan", "remove subkey", True,
        )
        backup = registry.BackupRecord("backup-2", issue.hive, issue.key_path,
                                       issue.value_name, None, None, "now")
        with mock.patch.object(db, "add_registry_backup") as save:
            result = registry.apply_fix(issue, backup)
        self.assertFalse(result["success"])
        save.assert_not_called()


class EvidenceDiagnosisTests(unittest.TestCase):
    def evidence(self, name, value, status="VERIFIED", measured_at=None):
        measured_at = measured_at or diagnostic_engine._now()
        return diagnostic_engine.Evidence("evidence-1", name, value, None, measured_at,
                                          "synthetic test fixture", status,
                                          "SyntheticError" if status == "FAILED" else None,
                                          "synthetic failure" if status == "FAILED" else None, [])

    def test_real_value_and_trace_fields_are_preserved(self):
        evidence = self.evidence("CPU utilization", 97)
        result = diagnostic_engine.diagnose("slow_computer", [evidence])[0]
        self.assertEqual(result.actual_value, 97)
        self.assertEqual(result.evidence_source, "synthetic test fixture")
        self.assertEqual(result.measurement_timestamp, evidence.measured_at)
        self.assertEqual(result.result_status, "SUSPECTED")
        self.assertEqual(result.issue_status, "DETECTED")
        self.assertTrue(result.diagnostic_id)
        self.assertGreater(result.confidence, 0)

    def test_missing_measurement_is_not_replaced_with_zero(self):
        result = diagnostic_engine.diagnose(
            "slow_computer", [self.evidence("CPU utilization", None, "INCONCLUSIVE")]
        )[0]
        self.assertIsNone(result.actual_value)
        self.assertEqual(result.result_status, "INCONCLUSIVE")
        self.assertEqual(result.confidence, None)

    def test_old_measurement_is_stale(self):
        from datetime import datetime, timedelta, timezone
        timestamp = (datetime.now(timezone.utc) - timedelta(minutes=10)).isoformat()
        result = diagnostic_engine.diagnose(
            "slow_computer", [self.evidence("CPU utilization", 20, measured_at=timestamp)]
        )[0]
        self.assertEqual(result.result_status, "STALE")
        self.assertEqual(result.issue_status, "INCONCLUSIVE")

    def test_dns_failure_generates_allowlisted_approved_recommendation(self):
        evidence = self.evidence("DNS resolution", None, "FAILED")
        result = diagnostic_engine.diagnose("network_problems", [evidence])[0]
        self.assertEqual(result.result_status, "FAILED")
        self.assertEqual(result.recommendations[0].action_id, "dns_flush")
        self.assertTrue(result.recommendations[0].requires_approval)

    def test_cancelled_collection_does_not_run_following_collector(self):
        cancel = threading.Event()
        cancel.set()
        evidence = diagnostic_engine.collect_evidence(
            "low_storage", collectors={}, cancel_event=cancel
        )
        self.assertTrue(evidence)
        self.assertTrue(all(item.status == "SKIPPED" for item in evidence))

    def test_unapproved_action_never_calls_runner(self):
        finding = diagnostic_engine.diagnose(
            "network_problems", [self.evidence("DNS resolution", None, "FAILED")]
        )[0]
        rec = finding.recommendations[0]
        approval = repair_execution.approve(finding, rec, False)
        runner = mock.Mock()
        record = repair_execution.execute_approved_action(finding, rec, approval, runner=runner)
        runner.assert_not_called()
        self.assertEqual(record["status"], "SKIPPED")

    def test_approved_action_requires_fresh_verification_and_never_auto_resolves(self):
        before = self.evidence("DNS resolution", None, "FAILED")
        finding = diagnostic_engine.diagnose("network_problems", [before])[0]
        rec = finding.recommendations[0]
        approval = repair_execution.approve(finding, rec, True)
        after = self.evidence("DNS resolution", {"addresses": ["203.0.113.5"]})
        runner = mock.Mock(return_value={"status": "completed", "returnCode": 0,
                                       "command": "fixed allowlisted command", "stdout": "", "stderr": ""})
        record = repair_execution.execute_approved_action(finding, rec, approval, runner=runner,
                                                          verifier=lambda: after)
        runner.assert_called_once()
        self.assertEqual(record["verification_status"], "VERIFIED")
        self.assertEqual(record["resolution_candidate"], "RESOLVED")
        self.assertEqual(record["issue_status"], "VERIFICATION REQUIRED")

    def test_failed_operation_is_not_reported_as_repaired(self):
        finding = diagnostic_engine.diagnose(
            "network_problems", [self.evidence("DNS resolution", None, "FAILED")]
        )[0]
        rec = finding.recommendations[0]
        approval = repair_execution.approve(finding, rec, True)
        runner = mock.Mock(return_value={"status": "failed", "returnCode": 1,
                                       "stderr": "synthetic failure"})
        record = repair_execution.execute_approved_action(finding, rec, approval, runner=runner)
        self.assertEqual(record["status"], "FAILED")
        self.assertEqual(record["issue_status"], "FAILED")
        self.assertNotIn("resolution_candidate", record)

    def test_numeric_change_without_issue_specific_rule_is_inconclusive(self):
        before = self.evidence("CPU utilization", 98)
        after = self.evidence("CPU utilization", 17)
        comparison = diagnostic_engine.compare_measurements(before, after)
        self.assertEqual(comparison["delta"], -81)
        self.assertEqual(comparison["outcome"], "INCONCLUSIVE")

    def test_resolution_history_persists_full_evidence_record(self):
        with tempfile.TemporaryDirectory() as base:
            original = db.DB_PATH
            db.DB_PATH = Path(base) / "resolution.db"
            try:
                db.init_db()
                result = diagnostic_engine.diagnose(
                    "slow_computer", [self.evidence("CPU utilization", 25)]
                )[0]
                db.record_resolution(result.to_dict())
                history = db.get_resolution_history()
                self.assertEqual(history[0]["diagnostic_id"], result.diagnostic_id)
                self.assertEqual(history[0]["record"]["evidence"][0]["value"], 25)
            finally:
                db.DB_PATH = original


if __name__ == "__main__":
    unittest.main()
