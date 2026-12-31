"""Validate and launch interactive Windows uninstall commands from registry data."""

from __future__ import annotations

import ctypes
import os
import shutil
from ctypes import wintypes
from typing import Callable, List, Optional


_BLOCKED_LAUNCHERS = {
    "cmd.exe", "powershell.exe", "pwsh.exe", "wscript.exe", "cscript.exe",
    "mshta.exe", "regsvr32.exe",
}
_SILENT_SWITCHES = {
    "/s", "-s", "/silent", "-silent", "--silent", "/quiet", "-quiet", "--quiet",
    "/verysilent", "-verysilent", "/qn", "-qn", "/q", "-q", "--unattended",
    "/suppressmsgboxes", "-suppressmsgboxes",
}


def parse_windows_command_line(command: str) -> List[str]:
    """Parse a registry command with Windows' own quoting rules."""
    if os.name != "nt":
        raise OSError("Windows command parsing is available only on Windows.")
    if not isinstance(command, str) or not command.strip():
        raise ValueError("The uninstall command is empty.")

    shell32 = ctypes.WinDLL("shell32", use_last_error=True)
    command_line_to_argv = shell32.CommandLineToArgvW
    command_line_to_argv.argtypes = (wintypes.LPCWSTR, ctypes.POINTER(ctypes.c_int))
    command_line_to_argv.restype = ctypes.POINTER(wintypes.LPWSTR)
    argc = ctypes.c_int()
    argv = command_line_to_argv(command, ctypes.byref(argc))
    if not argv:
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        return [argv[index] for index in range(argc.value)]
    finally:
        ctypes.windll.kernel32.LocalFree(argv)


def prepare_interactive_command(command: str, parser: Optional[Callable[[str], List[str]]] = None) -> List[str]:
    """Resolve a real executable and reject shell, script, and silent commands."""
    parts = (parser or parse_windows_command_line)(command)
    if not parts or not parts[0].strip():
        raise ValueError("The uninstall command has no executable.")

    parts = [os.path.expandvars(part) for part in parts]
    executable = parts[0]
    basename = os.path.basename(executable).lower()
    if basename in _BLOCKED_LAUNCHERS or basename.endswith((".bat", ".cmd", ".ps1", ".vbs", ".js")):
        raise ValueError("This uninstall command uses a script or command interpreter and cannot be launched safely.")
    for argument in parts[1:]:
        normalized = argument.strip().lower().split("=", 1)[0].split(":", 1)[0]
        if normalized in _SILENT_SWITCHES:
            raise ValueError("This uninstall command requests silent operation and was blocked.")

    resolved = executable if os.path.isfile(executable) else shutil.which(executable)
    if not resolved:
        raise ValueError("The uninstaller executable could not be found.")
    parts[0] = os.path.abspath(resolved)
    return parts
