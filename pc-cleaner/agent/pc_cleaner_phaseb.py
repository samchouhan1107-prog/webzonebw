#!/usr/bin/env python3
"""
WEBZONEBW PC Cleaner — Phase B Feature Module
=======================================================================
Implements the remaining cleanup features on top of the proven Phase 2
engine, strictly local and offline:

  1. Large Files Finder   (read-only, configurable min size)
  2. Downloads Cleaner    (safe deletion, review-before-clean)
  3. Deep Clean           (explicit allowlist only, safe deletion, skip
                           active/locked/protected files)
  4. Startup Manager      (enable/disable HKCU Run values + Startup
                           folder shortcuts, with automatic backup and
                           restore; HKLM is NEVER modified)
  5. Registry Fixer       (verified issues only: startup Run values
                           pointing at missing files; backup before any
                           change; restore; explicit confirmation)

Safety invariants (mirrors the Phase 2 engine):
  - Deletions go to safe temporary storage by default. Permanent deletion is
    NOT offered at all in this module.
  - Every mutating endpoint requires confirm=true AND an explicit
    target list built from a scan — blind cleanup is impossible.
  - Paths are normalized, realpath-resolved, checked against blocked
    prefixes, and reparse points/symlinks are never followed.
  - Every registry/startup modification is recorded in SQLite first.
  - No shell commands are executed; no network access.

Requires: Python 3.8+. No third-party dependencies.
"""

import os
import shutil
import sqlite3
import time
import uuid

from pc_cleaner_agent_core import (
    move_to_recycle_bin,
    is_path_blocked,
    detect_locked_file,
    get_size_bytes,
    count_files,
    CLEANUP_ENABLED,
)

VERSION_B = "1.0.0"

# ---------------------------------------------------------------------------
# Local database (same SQLite file as local_server.py — WAL mode allows
# multiple connections safely).
# ---------------------------------------------------------------------------
_LOCALAPPDATA = os.environ.get("LOCALAPPDATA")
if _LOCALAPPDATA:
    DB_PATH = os.path.join(_LOCALAPPDATA, "WebZoneBW", "agent", "local.db")
else:
    DB_PATH = os.path.join(os.path.expanduser("~"), "WebZoneBW", "agent", "local.db")


def _db():
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA busy_timeout=3000")
    return conn


def init_phaseb_db():
    """Create Phase B tables if they do not exist."""
    with _db() as conn:
        conn.execute(
            """CREATE TABLE IF NOT EXISTS phaseb_registry_backups (
                   id INTEGER PRIMARY KEY AUTOINCREMENT,
                   backup_id TEXT UNIQUE NOT NULL,
                   created_at TEXT NOT NULL,
                   kind TEXT NOT NULL,
                   hive TEXT,
                   subkey TEXT,
                   value_name TEXT,
                   value_type TEXT,
                   value_data TEXT,
                   file_path TEXT,
                   restored INTEGER NOT NULL DEFAULT 0
               )"""
        )


# ---------------------------------------------------------------------------
# Shared path-safety helpers
# ---------------------------------------------------------------------------
def _realpath(path):
    """Resolve a path without following symlinks/junctions on the last part."""
    try:
        return os.path.normpath(os.path.abspath(path))
    except (OSError, ValueError):
        return None


def _is_reparse_point(path):
    """True if the path itself is a symlink/junction (never follow these)."""
    try:
        return os.path.islink(path) or (
            hasattr(os, "stat") and bool(os.lstat(path).st_file_attributes & 0x400)
        )
    except (OSError, ValueError, AttributeError):
        return False


def _is_under(path, root):
    try:
        return os.path.commonpath([path, root]) == root
    except (ValueError, OSError):
        return False


