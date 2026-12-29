"""
WEBZONEBW PC Cleaner — Desktop Scan Engine
==========================================
Read-only scanning of cleanable items. Nothing is deleted here.
All paths are normalized and validated; system/personal directories are
protected; symlinks and reparse points are not followed.
"""

from __future__ import annotations

import hashlib
import os
import stat
import threading
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, Dict, List, Optional

import ctypes
import ctypes.wintypes

# Reuse safe-temp dirs concept from the existing agent, but for a
# standalone app we derive them from environment at runtime (no server).

from .system import _disk_usage  # reuse drive enumeration helper


# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

# Directories considered safe to scan/clean (temp & cache locations under
# the user profile). Never includes System32, WinSxS, personal folders.
SAFE_TEMP_DIRS_ENV_VARS = ["TEMP", "TMP"]
SAFE_TEMP_PATHS = [
    "%LOCALAPPDATA%\\Temp",
    "%LOCALAPPDATA%\\Microsoft\\Windows\\INetCache",
    "%LOCALAPPDATA%\\Microsoft\\Windows\\WebCache",
    "%LOCALAPPDATA%\\Microsoft\\Windows\\Explorer",
    "%USERPROFILE%\\AppData\\Local\\Microsoft\\Windows\\INetCookies",
]

# Application log locations (read-only, deep clean only)
APP_LOG_LOCATIONS = [
    "%LOCALAPPDATA%\\Microsoft\\Windows\\WER\\ReportQueue",
    "%LOCALAPPDATA%\\Microsoft\\Windows\\WER\\ReportArchive",
    "%LOCALAPPDATA%\\CrashDumps",
    "%LOCALAPPDATA%\\Temp",
]

# Blocked prefixes — never touch these
BLOCKED_PREFIXES = [
    r"c:\windows\system32",
    r"c:\windows\syswow64",
    r"c:\windows\winsxs",
    r"c:\windows\boot",
    r"c:\windows\winre",
    r"c:\windows\system",
]

# Personal folders — never clean
PERSONAL_FOLDER_SUBSTRINGS = [
    "\\documents\\",
    "\\desktop\\",
    "\\pictures\\",
    "\\downloads\\",  # handled by dedicated Downloads Cleaner, not general scan
    "\\documents and settings\\",
]


def _expand(path: str) -> str:
    return os.path.normpath(os.path.expandvars(path))


def _safe_temp_dirs() -> List[str]:
    dirs = []
    for v in SAFE_TEMP_DIRS_ENV_VARS:
        val = os.environ.get(v)
        if val:
            dirs.append(_expand(val))
    for p in SAFE_TEMP_PATHS:
        dirs.append(_expand(p))
    # dedupe preserving order
    seen = set()
    out = []
    for d in dirs:
        if d not in seen and os.path.isdir(d):
            seen.add(d)
            out.append(d)
    return out


def is_reparse_or_symlink(path: str) -> bool:
    """True if path is a symlink, junction, or other reparse point."""
    try:
        st = os.lstat(path)
        return bool(st.st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT) if hasattr(st, "st_file_attributes") else False
    except OSError:
        return False


def is_path_blocked(path: str) -> bool:
    """True if path is under a blocked system prefix or personal folder."""
    if not path:
        return True
    norm = os.path.normpath(path).lower()
    real = os.path.realpath(path).lower()
    for blocked in BLOCKED_PREFIXES:
        if norm.startswith(blocked) or real.startswith(blocked):
            return True
    for personal in PERSONAL_FOLDER_SUBSTRINGS:
        if personal in norm or personal in real:
            return True
    return False


def is_path_allowed(path: str) -> bool:
    """True if path is within a safe temp/cache directory and not blocked."""
    if not path:
        return False
    if is_path_blocked(path):
        return False
    norm = os.path.normpath(path).lower()
    try:
        real = os.path.realpath(path).lower()
    except OSError:
        real = norm
    for safe in _safe_temp_dirs():
        safe_norm = _expand(safe).lower()
        if norm.startswith(safe_norm) or real.startswith(safe_norm):
            return True
    return False


