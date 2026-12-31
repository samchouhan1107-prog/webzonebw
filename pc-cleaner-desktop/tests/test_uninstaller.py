from __future__ import annotations

import os
import sys
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from core import uninstaller  # noqa: E402


class UninstallerSafetyTests(unittest.TestCase):
    def test_resolves_quoted_executable_path_and_keeps_interactive_arguments(self):
        command = r'"C:\Program Files\Vendor\uninstall.exe" /uninstall {product-id}'
        parser = lambda _command: [r"C:\Program Files\Vendor\uninstall.exe", "/uninstall", "{product-id}"]
        with mock.patch.object(uninstaller.os.path, "isfile", return_value=True):
            parts = uninstaller.prepare_interactive_command(command, parser=parser)
        self.assertEqual(parts[0], os.path.abspath(r"C:\Program Files\Vendor\uninstall.exe"))
        self.assertEqual(parts[1:], ["/uninstall", "{product-id}"])

    def test_silent_uninstall_switch_is_rejected(self):
        parser = lambda _command: [r"C:\Vendor\uninstall.exe", "/quiet"]
        with mock.patch.object(uninstaller.os.path, "isfile", return_value=True):
            with self.assertRaisesRegex(ValueError, "silent operation"):
                uninstaller.prepare_interactive_command("fixture", parser=parser)

    def test_command_interpreter_is_rejected(self):
        parser = lambda _command: [r"C:\Windows\System32\cmd.exe", "/c", "uninstall.bat"]
        with self.assertRaisesRegex(ValueError, "command interpreter"):
            uninstaller.prepare_interactive_command("fixture", parser=parser)

    def test_missing_uninstaller_is_rejected(self):
        parser = lambda _command: ["vendor-uninstaller-that-does-not-exist.exe"]
        with mock.patch.object(uninstaller.os.path, "isfile", return_value=False), \
             mock.patch.object(uninstaller.shutil, "which", return_value=None):
            with self.assertRaisesRegex(ValueError, "could not be found"):
                uninstaller.prepare_interactive_command("fixture", parser=parser)


if __name__ == "__main__":
    unittest.main()