def _blocked(path):
    """Blocked prefixes — Windows, Program Files, personal folders, etc."""
    if is_path_blocked(path):
        return True
    lowered = path.lower()
    blocked_roots = []
    system_root = os.environ.get("SystemRoot", r"C:\Windows")
    blocked_roots.append(os.environ.get("windir", system_root))
    blocked_roots.append(os.path.join(os.environ.get("SystemDrive", "C:"), "Program Files"))
    blocked_roots.append(os.path.join(os.environ.get("SystemDrive", "C:"), "Program Files (x86)"))
    blocked_roots.append(os.environ.get("ProgramData", ""))
    user = os.environ.get("USERPROFILE", "")
    for personal in ("Documents", "Desktop", "Pictures", "Music", "Videos"):
        blocked_roots.append(os.path.join(user, personal))
    for root in blocked_roots:
        if root and _is_under(lowered, root.lower()):
            return True
    return False


def _validate_target(path):
    """Validate a deletion target from the client. Raises ValueError."""
    if not path or not isinstance(path, str):
        raise ValueError("Invalid target path")
    real = _realpath(path)
    if real is None:
        raise ValueError("Path could not be resolved")
    if _blocked(real):
        raise ValueError("Path is in a protected location: %s" % real)
    if _is_reparse_point(real):
        raise ValueError("Refusing to touch a symlink/reparse point")
    if not os.path.exists(real):
        raise ValueError("Target no longer exists: %s" % real)
    return real


# ---------------------------------------------------------------------------
# 1. Large Files Finder
# ---------------------------------------------------------------------------
def find_large_files(min_mb=100, max_results=200):
    """Read-only scan of user-accessible locations for files >= min_mb.

    Scans the user profile (excluding AppData and personal folders is NOT
    applied here — personal folders are scanned but NEVER deletable from
    this tool; they are simply reported) plus non-system fixed drive
    roots. Windows and Program Files directories are always excluded.
    """
    min_bytes = max(1, int(min_mb)) * 1024 * 1024
    user = os.environ.get("USERPROFILE", "")
    system_drive = os.environ.get("SystemDrive", "C:") + "\\"

    scan_roots = []
    for sub in ("Downloads", "Documents", "Desktop", "Pictures", "Videos", "Music"):
        p = os.path.join(user, sub)
        if os.path.isdir(p):
            scan_roots.append(p)
    # Non-system fixed drives (D:, E:, ...) — root level, Windows dirs skipped below.
    import string
    for letter in string.ascii_uppercase[3:]:  # skip C (and A/B)
        root = letter + ":\\"
        if os.path.isdir(root) and not _is_reparse_point(root):
            scan_roots.append(root)

    results = []
    scanned = 0
    for root_dir in scan_roots:
        root_real = _realpath(root_dir)
        if root_real is None:
            continue
        try:
            for dirpath, dirnames, filenames in os.walk(
                root_real, topdown=True, followlinks=False
            ):
                # Prune protected / system directories in place.
                pruned = []
                for d in dirnames:
                    full = _realpath(os.path.join(dirpath, d))
                    if full is None or _is_reparse_point(full):
                        continue  # never descend into symlinks/junctions
                    if _blocked(full) or _is_under(full, user + "\\AppData"):
                        continue
                    pruned.append(d)
                dirnames[:] = pruned
                for fname in filenames:
                    scanned += 1
                    full = os.path.join(dirpath, fname)
                    try:
                        st = os.lstat(full)  # lstat: no symlink follow
                    except (OSError, ValueError):
                        continue
                    if st.st_size >= min_bytes:
                        results.append({
                            "path": full,
                            "bytes": st.st_size,
                            "modified": time.strftime(
                                "%Y-%m-%d %H:%M:%S", time.localtime(st.st_mtime)
                            ),
                        })
                        if len(results) >= max_results:
                            break
                if len(results) >= max_results:
                    break
        except (OSError, PermissionError):
            continue
        if len(results) >= max_results:
            break

    results.sort(key=lambda r: r["bytes"], reverse=True)
    return {
        "success": True,
        "minMb": min_mb,
        "filesScanned": scanned,
        "truncated": len(results) >= max_results,
        "files": results,
        "totalBytes": sum(r["bytes"] for r in results),
    }


