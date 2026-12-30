"""
WEBZONEBW PC Cleaner — Registry Fixer Core
==========================================
Detects only explicitly supported, verified registry issues. Creates a local
registry backup before EVERY modification. Records key + previous value.
Provides restore functionality. Requires user confirmation. Never modifies
protected Windows registry areas. No indiscriminent cleaning.

Uses the standard-library `winreg` module only. No network. No arbitrary
command execution.
"""

from __future__ import annotations

import os
import winreg
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Callable, Dict, List, Optional

# Registry roots we may touch (user-configurable, never HKLM system-critical
# beyond the explicitly supported uninstall/run keys).
ROOTS = {
    "HKEY_CURRENT_USER": winreg.HKEY_CURRENT_USER,
    "HKEY_LOCAL_MACHINE": winreg.HKEY_LOCAL_MACHINE,
}

# Explicitly supported, verified-safe issue categories.
# Each check is read-only until the user confirms a fix.
SUPPORTED_CHECKS = [
    "unused_uninstall_entries",
    "broken_startup_entries",
    "invalid_file_associations",
]


@dataclass
class RegistryIssue:
    id: str
    category: str
    hive: str
    key_path: str
    value_name: Optional[str]
    current_value: Optional[str]
    issue: str  # human description
    fix_action: str  # what will be done
    safe: bool  # always True for supported checks
    backed_up: bool = False
    backup_id: Optional[str] = None


@dataclass
class BackupRecord:
    backup_id: str
    hive: str
    key_path: str
    value_name: Optional[str]
    previous_value: Optional[str]
    value_type: Optional[str]
    backed_up_at: str


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _open_key(hive_name: str, key_path: str, write: bool = False):
    hive = ROOTS.get(hive_name)
    if hive is None:
        raise ValueError(f"Unsupported hive: {hive_name}")
    access = winreg.KEY_READ | (winreg.KEY_WRITE if write else 0)
    access |= winreg.KEY_WOW64_64KEY
    return winreg.OpenKey(hive, key_path, 0, access)


def _query_value(hive_name, key_path, value_name):
    try:
        with _open_key(hive_name, key_path, write=False) as key:
            val, val_type = winreg.QueryValueEx(key, value_name)
            return val, val_type
    except (FileNotFoundError, OSError):
        return None, None


def _value_type_name(val_type: int) -> str:
    mapping = {
        winreg.REG_SZ: "REG_SZ",
        winreg.REG_EXPAND_SZ: "REG_EXPAND_SZ",
        winreg.REG_DWORD: "REG_DWORD",
        winreg.REG_QWORD: "REG_QWORD",
        winreg.REG_BINARY: "REG_BINARY",
        winreg.REG_MULTI_SZ: "REG_MULTI_SZ",
    }
    return mapping.get(val_type, f"REG_{val_type}")


def _protected(hive_name: str, key_path: str) -> bool:
    """True if this key is a protected Windows area we never touch."""
    full = f"{hive_name}\\{key_path}".lower()
    protected_prefixes = (
        "hkey_local_machine\\system\\",
        "hkey_local_machine\\software\\microsoft\\windows nt\\currentversion\\",
        "hkey_local_machine\\software\\classes\\clsid\\",
        "hkey_current_user\\software\\microsoft\\windows nt\\currentversion\\",
    )
    return full.startswith(protected_prefixes)


# ---------------------------------------------------------------------------
# Read-only detection
# ---------------------------------------------------------------------------