def detect_locked_file(path: str) -> bool:
    """Best-effort check: True if file appears locked/in use."""
    try:
        if not os.path.exists(path):
            return False
        os.rename(path, path)  # rename-to-self fails if locked
        return False
    except OSError:
        return True


def get_size_bytes(path: str) -> int:
    total = 0
    try:
        for entry in os.scandir(path):
            try:
                if entry.is_file(follow_symlinks=False):
                    total += entry.stat(follow_symlinks=False).st_size
                elif entry.is_dir(follow_symlinks=False):
                    total += get_size_bytes(entry.path)
            except (OSError, PermissionError):
                continue
    except (OSError, PermissionError):
        pass
    return total


def count_files(path: str) -> int:
    count = 0
    try:
        for entry in os.scandir(path):
            try:
                if entry.is_file(follow_symlinks=False):
                    count += 1
                elif entry.is_dir(follow_symlinks=False):
                    count += count_files(entry.path)
            except (OSError, PermissionError):
                continue
    except (OSError, PermissionError):
        pass
    return count


def file_hash(path: str, chunk_size: int = 65536) -> Optional[str]:
    h = hashlib.sha256()
    try:
        with open(path, "rb") as f:
            while True:
                chunk = f.read(chunk_size)
                if not chunk:
                    break
                h.update(chunk)
        return h.hexdigest()
    except (OSError, PermissionError):
        return None


def windows_drives() -> List[str]:
    drives = []
    try:
        bitmask = ctypes.windll.kernel32.GetLogicalDrives()
        for letter in range(26):
            if bitmask & (1 << letter):
                drives.append(f"{chr(65 + letter)}:\\")
    except (OSError, AttributeError):
        pass
    return drives


# ---------------------------------------------------------------------------
# Scan results
# ---------------------------------------------------------------------------


@dataclass
class ScanItem:
    path: str
    type: str
    files: int = 0
    bytes: int = 0
    deletable: bool = True
    locked: bool = False
    reason: Optional[str] = None


@dataclass
class ScanResult:
    scan_id: str
    scan_type: str
    status: str = "completed"
    files_found: int = 0
    space_recoverable_bytes: int = 0
    categories: Dict[str, List[dict]] = field(default_factory=dict)
    categories_summary: Dict[str, dict] = field(default_factory=dict)
    completed_at: str = ""
    errors: List[str] = field(default_factory=list)


# ---------------------------------------------------------------------------
# Scan engine
# ---------------------------------------------------------------------------