# ---------------------------------------------------------------------------
# 2. Downloads Cleaner
# ---------------------------------------------------------------------------
def scan_downloads():
    """List files in the user's Downloads folder with size and date."""
    downloads = os.path.join(os.environ.get("USERPROFILE", ""), "Downloads")
    if not os.path.isdir(downloads):
        return {"success": True, "path": downloads, "files": [], "totalBytes": 0}
    files = []
    try:
        for entry in os.listdir(downloads):
            full = os.path.join(downloads, entry)
            try:
                if os.path.isdir(full):
                    size = get_size_bytes(full)
                    mtime = os.path.getmtime(full)
                else:
                    size = os.path.getsize(full)
                    mtime = os.path.getmtime(full)
            except (OSError, ValueError, PermissionError):
                continue
            files.append({
                "path": full,
                "name": entry,
                "bytes": size,
                "modified": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(mtime)),
            })
    except (OSError, PermissionError) as exc:
        return {"success": False, "error": str(exc), "files": [], "totalBytes": 0}
    files.sort(key=lambda f: f["bytes"], reverse=True)
    return {
        "success": True,
        "path": downloads,
        "files": files,
        "totalBytes": sum(f["bytes"] for f in files),
    }


def clean_downloads(paths, confirm=False):
    """Move selected Downloads files to safe temporary storage (never permanent)."""
    if not CLEANUP_ENABLED:
        return {
            "success": False,
            "status": "maintenance",
            "error": "Cleanup execution is temporarily disabled in maintenance mode.",
            "filesDeleted": 0,
            "spaceFreedBytes": 0,
            "errors": [],
            "skipped": [],
        }
    if not confirm:
        raise ValueError("Confirmation required (confirm=true)")
    if not isinstance(paths, list) or not paths:
        raise ValueError("No files selected")
    downloads = _realpath(os.path.join(os.environ.get("USERPROFILE", ""), "Downloads"))
    deleted, freed, errors = 0, 0, []
    for path in paths[:500]:
        try:
            real = _validate_target(path)
        except ValueError as exc:
            errors.append({"path": path, "error": str(exc)})
            continue
        # Downloads Cleaner may ONLY remove files inside the Downloads folder.
        if not (downloads and _is_under(real, downloads)):
            errors.append({"path": path, "error": "Only Downloads-folder files can be removed here"})
            continue
        try:
            if detect_locked_file(real):
                errors.append({"path": real, "error": "File is in use — skipped"})
                continue
            if move_to_recycle_bin(real):
                deleted += 1
                freed += _safe_size(real)
            else:
                errors.append({"path": real, "error": "Recycle Bin move failed"})
        except Exception as exc:
            errors.append({"path": real, "error": str(exc)})
    return {
        "success": True,
        "filesDeleted": deleted,
        "spaceFreedBytes": freed,
        "errors": errors,
        "method": "temp-files",
    }


def _safe_size(path):
    """Best-effort size of a (possibly just-deleted) path."""
    try:
        return os.path.getsize(path)
    except OSError:
        return 0


# ---------------------------------------------------------------------------
# 3. Deep Clean
# ---------------------------------------------------------------------------
# Explicit allowlist ONLY. Every entry is a well-known, safe-to-clear
# Windows location. Nothing outside this list can ever be touched.
DEEP_CLEAN_CATEGORIES = [
    {
        "id": "error-reports",
        "name": "Windows Error Reports (WER)",
        "paths": [
            os.path.expandvars(r"%LOCALAPPDATA%\Microsoft\Windows\WER\ReportArchive"),
            os.path.expandvars(r"%LOCALAPPDATA%\Microsoft\Windows\WER\ReportQueue"),
        ],
    },
    {
        "id": "memory-dumps",

        "name": "Memory Dumps & Minidumps",
        "paths": [
            os.path.expandvars(r"%SystemRoot%\Minidump"),
            os.path.expandvars(r"%SystemRoot%\LiveKernelReports"),
        ],
    },
    {
        "id": "thumbnail-cache",
        "name": "Explorer Thumbnail Cache",
        "paths": [
            os.path.expandvars(r"%LOCALAPPDATA%\Microsoft\Windows\Explorer"),
        ],
        "patterns": (".db",),  # thumbcache_*.db only
    },
]

