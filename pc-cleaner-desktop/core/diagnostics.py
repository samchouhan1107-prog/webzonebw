"""Allowlisted Windows diagnostics and explicitly approved repair actions."""

from __future__ import annotations

import os
import re
import subprocess
import threading
from dataclasses import dataclass
from typing import Dict, List, Optional


@dataclass(frozen=True)
class DiagnosticAction:
    action_id: str
    name: str
    executable: str
    args: tuple[str, ...]
    description: str
    requires_admin: bool = False
    changes_system: bool = False
    warning: str = ""


def _system_exe(name: str) -> str:
    return os.path.join(os.environ.get("SystemRoot", r"C:\Windows"), "System32", name)


def list_actions() -> List[DiagnosticAction]:
    """Return a closed set of supported Windows commands."""
    return [
        DiagnosticAction("sfc_verify", "Windows file integrity check", _system_exe("sfc.exe"),
                         ("/verifyonly",), "Checks protected Windows files without repairing them.", True),
        DiagnosticAction("dism_check", "Windows image health check", _system_exe("DISM.exe"),
                         ("/Online", "/Cleanup-Image", "/CheckHealth"),
                         "Checks whether Windows has already detected component-store corruption.", True),
        DiagnosticAction("network_config", "Network configuration", _system_exe("ipconfig.exe"),
                         ("/all",), "Displays current network adapter configuration."),
        DiagnosticAction("dns_flush", "Clear local DNS cache", _system_exe("ipconfig.exe"),
                         ("/flushdns",), "Clears cached DNS answers. It does not change adapter settings.",
                         changes_system=True, warning="This clears the local DNS resolver cache."),
        DiagnosticAction("winsock_catalog", "Winsock catalog inspection", _system_exe("netsh.exe"),
                         ("winsock", "show", "catalog"), "Displays installed Winsock providers."),
        DiagnosticAction("winsock_reset", "Reset Winsock catalog", _system_exe("netsh.exe"),
                         ("winsock", "reset"), "Resets the Winsock catalog; a restart may be needed.",
                         True, True, "This changes network configuration and can interrupt connectivity."),
        DiagnosticAction("disk_scan", "Online filesystem scan", _system_exe("chkdsk.exe"),
                         ("C:", "/scan"), "Checks the C: filesystem online without scheduling a repair.", True),
        DiagnosticAction("windows_update_help", "Windows Update troubleshooting help", "", (),
                         "Opens Windows Settings troubleshooting guidance. No repair command is run."),
    ]


def get_action(action_id: str, drive: str = "C:") -> Optional[DiagnosticAction]:
    """Resolve only a known action; validate the optional drive designator."""
    if not isinstance(action_id, str):
        return None
    for action in list_actions():
        if action.action_id != action_id:
            continue
        if action_id == "disk_scan":
            if not isinstance(drive, str) or not re.fullmatch(r"[A-Za-z]:", drive):
                return None
            return DiagnosticAction(
                action.action_id, action.name, action.executable,
                (drive.upper(), "/scan"), action.description,
                action.requires_admin, action.changes_system, action.warning,
            )
        return action
    return None


def command_preview(action: DiagnosticAction) -> str:
    """Render a human-readable preview from the fixed argument list."""
    if not action.executable:
        return "Windows Settings (Troubleshoot)"
    return subprocess.list2cmdline([action.executable, *action.args])


def run_action(action_id: str, drive: str = "C:",
               cancel_event: Optional[threading.Event] = None) -> Dict[str, object]:
    """Execute one fixed command without a shell and return real process output."""
    cancel_event = cancel_event or threading.Event()
    action = get_action(action_id, drive)
    if action is None:
        return {"status": "rejected", "error": "Unsupported diagnostic action or invalid drive."}
    if not action.executable:
        return {"status": "unsupported", "error": "This action is guidance only; no command was run."}
    if cancel_event.is_set():
        return {"status": "cancelled", "command": command_preview(action), "stdout": "", "stderr": ""}

    argv = [action.executable, *action.args]
    try:
        process = subprocess.Popen(
            argv, shell=False, stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            text=True, errors="replace",
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except OSError as exc:
        return {"status": "failed", "command": command_preview(action),
                "error": str(exc), "stdout": "", "stderr": ""}

    try:
        while True:
            if cancel_event.is_set():
                process.terminate()
                try:
                    stdout, stderr = process.communicate(timeout=5)
                except subprocess.TimeoutExpired:
                    process.kill()
                    stdout, stderr = process.communicate()
                return {"status": "cancelled", "command": command_preview(action),
                        "returnCode": process.returncode, "stdout": stdout, "stderr": stderr}
            try:
                stdout, stderr = process.communicate(timeout=0.2)
                break
            except subprocess.TimeoutExpired:
                continue
    except OSError as exc:
        if process.poll() is None:
            process.kill()
        stdout, stderr = process.communicate()
        return {"status": "failed", "command": command_preview(action),
                "error": str(exc), "stdout": stdout, "stderr": stderr}

    # Bound stored/displayed output so a noisy system tool cannot consume
    # unbounded memory in the UI or local history.
    limit = 1024 * 1024
    stdout = stdout[:limit]
    stderr = stderr[:limit]
    return {
        "status": "completed" if process.returncode == 0 else "failed",
        "actionId": action.action_id,
        "command": command_preview(action),
        "returnCode": process.returncode,
        "stdout": stdout,
        "stderr": stderr,
        "requiresAdmin": action.requires_admin,
        "changesSystem": action.changes_system,
    }