class ScanEngine:
    """Read-only scan engine. All operations are safe and non-destructive."""

    def __init__(self, cancel_event: Optional[threading.Event] = None,
                 progress_cb: Optional[Callable[[str], None]] = None):
        self.cancel_event = cancel_event or threading.Event()
        self.progress_cb = progress_cb or (lambda _msg: None)

    def _progress(self, msg: str) -> None:
        self.progress_cb(msg)

    def _cancelled(self) -> bool:
        return self.cancel_event.is_set()

    # -- temp files --------------------------------------------------------
    def _scan_temp_files(self) -> List[dict]:
        items = []
        total_bytes = 0
        total_files = 0
        for temp_dir in _safe_temp_dirs():
            if self._cancelled():
                break
            if not os.path.isdir(temp_dir):
                continue
            self._progress(f"Scanning {temp_dir}")
            try:
                dir_size = get_size_bytes(temp_dir)
                dir_count = count_files(temp_dir)
            except (OSError, PermissionError):
                dir_size = 0
                dir_count = 0
            if dir_size > 0 or dir_count > 0:
                items.append({
                    "path": temp_dir,
                    "type": "temp-directory",
                    "files": dir_count,
                    "bytes": dir_size,
                    "deletable": True,
                    "locked": False,
                })
                total_bytes += dir_size
                total_files += dir_count
        return items, total_files, total_bytes

    # -- browser caches ----------------------------------------------------
    def _scan_browser_caches(self) -> List[dict]:
        items = []
        local_app_data = os.environ.get("LOCALAPPDATA", "")
        if not local_app_data:
            return items
        candidates = [
            ("Chrome Cache", os.path.join(local_app_data, "Google", "Chrome", "User Data", "Default", "Cache")),
            ("Edge Cache", os.path.join(local_app_data, "Microsoft", "Edge", "User Data", "Default", "Cache")),
            ("Chrome Storage", os.path.join(local_app_data, "Google", "Chrome", "User Data", "Default", "Local Storage")),
            ("Edge Storage", os.path.join(local_app_data, "Microsoft", "Edge", "User Data", "Default", "Local Storage")),
        ]
        for label, path in candidates:
            if self._cancelled():
                break
            if os.path.isdir(path):
                try:
                    size = get_size_bytes(path)
                    count = count_files(path)
                except (OSError, PermissionError):
                    size = 0
                    count = 0
                if size > 0 or count > 0:
                    items.append({
                        "browser": label,
                        "path": path,
                        "files": count,
                        "bytes": size,
                        "deletable": True,
                        "locked": False,
                        "note": "Requires explicit user confirmation before deletion.",
                    })
        return items

    # -- large files -------------------------------------------------------
    def _scan_large_files(self, min_size_mb: float, exclude_system: bool) -> List[dict]:
        """Find files larger than min_size_mb, excluding system/personal dirs."""
        min_bytes = int(min_size_mb * 1024 * 1024)
        items = []
        for drive in windows_drives():
            if self._cancelled():
                break
            if exclude_system:
                # Skip drive root-level system dirs; we only scan user profile + temp
                scan_roots = [os.environ.get("USERPROFILE", ""), _expand("%TEMP%"), _expand("%LOCALAPPDATA%")]
            else:
                scan_roots = [drive]
            for root in scan_roots:
                if not root or not os.path.isdir(root):
                    continue
                self._progress(f"Scanning large files under {root}")
                try:
                    for dirpath, dirnames, filenames in os.walk(root, onerror=lambda e: None):
                        if self._cancelled():
                            break
                        # prune blocked dirs
                        dirnames[:] = [
                            dn for dn in dirnames
                            if not is_path_blocked(os.path.join(dirpath, dn))
                        ]
                        for fname in filenames:
                            if self._cancelled():
                                break
                            fpath = os.path.join(dirpath, fname)
                            try:
                                if is_reparse_or_symlink(fpath):
                                    continue
                                if is_path_blocked(fpath):
                                    continue
                                st = os.stat(fpath, follow_symlinks=False)
                                if not stat.S_ISREG(st.st_mode):
                                    continue
                                if st.st_size < min_bytes:
                                    continue
                                items.append({
                                    "path": fpath,
                                    "name": fname,
                                    "size": st.st_size,
                                    "type": "large-file",
                                    "deletable": False,  # user must explicitly select
                                    "locked": detect_locked_file(fpath),
                                })
                            except (OSError, PermissionError):
                                continue
                except (OSError, PermissionError):
                    continue
        return items

    # -- broken shortcuts --------------------------------------------------
    def _scan_broken_shortcuts(self) -> List[dict]:
        from .shortcuts import find_shortcuts, default_shortcut_locations, parse_lnk
        items = []
        for lnk in find_shortcuts(default_shortcut_locations()):
            if self._cancelled():
                break
            if lnk.broken:
                items.append({
                    "path": lnk.path,
                    "name": lnk.name,
                    "target": lnk.target,
                    "type": "broken-shortcut",
                    "deletable": True,
                    "locked": False,
                    "arguments": lnk.arguments,
                    "working_dir": lnk.working_dir,
                })
        return items

    # -- startup entries ---------------------------------------------------
    def _scan_startup(self) -> List[dict]:
        import winreg
        items = []
        run_keys = [
            (winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\Microsoft\Windows\CurrentVersion\Run"),
            (winreg.HKEY_CURRENT_USER, r"SOFTWARE\Microsoft\Windows\CurrentVersion\Run"),
            (winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\Microsoft\Windows\CurrentVersion\RunOnce"),
            (winreg.HKEY_CURRENT_USER, r"SOFTWARE\Microsoft\Windows\CurrentVersion\RunOnce"),
        ]
        essential_prefixes = (
            "windows", "system", "defender", "security", "antivirus", "igfx", "nv", "amd", "synaptics", "elantech",
        )
        for hkey, subkey in run_keys:
            if self._cancelled():
                break
            try:
                with winreg.OpenKey(hkey, subkey) as key:
                    for i in range(0, winreg.QueryInfoKey(key)[0]):
                        if self._cancelled():
                            break
                        try:
                            name, value, _ = winreg.EnumValue(key, i)
                            items.append({
                                "name": name,
                                "command": value,
                                "hive": hkey,
                                "subkey": subkey,
                                "type": "startup-entry",
                                "deletable": not name.lower().startswith(essential_prefixes),
                                "essential": name.lower().startswith(essential_prefixes),
                            })
                        except (OSError, PermissionError):
                            continue
            except (OSError, PermissionError, ImportError):
                continue
        # Startup folders
        for folder in [
            os.path.expandvars(r"%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"),
            os.path.expandvars(r"%PROGRAMDATA%\Microsoft\Windows\Start Menu\Programs\Startup"),
        ]:
            if self._cancelled():
                break
            try:
                if os.path.isdir(folder):
                    for entry in os.listdir(folder):
                        items.append({
                            "name": entry,
                            "command": os.path.join(folder, entry),
                            "type": "startup-entry",
                            "deletable": True,
                            "essential": False,
                        })
            except (OSError, PermissionError):
                continue
        return items

    # -- installed apps ----------------------------------------------------
    def _scan_installed_apps(self) -> List[dict]:
        try:
            import winreg
        except ImportError:
            return []
        apps = []
        roots = [
            (winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall"),
            (winreg.HKEY_CURRENT_USER, r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall"),
            (winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall"),
        ]
        for hkey, subkey in roots:
            if self._cancelled():
                break
            try:
                with winreg.OpenKey(hkey, subkey) as key:
                    for i in range(0, winreg.QueryInfoKey(key)[0]):
                        if self._cancelled():
                            break
                        try:
                            subname = winreg.EnumKey(key, i)
                            with winreg.OpenKey(key, subname) as subkey2:
                                def _get(val):
                                    try:
                                        return winreg.QueryValueEx(subkey2, val)[0]
                                    except (OSError, FileNotFoundError):
                                        return ""
                                name = _get("DisplayName")
                                if not name:
                                    continue
                                apps.append({
                                    "name": name,
                                    "version": _get("DisplayVersion"),
                                    "publisher": _get("Publisher"),
                                    "install_date": _get("InstallDate"),
                                    "type": "installed-app",
                                })
                        except (OSError, PermissionError, FileNotFoundError):
                            continue
            except (OSError, PermissionError):
                continue
        return apps

    # -- public entry points ----------------------------------------------
    def scan_broken_shortcuts(self) -> List[dict]:
        """Public: scan for broken shortcuts."""
        return self._scan_broken_shortcuts()

    def scan_startup_entries(self) -> List[dict]:
        """Public: scan for startup entries."""
        return self._scan_startup()

    def scan_installed_apps(self) -> List[dict]:
        """Public: scan for installed applications."""
        return self._scan_installed_apps()

    def scan_quick(self) -> ScanResult:
        """Quick scan: temp files + disk + RAM + CPU + recycle bin."""
        import uuid
        from datetime import datetime, timezone
        scan_id = f"SCAN-{uuid.uuid4().hex[:12]}"
        result = ScanResult(scan_id=scan_id, scan_type="quick")

        temp_items, total_files, total_bytes = self._scan_temp_files()
        result.categories["tempFiles"] = temp_items
        result.categories_summary["tempFiles"] = {
            "count": len(temp_items),
            "files": total_files,
            "bytes": total_bytes,
        }

        # Disk info
        for drive in windows_drives():
            total, used, free = _disk_usage(drive)
            result.categories.setdefault("disks", []).append({
                "drive": drive,
                "totalBytes": total,
                "usedBytes": used,
                "freeBytes": free,
                "percentUsed": round((used / total * 100), 2) if total > 0 else 0,
            })

        # RAM / CPU (lightweight via ctypes/powershell)
        from .system import get_cpu_info, get_ram_info
        cpu = get_cpu_info()
        ram = get_ram_info()
        result.categories["cpu"] = [{"usagePercent": cpu.usage_percent}]
        result.categories["ram"] = [{
            "totalBytes": ram.total_bytes,
            "usedBytes": ram.used_bytes,
            "freeBytes": ram.free_bytes,
            "percentUsed": ram.percent_used,
        }]

        result.files_found = total_files
        result.space_recoverable_bytes = total_bytes
        result.completed_at = datetime.now(timezone.utc).isoformat()
        return result

    def scan_full(self, min_size_mb: float = 100.0) -> ScanResult:
        """Full scan: temp + browser caches + large files + shortcuts + startup + apps."""
        import uuid
        from datetime import datetime, timezone
        scan_id = f"SCAN-{uuid.uuid4().hex[:12]}"
        result = ScanResult(scan_id=scan_id, scan_type="full")

        temp_items, total_files, total_bytes = self._scan_temp_files()
        result.categories["tempFiles"] = temp_items
        result.categories_summary["tempFiles"] = {
            "count": len(temp_items),
            "files": total_files,
            "bytes": total_bytes,
        }

        # Browser caches
        browser_items = self._scan_browser_caches()
        result.categories["browserCaches"] = browser_items
        for b in browser_items:
            total_files += b["files"]
            total_bytes += b["bytes"]
        result.categories_summary["browserCaches"] = {
            "count": len(browser_items),
            "files": sum(b["files"] for b in browser_items),
            "bytes": sum(b["bytes"] for b in browser_items),
        }

        # Broken shortcuts
        shortcut_items = self._scan_broken_shortcuts()
        result.categories["brokenShortcuts"] = shortcut_items
        result.categories_summary["brokenShortcuts"] = {
            "count": len(shortcut_items),
        }

        # Startup
        startup_items = self._scan_startup()
        result.categories["startupEntries"] = startup_items
        result.categories_summary["startupEntries"] = {
            "count": len(startup_items),
        }

        # Installed apps (count only)
        apps = self._scan_installed_apps()
        result.categories["installedApps"] = apps[:200]
        result.categories_summary["installedApps"] = {
            "count": len(apps),
        }

        result.files_found = total_files
        result.space_recoverable_bytes = total_bytes
        result.completed_at = datetime.now(timezone.utc).isoformat()
        return result

    def find_large_files(self, min_size_mb: float = 100.0, exclude_system: bool = True) -> List[dict]:
        """Public: find large files (never auto-deleted)."""
        return self._scan_large_files(min_size_mb, exclude_system)

    def scan_downloads(self) -> List[dict]:
        """Scan the Downloads folder for the Downloads Cleaner."""
        downloads = os.path.expandvars(r"%USERPROFILE%\Downloads")
        items = []
        if not os.path.isdir(downloads):
            return items
        try:
            for entry in os.scandir(downloads):
                if self._cancelled():
                    break
                try:
                    if entry.is_symlink() or is_reparse_or_symlink(entry.path):
                        continue
                    if entry.is_file(follow_symlinks=False):
                        st = entry.stat(follow_symlinks=False)
                        items.append({
                            "path": entry.path,
                            "name": entry.name,
                            "size": st.st_size,
                            "modified": st.st_mtime,
                            "type": "downloads-file",
                            "deletable": True,
                            "locked": detect_locked_file(entry.path),
                        })
                    elif entry.is_dir(follow_symlinks=False):
                        # include folder total
                        size = get_size_bytes(entry.path)
                        count = count_files(entry.path)
                        items.append({
                            "path": entry.path,
                            "name": entry.name,
                            "size": size,
                            "modified": entry.stat(follow_symlinks=False).st_mtime,
                            "type": "downloads-folder",
                            "files": count,
                            "deletable": True,
                            "locked": False,
                        })
                except (OSError, PermissionError):
                    continue
        except (OSError, PermissionError):
            pass
        items.sort(key=lambda x: x["size"], reverse=True)
        return items