_DEEP_CLEAN_ALLOWED_ROOTS = set()
for _cat in DEEP_CLEAN_CATEGORIES:
    for _p in _cat["paths"]:
        _DEEP_CLEAN_ALLOWED_ROOTS.add(os.path.normcase(_p))


def deep_clean_scan():
    """Read-only report of what Deep Clean would remove, per category."""
    categories = []
    for cat in DEEP_CLEAN_CATEGORIES:
        items = []
        total, count = 0, 0
        for base in cat["paths"]:
            if not os.path.isdir(base) or _is_reparse_point(base):
                continue
            patterns = cat.get("patterns")
            for dirpath, _dirnames, filenames in os.walk(base, topdown=True, followlinks=False):
                for fname in filenames:
                    if patterns and not fname.lower().endswith(patterns):
                        continue
                    if not fname.lower().startswith(("thumbcache_",)) and patterns:
                        continue
                    full = os.path.join(dirpath, fname)
                    try:
                        st = os.lstat(full)
                    except (OSError, ValueError):
                        continue
                    locked = detect_locked_file(full)
                    if not locked:
                        total += st.st_size
                        count += 1
                    items.append({
                        "path": full,
                        "bytes": st.st_size,
                        "locked": locked,
                    })
        categories.append({
            "id": cat["id"],
            "name": cat["name"],
            "files": count,
            "bytes": total,
            "skippedLocked": sum(1 for i in items if i["locked"]),
            "items": items[:100],  # cap the payload; summary counts stay exact
        })
    return {
        "success": True,
        "categories": categories,
        "totalBytes": sum(c["bytes"] for c in categories),
        "totalFiles": sum(c["files"] for c in categories),
    }


def deep_clean_run(category_ids, confirm=False):
    """Move the files listed by deep_clean_scan to safe temporary storage.

    Re-derives the file list server-side at execution time (never trusts
    client paths for Deep Clean) and skips locked files.
    """
    if not CLEANUP_ENABLED:
        return {
            "success": False,
            "status": "maintenance",
            "error": "Cleanup execution is temporarily disabled in maintenance mode.",
            "filesDeleted": 0,
            "spaceFreedBytes": 0,
            "errors": [],
            "skipped": [],
        }
    if not confirm:
        raise ValueError("Confirmation required (confirm=true)")
    if not isinstance(category_ids, list) or not category_ids:
        raise ValueError("No categories selected")
    allowed = {c["id"] for c in DEEP_CLEAN_CATEGORIES}
    for cid in category_ids:
        if cid not in allowed:
            raise ValueError("Unknown category: %s" % cid)
    # Scan fresh, then act on exactly what we find.
    report = deep_clean_scan()
    deleted, freed, errors, skipped = 0, 0, [], 0
    for cat in report["categories"]:
        if cat["id"] not in category_ids:
            continue
        for item in cat["items"]:
            path = item["path"]
            if item["locked"]:
                skipped += 1
                continue
            real = _realpath(path)
            real_norm = os.path.normcase(real) if real else None
            if real is None or (
                real_norm not in _DEEP_CLEAN_ALLOWED_ROOTS
                and not any(_is_under(real_norm, r) for r in _DEEP_CLEAN_ALLOWED_ROOTS)
            ):
                errors.append({"path": path, "error": "Path outside allowlist — refused"})
                continue
            try:
                if move_to_recycle_bin(real):
                    deleted += 1
                    freed += item["bytes"]
                else:
                    errors.append({"path": real, "error": "Recycle Bin move failed"})
            except Exception as exc:
                errors.append({"path": real, "error": str(exc)})
    return {
        "success": True,
        "filesDeleted": deleted,
        "spaceFreedBytes": freed,
        "skippedLocked": skipped,
        "errors": errors,
        "method": "temp-files",
    }


# ---------------------------------------------------------------------------
# 4. Startup Manager (enable/disable with backup + restore)
# ---------------------------------------------------------------------------
_RUN_HIVE_NAMES = {
    "HKCU": 0x80000001,  # HKEY_CURRENT_USER
}
_RUN_SUBKEYS = [
    r"SOFTWARE\Microsoft\Windows\CurrentVersion\Run",
    r"SOFTWARE\Microsoft\Windows\CurrentVersion\RunOnce",
]