def detect_issues() -> List[RegistryIssue]:
    """Detect only explicitly supported, verified registry issues.

    This is read-only: nothing is modified. Returns issues safe to fix.
    """
    issues: List[RegistryIssue] = []

    # 1. Uninstall entries with missing/invalid UninstallString (orphaned)
    uninstall_roots = [
        ("HKEY_LOCAL_MACHINE", r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall"),
        ("HKEY_CURRENT_USER", r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall"),
        ("HKEY_LOCAL_MACHINE", r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall"),
    ]
    for hive, subkey in uninstall_roots:
        try:
            with _open_key(hive, subkey, write=False) as key:
                count = winreg.QueryInfoKey(key)[0]
                for i in range(count):
                    try:
                        subname = winreg.EnumKey(key, i)
                        with winreg.OpenKey(key, subname, 0, winreg.KEY_READ | winreg.KEY_WOW64_64KEY) as sub:
                            name = ""
                            uninstall_str = ""
                            try:
                                name = winreg.QueryValueEx(sub, "DisplayName")[0]
                            except (OSError, FileNotFoundError):
                                pass
                            try:
                                uninstall_str = winreg.QueryValueEx(sub, "UninstallString")[0]
                            except (OSError, FileNotFoundError):
                                uninstall_str = ""
                            if name and not uninstall_str:
                                issues.append(RegistryIssue(
                                    id=f"uninstall-{hive}-{subkey}-{subname}",
                                    category="unused_uninstall_entries",
                                    hive=hive,
                                    key_path=f"{subkey}\\{subname}",
                                    value_name="UninstallString",
                                    current_value=None,
                                    issue=f"Orphaned uninstall entry '{name}' has no UninstallString.",
                                    fix_action="Remove the orphaned uninstall registry key.",
                                    safe=not _protected(hive, f"{subkey}\\{subname}"),
                                ))
                    except (OSError, PermissionError):
                        continue
        except (OSError, PermissionError):
            continue

    # 2. Startup Run entries pointing to missing files
    run_roots = [
        ("HKEY_CURRENT_USER", r"SOFTWARE\Microsoft\Windows\CurrentVersion\Run"),
        ("HKEY_LOCAL_MACHINE", r"SOFTWARE\Microsoft\Windows\CurrentVersion\Run"),
        ("HKEY_CURRENT_USER", r"SOFTWARE\Microsoft\Windows\CurrentVersion\RunOnce"),
        ("HKEY_LOCAL_MACHINE", r"SOFTWARE\Microsoft\Windows\CurrentVersion\RunOnce"),
    ]
    for hive, subkey in run_roots:
        if _protected(hive, subkey):
            continue
        try:
            with _open_key(hive, subkey, write=False) as key:
                count = winreg.QueryInfoKey(key)[0]
                for i in range(count):
                    try:
                        name, value, _ = winreg.EnumValue(key, i)
                        # value is the command, e.g. "C:\Program Files\app\app.exe" /args
                        exe_path = value.split('"')[1] if value.count('"') >= 2 else value.split()[0] if value else ""
                        exe_path = os.path.expandvars(exe_path)
                        if exe_path and not os.path.exists(exe_path):
                            issues.append(RegistryIssue(
                                id=f"startup-{hive}-{subkey}-{name}",
                                category="broken_startup_entries",
                                hive=hive,
                                key_path=subkey,
                                value_name=name,
                                current_value=value,
                                issue=f"Startup entry '{name}' points to missing file: {exe_path}",
                                fix_action="Remove the broken startup registry value.",
                                safe=not _protected(hive, subkey),
                            ))
                    except (OSError, PermissionError):
                        continue
        except (OSError, PermissionError):
            continue

    # 3. Invalid file associations: ProgID pointing to nonexistent default icon/command
    assoc_roots = [
        ("HKEY_CURRENT_USER", r"SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\FileExts"),
    ]
    for hive, subkey in assoc_roots:
        try:
            with _open_key(hive, subkey, write=False) as key:
                count = winreg.QueryInfoKey(key)[0]
                for i in range(count):
                    try:
                        ext = winreg.EnumKey(key, i)
                        with winreg.OpenKey(key, ext, 0, winreg.KEY_READ | winreg.KEY_WOW64_64KEY) as ext_key:
                            try:
                                subcount = winreg.QueryInfoKey(ext_key)[0]
                                for j in range(subcount):
                                    try:
                                        userchoice = winreg.EnumKey(ext_key, j)
                                        if userchoice == "UserChoice":
                                            # check ProgId
                                            try:
                                                with winreg.OpenKey(ext_key, userchoice, 0,
                                                                    winreg.KEY_READ | winreg.KEY_WOW64_64KEY) as uc:
                                                    progid = winreg.QueryValueEx(uc, "ProgId")[0]
                                            except (OSError, FileNotFoundError):
                                                continue
                                            # Check if ProgId root class exists
                                            cls_root = f"SOFTWARE\\Classes\\{progid}"
                                            # Try HKCU\Software\Classes first, then HKLM\Software\Classes
                                            found = False
                                            for root_hive in (winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE):
                                                try:
                                                    winreg.OpenKey(root_hive, cls_root, 0)
                                                    found = True
                                                    break
                                                except (OSError, FileNotFoundError):
                                                    continue
                                            if not found:
                                                issues.append(RegistryIssue(
                                                    id=f"assoc-{ext}-{userchoice}",
                                                    category="invalid_file_associations",
                                                    hive=hive,
                                                    key_path=f"{subkey}\\{ext}\\{userchoice}",
                                                    value_name="ProgId",
                                                    current_value=progid,
                                                    issue=f"File extension .{ext} associates with missing ProgId '{progid}'.",
                                                    fix_action="Remove the invalid UserChoice association value.",
                                                    safe=True,
                                                ))
                                    except (OSError, PermissionError):
                                        continue
                            except (OSError, PermissionError):
                                continue
                    except (OSError, PermissionError):
                        continue
        except (OSError, PermissionError):
            continue

    return issues


# ---------------------------------------------------------------------------
# Backup + modify + restore
# ---------------------------------------------------------------------------

def backup_value(hive_name: str, key_path: str, value_name: Optional[str]) -> Optional[BackupRecord]:
    """Read the current value/registry state and return a BackupRecord.
    Does NOT modify anything."""
    import uuid
    backup_id = f"RBK-{uuid.uuid4().hex[:12]}"
    val, val_type = _query_value(hive_name, key_path, value_name or "")
    return BackupRecord(
        backup_id=backup_id,
        hive=hive_name,
        key_path=key_path,
        value_name=value_name if value_name else None,
        previous_value=str(val) if val is not None else None,
        value_type=_value_type_name(val_type) if val_type is not None else None,
        backed_up_at=_now_iso(),
    )


def apply_fix(issue: RegistryIssue, backup: BackupRecord) -> dict:
    """Apply the fix for a single issue AFTER backup.

    Only supported actions: delete a registry value or delete an orphaned
    uninstall subkey. Returns success/fail dict."""
    from .db import add_registry_backup
    result = {"success": False, "error": None}

    # The current backup format stores a single value, not a complete registry
    # subtree. Deleting an uninstall key would therefore be impossible to
    # restore safely. Keep that category read-only until subtree backups exist.
    if (not issue.safe or issue.category == "unused_uninstall_entries"
            or issue.category not in ("broken_startup_entries", "invalid_file_associations")
            or issue.hive not in ROOTS or _protected(issue.hive, issue.key_path)
            or backup.hive != issue.hive or backup.key_path != issue.key_path
            or backup.value_name != (issue.value_name or "")):
        return {"success": False, "error": "Unsupported or incomplete backup for this registry change."}

    try:
        # Persist the restore record before touching the registry. If the
        # write fails, no registry change is attempted.
        add_registry_backup(
            backup.backup_id,
            backup.hive,
            backup.key_path,
            backup.value_name,
            backup.previous_value,
            backup.value_type,
        )
        if issue.category == "unused_uninstall_entries":
            # Delete the orphaned uninstall subkey
            hive = ROOTS[issue.hive]
            parent_key_path = issue.key_path.rsplit("\\", 1)[0]
            subname = issue.key_path.rsplit("\\", 1)[-1]
            with _open_key(issue.hive, parent_key_path, write=True) as parent:
                winreg.DeleteKey(parent, subname)
        elif issue.category == "broken_startup_entries":
            # Delete the broken startup value
            with _open_key(issue.hive, issue.key_path, write=True) as key:
                winreg.DeleteValue(key, issue.value_name or "")
        elif issue.category == "invalid_file_associations":
            # Delete the invalid UserChoice ProgId value
            with _open_key(issue.hive, issue.key_path, write=True) as key:
                winreg.DeleteValue(key, issue.value_name or "")
        else:
            result["error"] = f"Unsupported fix category: {issue.category}"
            return result

        result["success"] = True
    except (OSError, PermissionError, FileNotFoundError) as e:
        result["error"] = str(e)
    return result


def restore_backup(backup: BackupRecord) -> dict:
    """Restore a previously-backed-up registry value. Returns success/fail."""
    from .db import mark_registry_restored
    result = {"success": False, "error": None}
    try:
        hive = ROOTS[backup.hive]
        # Recreate the value under its key
        # Ensure parent key exists
        try:
            with _open_key(backup.hive, backup.key_path, write=True) as key:
                if backup.value_type == "REG_SZ" or backup.value_type == "REG_EXPAND_SZ":
                    winreg.SetValueEx(key, backup.value_name or "", 0,
                                      winreg.REG_SZ, backup.previous_value or "")
                elif backup.value_type == "REG_DWORD":
                    winreg.SetValueEx(key, backup.value_name or "", 0,
                                      winreg.REG_DWORD, int(backup.previous_value or 0))
                elif backup.value_type == "REG_QWORD":
                    winreg.SetValueEx(key, backup.value_name or "", 0,
                                      winreg.REG_QWORD, int(backup.previous_value or 0))
                else:
                    winreg.SetValueEx(key, backup.value_name or "", 0,
                                      winreg.REG_SZ, backup.previous_value or "")
        except FileNotFoundError:
            # Parent key missing; create it
            parent_path = backup.key_path.rsplit("\\", 1)[0]
            keyname = backup.key_path.rsplit("\\", 1)[-1]
            with winreg.CreateKeyEx(hive, parent_path, 0,
                                    winreg.KEY_WRITE | winreg.KEY_WOW64_64KEY) as parent:
                with winreg.CreateKeyEx(parent, keyname, 0,
                                        winreg.KEY_WRITE | winreg.KEY_WOW64_64KEY) as key:
                    winreg.SetValueEx(key, backup.value_name or "", 0,
                                      winreg.REG_SZ, backup.previous_value or "")
        mark_registry_restored(backup.backup_id)
        result["success"] = True
    except (OSError, PermissionError, ValueError) as e:
        result["error"] = str(e)
    return result