# Essential Windows components that are NEVER touched.
_STARTUP_NEVER_DISABLE = {
    "securityhealth", "securityhealthsystray", "onedrive", "windows defender",
    "msseces", "wmplayer",  # keep list small and explicit
}


def _startup_never_disable(name):
    parts = (name or "").lower().split()
    return bool(parts) and parts[0] in _STARTUP_NEVER_DISABLE


def get_startup_apps_detailed():
    """Startup entries with enough context to enable/disable them safely."""
    entries = []
    try:
        import winreg
        for subkey in _RUN_SUBKEYS:
            try:
                with winreg.OpenKey(winreg.HKEY_CURRENT_USER, subkey) as key:
                    for i in range(winreg.QueryInfoKey(key)[0]):
                        try:
                            name, value, vtype = winreg.EnumValue(key, i)
                            entries.append({
                                "name": name,
                                "command": value,
                                "source": "HKCU\\" + subkey,
                                "type": "registry",
                                "enabled": True,
                            })
                        except (OSError, PermissionError):
                            continue
            except (OSError, PermissionError):
                continue
    except ImportError:
        pass

    # Disabled entries recorded as backups but still present in the key
    # are reported by the registry scan above; folder-disabled entries:
    startup_folder = os.path.expandvars(
        r"%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
    )
    disabled_folder = os.path.join(startup_folder, "WebZoneBWDisabled")
    if os.path.isdir(startup_folder):
        try:
            for entry in os.listdir(startup_folder):
                full = os.path.join(startup_folder, entry)
                if os.path.isfile(full):
                    entries.append({
                        "name": entry,
                        "command": full,
                        "source": "StartupFolder",
                        "type": "shortcut",
                        "enabled": True,
                    })
        except (OSError, PermissionError):
            pass
    if os.path.isdir(disabled_folder):
        try:
            for entry in os.listdir(disabled_folder):
                entries.append({
                    "name": entry,
                    "command": os.path.join(disabled_folder, entry),
                    "source": "StartupFolder",
                    "type": "shortcut",
                    "enabled": False,
                })
        except (OSError, PermissionError):
            pass
    return {"success": True, "startupApps": entries}


def _record_backup(kind, hive=None, subkey=None, value_name=None,
                   value_type=None, value_data=None, file_path=None):
    backup_id = "PB-" + uuid.uuid4().hex[:12]
    with _db() as conn:
        conn.execute(
            """INSERT INTO phaseb_registry_backups
               (backup_id, created_at, kind, hive, subkey, value_name,
                value_type, value_data, file_path)
               VALUES (?,?,?,?,?,?,?,?,?)""",
            (backup_id, time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime()), kind,
             hive, subkey, value_name, value_type, value_data, file_path),
        )
    return backup_id


def startup_toggle(name, action, source, confirm=False):
    """Disable or enable a startup entry. HKCU + Startup folder ONLY.

    disable (registry): value is backed up in SQLite, then deleted.
    enable  (registry): the value is rewritten from the backup.
    disable (shortcut): the file is moved to WebZoneBWDisabled\\.
    enable  (shortcut): the file is moved back.
    """
    if not CLEANUP_ENABLED:
        return {
            "success": False,
            "status": "maintenance",
            "error": "Startup modification is temporarily disabled in maintenance mode.",
            "action": action,
        }
    if not confirm:
        raise ValueError("Confirmation required (confirm=true)")
    if action not in ("disable", "enable"):
        raise ValueError("action must be 'disable' or 'enable'")
    if not name or not source:
        raise ValueError("name and source are required")
    if _startup_never_disable(name):
        raise ValueError("Refusing to modify an essential Windows startup entry")

    if source.startswith("HKCU\\"):
        subkey = source[len("HKCU\\"):]
        if subkey not in _RUN_SUBKEYS:
            raise ValueError("Unsupported startup key: %s" % subkey)
        try:
            import winreg
        except ImportError:
            raise ValueError("Registry access requires Windows")
        if action == "disable":
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, subkey, 0, winreg.KEY_READ) as key:
                try:
                    value, vtype = winreg.QueryValueEx(key, name)
                except FileNotFoundError:
                    raise ValueError("Startup entry not found (already disabled?)")
            backup_id = _record_backup(
                "startup-disable", hive="HKCU", subkey=subkey,
                value_name=name, value_type=str(vtype), value_data=value,
            )
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, subkey, 0, winreg.KEY_SET_VALUE) as key:
                winreg.DeleteValue(key, name)
            return {"success": True, "action": action, "backupId": backup_id}
        # enable — find the newest matching backup for this exact entry
        row = _latest_backup("startup-disable", hive="HKCU", subkey=subkey, value_name=name)
        if row is None:
            raise ValueError("No backup found for this entry — cannot re-enable safely")
        if row["restored"]:
            raise ValueError("Backup already used — scan again and disable first")
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, subkey, 0, winreg.KEY_SET_VALUE) as key:
            winreg.SetValueEx(key, name, 0, int(row["value_type"]), row["value_data"])
        _mark_restored(row["backup_id"])
        return {"success": True, "action": action, "backupId": row["backup_id"]}

    if source == "StartupFolder":
        startup_folder = os.path.expandvars(
            r"%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
        )
        disabled_folder = os.path.join(startup_folder, "WebZoneBWDisabled")
        if action == "disable":
            src = _realpath(os.path.join(startup_folder, name))
            if src is None or not _is_under(src, startup_folder) or _is_reparse_point(src):
                raise ValueError("Invalid startup shortcut")
            os.makedirs(disabled_folder, exist_ok=True)
            backup_id = _record_backup("startup-disable", file_path=src)
            shutil.move(src, os.path.join(disabled_folder, name))
            return {"success": True, "action": action, "backupId": backup_id}
        row = _latest_backup("startup-disable", file_path=os.path.join(startup_folder, name))
        src = os.path.join(disabled_folder, name)
        if not os.path.isfile(src):
            raise ValueError("Disabled shortcut not found")
        if row is not None:
            _mark_restored(row["backup_id"])
        shutil.move(src, os.path.join(startup_folder, name))
        return {"success": True, "action": action}

    raise ValueError("Unknown startup source")


def _latest_backup(kind, **match):
    with _db() as conn:
        rows = conn.execute(
            "SELECT * FROM phaseb_registry_backups WHERE kind=? AND restored=0 "
            "ORDER BY id DESC",
            (kind,),
        ).fetchall()
    for row in rows:
        if all((row[k] == v) for k, v in match.items() if v is not None):
            return row
    return None


def _mark_restored(backup_id):
    with _db() as conn:
        conn.execute(
            "UPDATE phaseb_registry_backups SET restored=1 WHERE backup_id=?",
            (backup_id,),
        )


# ---------------------------------------------------------------------------
# 5. Registry Fixer (verified issues only + backup/restore)
# ---------------------------------------------------------------------------
def registry_scan():
    """Detect ONLY verified, explicitly-supported registry issues.

    Currently supported class: HKCU Run/RunOnce values whose target
    executable no longer exists on disk (broken startup entries).
    Protected Windows registry areas are never modified.
    """
    issues = []
    try:
        import winreg
    except ImportError:
        return {"success": True, "issues": [], "note": "Registry scanning requires Windows"}
    for subkey in _RUN_SUBKEYS:
        try:
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, subkey) as key:
                for i in range(winreg.QueryInfoKey(key)[0]):
                    try:
                        name, value, _vtype = winreg.EnumValue(key, i)
                    except (OSError, PermissionError):
                        continue
                    target = _command_target(value)
                    if target and not os.path.isfile(target) and not os.path.isdir(target):
                        issues.append({
                            "issueId": "broken-startup:%s:%s" % (subkey, name),
                            "type": "broken-startup-entry",
                            "severity": "low",
                            "description": "Startup entry '%s' points to a missing file" % name,
                            "detail": {
                                "hive": "HKCU", "subkey": subkey,
                                "valueName": name, "value": value, "target": target,
                            },
                        })
        except (OSError, PermissionError):
            continue
    return {"success": True, "issues": issues}


def _command_target(value):
    """Extract the executable path from a Run command string."""
    if not isinstance(value, str) or not value:
        return None
    v = value.strip()
    if v.startswith('"'):
        end = v.find('"', 1)
        return v[1:end] if end > 0 else None
    if v.lower().startswith(("rundll32 ", "regsvr32 ", "cmd ", "cmd /c", "powershell")):
        return None  # not a plain file path — never guess
    return v.split(" ", 1)[0]


def registry_fix(issues, confirm=False):
    """Fix confirmed registry issues. Backs up every value BEFORE deleting."""
    if not CLEANUP_ENABLED:
        return {
            "success": False,
            "status": "maintenance",
            "error": "Registry modification is temporarily disabled in maintenance mode.",
            "fixed": [],
            "errors": [],
        }
    if not confirm:
        raise ValueError("Confirmation required (confirm=true)")
    if not isinstance(issues, list) or not issues:
        raise ValueError("No issues selected")
    try:
        import winreg
    except ImportError:
        raise ValueError("Registry fixes require Windows")
    results, errors = [], []
    for issue_id in issues[:50]:
        # Re-verify the issue server-side; never trust client-provided values.
        if not isinstance(issue_id, str) or not issue_id.startswith("broken-startup:"):
            errors.append({"issueId": issue_id, "error": "Unsupported issue type"})
            continue
        try:
            _prefix, subkey, name = issue_id.split(":", 2)  # noqa: F841 — prefix verified by startswith
        except ValueError:
            errors.append({"issueId": issue_id, "error": "Malformed issue id"})
            continue
        if subkey not in _RUN_SUBKEYS:
            errors.append({"issueId": issue_id, "error": "Registry area not supported"})
            continue
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, subkey, 0, winreg.KEY_READ) as key:
            try:
                value, vtype = winreg.QueryValueEx(key, name)
            except FileNotFoundError:
                errors.append({"issueId": issue_id, "error": "Entry already gone"})
                continue
        target = _command_target(value)
        if target and (os.path.isfile(target) or os.path.isdir(target)):
            errors.append({"issueId": issue_id, "error": "Target now exists — issue no longer present"})
            continue
        backup_id = _record_backup(
            "registry-fix", hive="HKCU", subkey=subkey,
            value_name=name, value_type=str(vtype), value_data=value,
        )
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, subkey, 0, winreg.KEY_SET_VALUE) as key:
            winreg.DeleteValue(key, name)
        results.append({"issueId": issue_id, "fixed": True, "backupId": backup_id})
    return {"success": True, "fixed": results, "errors": errors}


def registry_backups():
    """List stored registry/startup backups (for the restore UI)."""
    with _db() as conn:
        rows = conn.execute(
            "SELECT backup_id, created_at, kind, hive, subkey, value_name, "
            "value_data, file_path, restored FROM phaseb_registry_backups "
            "ORDER BY id DESC LIMIT 200"
        ).fetchall()
    return {
        "success": True,
        "backups": [
            {
                "backupId": r["backup_id"],
                "createdAt": r["created_at"],
                "kind": r["kind"],
                "hive": r["hive"],
                "subkey": r["subkey"],
                "valueName": r["value_name"],
                "valuePreview": (r["value_data"] or "")[:120],
                "filePath": r["file_path"],
                "restored": bool(r["restored"]),
            }
            for r in rows
        ],
    }


def registry_restore(backup_id, confirm=False):
    """Restore a backed-up registry value (recreate it) or undo a
    startup-shortcut disable by moving the file back."""
    if not CLEANUP_ENABLED:
        return {
            "success": False,
            "status": "maintenance",
            "error": "Registry restore is temporarily disabled in maintenance mode.",
            "restored": None,
        }
    if not confirm:
        raise ValueError("Confirmation required (confirm=true)")
    if not backup_id or not isinstance(backup_id, str):
        raise ValueError("backupId required")
    with _db() as conn:
        row = conn.execute(
            "SELECT * FROM phaseb_registry_backups WHERE backup_id=?", (backup_id,)
        ).fetchone()
    if row is None:
        raise ValueError("Backup not found")
    if row["restored"]:
        raise ValueError("Backup already restored")
    if row["kind"] == "registry-fix" or (row["hive"] and row["subkey"]):
        if row["hive"] != "HKCU" or row["subkey"] not in _RUN_SUBKEYS:
            raise ValueError("Only HKCU Run/RunOnce backups can be restored")
        try:
            import winreg
        except ImportError:
            raise ValueError("Registry restore requires Windows")
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, row["subkey"], 0, winreg.KEY_SET_VALUE) as key:
            winreg.SetValueEx(key, row["value_name"], 0, int(row["value_type"]), row["value_data"])
        _mark_restored(backup_id)
        return {"success": True, "restored": backup_id}
    if row["kind"] == "startup-disable" and row["file_path"]:
        original = _realpath(row["file_path"])
        startup_folder = _realpath(os.path.expandvars(
            r"%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
        ))
        if original is None or not _is_under(original, startup_folder or ""):
            raise ValueError("Refusing to restore outside the Startup folder")
        disabled_dir = os.path.join(startup_folder, "WebZoneBWDisabled")
        src = os.path.join(disabled_dir, os.path.basename(original))
        if os.path.isfile(src):
            shutil.move(src, original)
        elif os.path.isfile(original):
            pass  # already back in place
        else:
            raise ValueError("Disabled shortcut no longer exists")
        _mark_restored(backup_id)
        return {"success": True, "restored": backup_id}
    raise ValueError("Unsupported backup kind")


# ---------------------------------------------------------------------------
# Thin API adapters (called by local_server.py routes). Each enforces the
# parameter contract and never trusts unvalidated client data.
# ---------------------------------------------------------------------------
def api_large_files(body):
    body = body or {}
    try:
        min_mb = int(body.get("minMb", 100))
    except (TypeError, ValueError):
        raise ValueError("minMb must be an integer")
    if not (1 <= min_mb <= 102400):
        raise ValueError("minMb must be between 1 and 102400")
    return find_large_files(min_mb=min_mb)


def api_downloads_clean(body):
    body = body or {}
    return clean_downloads(body.get("targetPaths"), confirm=body.get("confirm") is True)


def api_deep_clean(body):
    body = body or {}
    return deep_clean_run(body.get("categories"), confirm=body.get("confirm") is True)


def api_startup_toggle(body):
    body = body or {}
    return startup_toggle(
        body.get("name"), body.get("action"), body.get("source"),
        confirm=body.get("confirm") is True,
    )


def api_registry_fix(body):
    body = body or {}
    return registry_fix(body.get("issues"), confirm=body.get("confirm") is True)


def api_registry_restore(body):
    body = body or {}
    return registry_restore(body.get("backupId"), confirm=body.get("confirm") is True)


def api_ram_optimize(_body=None):
    return ram_optimize()


# ---------------------------------------------------------------------------
# RAM Cleaner (safe optimization — no dangerous purging)
# ---------------------------------------------------------------------------
def ram_optimize():
    """Report memory status and explain that Windows manages memory itself.

    Per the spec, we deliberately do NOT use aggressive working-set
    trimming / StandbyList purging (those cause more harm than good and
    require elevated drivers). This returns live numbers plus guidance.
    """
    from pc_cleaner_agent_core import get_ram_info
    total, used = get_ram_info()
    percent = round(used / total * 100, 2) if total else 0
    return {
        "success": True,
        "totalBytes": total,
        "usedBytes": used,
        "percentUsed": percent,
        "action": "informational",
        "message": (
            "Windows manages memory automatically — freed RAM is reused as "
            "file cache, and manually purging it usually makes the PC slower. "
            "If RAM use stays high, close unused apps or restart. No unsafe "
            "memory purging was performed."
        ),
    }
