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
SAFE_TEMP_PATHS = [
    "%LOCALAPPDATA%\\Temp",
    "%LOCALAPPDATA%\\Microsoft\\Windows\\INetCache",
    "%LOCALAPPDATA%\\Microsoft\\Windows\\Explorer",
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
    # Use fixed, known per-user cache locations. TEMP/TMP are user-editable
    # environment variables and must not expand the cleanup scope to an
    # arbitrary directory.
    dirs = [_expand(p) for p in SAFE_TEMP_PATHS]
    seen = set()
    out = []
    for d in dirs:
        key = os.path.normcase(os.path.abspath(d))
        if key not in seen and os.path.isdir(d) and not is_reparse_or_symlink(d):
            seen.add(key)
            out.append(d)
    return out


def _browser_cache_dirs() -> List[tuple[str, str]]:
    """Return known browser cache folders, excluding storage/cookie data."""
    local = os.environ.get("LOCALAPPDATA", "")
    if not local:
        return []
    profiles = []
    for browser, user_data in (
        ("Chrome", os.path.join(local, "Google", "Chrome", "User Data")),
        ("Edge", os.path.join(local, "Microsoft", "Edge", "User Data")),
        ("Brave", os.path.join(local, "BraveSoftware", "Brave-Browser", "User Data")),
        ("Chromium", os.path.join(local, "Chromium", "User Data")),
    ):
        if not os.path.isdir(user_data) or is_reparse_or_symlink(user_data):
            continue
        try:
            names = ["Default"]
            names.extend(
                entry.name for entry in os.scandir(user_data)
                if entry.is_dir(follow_symlinks=False)
                and (entry.name.startswith("Profile ") or entry.name == "Guest Profile")
            )
        except OSError:
            continue
        for profile in dict.fromkeys(names):
            profile_root = os.path.join(user_data, profile)
            if is_reparse_or_symlink(profile_root):
                continue
            for cache_name in ("Cache", "Code Cache", "GPUCache"):
                cache_path = os.path.join(profile_root, cache_name)
                if os.path.isdir(cache_path) and not is_reparse_or_symlink(cache_path):
                    profiles.append((f"{browser} {profile} {cache_name}", cache_path))

    firefox_profiles = os.path.join(local, "Mozilla", "Firefox", "Profiles")
    try:
        if os.path.isdir(firefox_profiles) and not is_reparse_or_symlink(firefox_profiles):
            for entry in os.scandir(firefox_profiles):
                if not entry.is_dir(follow_symlinks=False) or is_reparse_or_symlink(entry.path):
                    continue
                cache_path = os.path.join(entry.path, "cache2")
                if os.path.isdir(cache_path) and not is_reparse_or_symlink(cache_path):
                    profiles.append((f"Firefox {entry.name} cache", cache_path))
    except OSError:
        pass
    return profiles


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
    norm = os.path.normcase(os.path.abspath(os.path.normpath(path)))
    real = os.path.normcase(os.path.realpath(norm))
    if _is_system_path(norm) or _is_system_path(real):
        return True
    personal_names = {"documents", "desktop", "pictures", "downloads", "documents and settings"}
    for candidate in (norm, real):
        if any(part.casefold() in personal_names for part in Path(candidate).parts):
            return True
    return False


def _is_system_path(path: str) -> bool:
    normalized = os.path.normcase(os.path.abspath(path))
    return any(_is_within(normalized, os.path.normcase(os.path.abspath(root)))
               for root in BLOCKED_PREFIXES)


def _is_within(path: str, root: str, allow_equal: bool = True) -> bool:
    """Case-aware, separator-safe containment check for filesystem paths."""
    try:
        path = os.path.normcase(os.path.abspath(path))
        root = os.path.normcase(os.path.abspath(root))
        common = os.path.commonpath((path, root))
        return common == root and (allow_equal or path != root)
    except (OSError, ValueError):
        return False


def is_path_allowed(path: str) -> bool:
    """True only for a non-root descendant of an approved per-user cache."""
    if not path:
        return False
    if is_path_blocked(path):
        return False
    norm = os.path.normcase(os.path.abspath(os.path.normpath(path)))
    try:
        real = os.path.normcase(os.path.realpath(norm))
    except OSError:
        real = norm
    browser_roots = {os.path.normcase(os.path.realpath(p)) for _, p in _browser_cache_dirs()}
    for safe in _safe_temp_dirs() + [p for _, p in _browser_cache_dirs()]:
        safe_norm = os.path.normcase(os.path.realpath(os.path.abspath(safe)))
        # Require both lexical and resolved containment, and never permit the
        # temporary root itself to be moved to the Recycle Bin. Browser cache
        # directories are themselves the exact approved cleanup target.
        allow_equal = safe_norm in browser_roots
        if _is_within(norm, safe_norm, allow_equal=allow_equal) and _is_within(real, safe_norm, allow_equal=allow_equal):
            relative = os.path.relpath(norm, safe_norm)
            current = safe_norm
            escaped = False
            for part in (() if relative == "." else relative.split(os.sep)):
                current = os.path.join(current, part)
                if os.path.lexists(current) and is_reparse_or_symlink(current):
                    escaped = True
                    break
            if not escaped:
                return True
    return False


def is_approved_shortcut_path(path: str) -> bool:
    """Allow only .lnk files directly within known Windows shortcut roots."""
    if not path or not path.lower().endswith(".lnk") or is_reparse_or_symlink(path):
        return False
    from .shortcuts import default_shortcut_locations
    candidate = os.path.normcase(os.path.realpath(os.path.abspath(path)))
    for root in default_shortcut_locations():
        if not root or is_reparse_or_symlink(root):
            continue
        resolved_root = os.path.normcase(os.path.realpath(os.path.abspath(root)))
        if _is_within(candidate, resolved_root, allow_equal=False):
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
        if is_reparse_or_symlink(path):
            return 0
        if os.path.isfile(path):
            return os.stat(path, follow_symlinks=False).st_size
        for entry in os.scandir(path):
            try:
                if entry.is_file(follow_symlinks=False):
                    total += entry.stat(follow_symlinks=False).st_size
                elif entry.is_dir(follow_symlinks=False) and not is_reparse_or_symlink(entry.path):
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
                elif entry.is_dir(follow_symlinks=False) and not is_reparse_or_symlink(entry.path):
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
                 progress_cb: Optional[Callable[[dict], None]] = None):
        self.cancel_event = cancel_event or threading.Event()
        self.progress_cb = progress_cb or (lambda _msg: None)
        self._work_total = 0
        self._work_done = 0

    def _begin_work(self, total: int, message: str) -> None:
        self._work_total = max(0, int(total))
        self._work_done = 0
        self._emit_progress(message, indeterminate=self._work_total == 0)

    def _emit_progress(self, message: str, indeterminate: bool = True) -> None:
        percent = None
        if self._work_total and not indeterminate:
            percent = min(100, int(self._work_done * 100 / self._work_total))
        try:
            self.progress_cb({
                "status": "scanning",
                "current": self._work_done,
                "total": self._work_total,
                "percent": percent,
                "indeterminate": percent is None,
                "work_label": "Scan phases",
                "message": message,
                "current_file": "",
            })
        except Exception:
            pass

    def _progress(self, msg: str) -> None:
        self._emit_progress(msg, indeterminate=True)

    def _complete_work(self, message: str) -> None:
        if self._work_total:
            self._work_done = min(self._work_total, self._work_done + 1)
        self._emit_progress(message, indeterminate=False)

    def _cancelled(self) -> bool:
        return self.cancel_event.is_set()

    # -- temp files --------------------------------------------------------
    def _scan_temp_files(self) -> List[dict]:
        items = []
        total_bytes = 0
        total_files = 0
        seen = set()
        for temp_dir in _safe_temp_dirs():
            if self._cancelled():
                break
            if not os.path.isdir(temp_dir) or is_reparse_or_symlink(temp_dir):
                continue
            self._progress(f"Scanning {temp_dir}")
            try:
                entries = list(os.scandir(temp_dir))
            except (OSError, PermissionError):
                continue
            for entry in entries:
                if self._cancelled():
                    break
                try:
                    if entry.is_symlink() or is_reparse_or_symlink(entry.path):
                        continue
                    path = os.path.abspath(entry.path)
                    key = os.path.normcase(path)
                    if key in seen or not is_path_allowed(path) or is_path_blocked(path):
                        continue
                    seen.add(key)
                    if entry.is_file(follow_symlinks=False):
                        size = entry.stat(follow_symlinks=False).st_size
                        files = 1
                    elif entry.is_dir(follow_symlinks=False):
                        size = get_size_bytes(path)
                        files = count_files(path)
                    else:
                        continue
                    locked = entry.is_file(follow_symlinks=False) and detect_locked_file(path)
                    items.append({
                        "path": path,
                        "name": entry.name,
                        "type": "temp-item",
                        "files": files,
                        "bytes": size,
                        "deletable": not locked,
                        "locked": locked,
                        "reason": "File is in use" if locked else None,
                    })
                    total_bytes += size
                    total_files += files
                except (OSError, PermissionError):
                    continue
        return items, total_files, total_bytes

    # -- browser caches ----------------------------------------------------
    def _scan_browser_caches(self) -> List[dict]:
        items = []
        candidates = _browser_cache_dirs()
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
                        "note": "Cache only. Browser profile storage and cookies are excluded.",
                    })
        return items

    # -- large files -------------------------------------------------------
    def _scan_large_files(self, min_size_mb: float, exclude_system: bool) -> List[dict]:
        """Find files larger than min_size_mb, excluding system/personal dirs."""
        min_bytes = int(min_size_mb * 1024 * 1024)
        items = []
        if exclude_system:
            # One profile walk already includes its Temp and LocalAppData
            # descendants. Scanning those roots again double-counted files.
            roots = [os.environ.get("USERPROFILE", "")]
        else:
            roots = windows_drives()
        roots = list(dict.fromkeys(os.path.normcase(os.path.abspath(r)) for r in roots if r))
        seen_files = set()
        for root in roots:
            if self._cancelled():
                break
            if not os.path.isdir(root) or is_reparse_or_symlink(root):
                continue
            self._progress(f"Scanning large files under {root}")
            try:
                for dirpath, dirnames, filenames in os.walk(root, onerror=lambda _e: None):
                    if self._cancelled():
                        break
                    dirnames[:] = [
                        dn for dn in dirnames
                        if not is_path_blocked(os.path.join(dirpath, dn))
                        and not is_reparse_or_symlink(os.path.join(dirpath, dn))
                    ]
                    for fname in filenames:
                        if self._cancelled():
                            break
                        fpath = os.path.abspath(os.path.join(dirpath, fname))
                        key = os.path.normcase(fpath)
                        if key in seen_files:
                            continue
                        seen_files.add(key)
                        try:
                            if is_reparse_or_symlink(fpath) or is_path_blocked(fpath):
                                continue
                            st = os.stat(fpath, follow_symlinks=False)
                            if not stat.S_ISREG(st.st_mode) or st.st_size < min_bytes:
                                continue
                            items.append({
                                "path": fpath,
                                "name": fname,
                                "size": st.st_size,
                                "type": "large-file",
                                "deletable": False,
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
        self._begin_work(1, "Checking shortcut locations...")
        items = self._scan_broken_shortcuts()
        if not self._cancelled():
            self._complete_work(f"Checked shortcuts. Found {len(items)} broken shortcut(s).")
        return items

    def scan_startup_entries(self) -> List[dict]:
        """Public: scan for startup entries."""
        self._begin_work(1, "Checking startup locations...")
        items = self._scan_startup()
        if not self._cancelled():
            self._complete_work(f"Checked startup locations. Found {len(items)} entry(ies).")
        return items

    def scan_installed_apps(self) -> List[dict]:
        """Public: scan for installed applications."""
        self._begin_work(1, "Checking installed application registry locations...")
        items = self._scan_installed_apps()
        if not self._cancelled():
            self._complete_work(f"Checked installed applications. Found {len(items)} app(s).")
        return items

    def scan_quick(self) -> ScanResult:
        """Quick scan: temp files + disk + RAM + CPU + recycle bin."""
        import uuid
        from datetime import datetime, timezone
        scan_id = f"SCAN-{uuid.uuid4().hex[:12]}"
        result = ScanResult(scan_id=scan_id, scan_type="quick")

        self._begin_work(2, "Scanning approved temporary locations...")
        temp_items, total_files, total_bytes = self._scan_temp_files()
        result.categories["tempFiles"] = temp_items
        result.categories_summary["tempFiles"] = {
            "count": len(temp_items),
            "files": total_files,
            "bytes": total_bytes,
        }
        self._complete_work(f"Temporary locations checked: {len(temp_items)} item(s). Checking drives and memory...")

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
        if self._cancelled():
            result.status = "cancelled"
        else:
            self._complete_work("Drive, CPU, and memory measurements complete.")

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

        # One completed phase per category. Work inside filesystem walks uses
        # an indeterminate indicator because the total file count is unknown.
        self._begin_work(5, "Scanning approved temporary locations...")
        temp_items, total_files, total_bytes = self._scan_temp_files()
        result.categories["tempFiles"] = temp_items
        result.categories_summary["tempFiles"] = {
            "count": len(temp_items),
            "files": total_files,
            "bytes": total_bytes,
        }
        if self._cancelled():
            result.status = "cancelled"
            result.completed_at = datetime.now(timezone.utc).isoformat()
            return result
        self._complete_work("Temporary locations checked. Scanning browser caches...")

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
        if self._cancelled():
            result.status = "cancelled"
            result.completed_at = datetime.now(timezone.utc).isoformat()
            return result
        self._complete_work("Browser cache scan complete. Checking shortcuts...")

        # Broken shortcuts
        shortcut_items = self._scan_broken_shortcuts()
        result.categories["brokenShortcuts"] = shortcut_items
        result.categories_summary["brokenShortcuts"] = {
            "count": len(shortcut_items),
        }
        if self._cancelled():
            result.status = "cancelled"
            result.completed_at = datetime.now(timezone.utc).isoformat()
            return result
        self._complete_work("Shortcut scan complete. Checking startup entries...")

        # Startup
        startup_items = self._scan_startup()
        result.categories["startupEntries"] = startup_items
        result.categories_summary["startupEntries"] = {
            "count": len(startup_items),
        }
        if self._cancelled():
            result.status = "cancelled"
            result.completed_at = datetime.now(timezone.utc).isoformat()
            return result
        self._complete_work("Startup entries checked. Checking installed applications...")

        # Installed apps (count only)
        apps = self._scan_installed_apps()
        result.categories["installedApps"] = apps[:200]
        result.categories_summary["installedApps"] = {
            "count": len(apps),
        }
        if self._cancelled():
            result.status = "cancelled"
        else:
            self._complete_work("Full scan complete.")

        result.files_found = total_files
        result.space_recoverable_bytes = total_bytes
        result.completed_at = datetime.now(timezone.utc).isoformat()
        return result

    def find_large_files(self, min_size_mb: float = 100.0, exclude_system: bool = True) -> List[dict]:
        """Public: find large files (never auto-deleted)."""
        self._begin_work(0, "Preparing large-file locations...")
        items = self._scan_large_files(min_size_mb, exclude_system)
        if not self._cancelled():
            self._begin_work(1, f"Large-file scan complete. Found {len(items)} file(s).")
            self._complete_work(f"Large-file scan complete. Found {len(items)} file(s).")
        return items

    def find_duplicate_files(self, root: str, min_size_bytes: int = 1) -> dict:
        """Read-only duplicate inventory under one user-selected directory."""
        root = os.path.abspath(os.path.expanduser(root or ""))
        if not root or not os.path.isdir(root):
            return {"status": "error", "error": "Choose an existing folder to scan.",
                    "groups": [], "filesScanned": 0, "bytesRecoverable": 0}
        if is_reparse_or_symlink(root) or _is_system_path(root):
            return {"status": "rejected", "error": "System and reparse-point locations cannot be scanned.",
                    "groups": [], "filesScanned": 0, "bytesRecoverable": 0}

        by_size: Dict[int, List[str]] = {}
        files_scanned = 0
        scan_errors = []
        stack = [root]
        self._begin_work(0, f"Indexing files under {root}...")
        while stack and not self._cancelled():
            directory = stack.pop()
            try:
                with os.scandir(directory) as entries:
                    for entry in entries:
                        if self._cancelled():
                            break
                        try:
                            if entry.is_symlink() or is_reparse_or_symlink(entry.path):
                                continue
                            if entry.is_dir(follow_symlinks=False):
                                stack.append(entry.path)
                            elif entry.is_file(follow_symlinks=False):
                                size = entry.stat(follow_symlinks=False).st_size
                                files_scanned += 1
                                if size >= max(1, int(min_size_bytes)):
                                    by_size.setdefault(size, []).append(entry.path)
                                if files_scanned % 250 == 0:
                                    self._progress(f"Indexed {files_scanned} file(s); checking for matching sizes...")
                        except (OSError, PermissionError) as exc:
                            scan_errors.append(f"Skipped an unreadable entry: {exc}")
            except (OSError, PermissionError) as exc:
                scan_errors.append(f"Could not read a folder: {exc}")

        if self._cancelled():
            return {"status": "cancelled", "groups": [], "filesScanned": files_scanned,
                    "bytesRecoverable": 0, "errors": scan_errors}

        candidates = [path for paths in by_size.values() if len(paths) > 1 for path in paths]
        total = len(candidates)
        self._begin_work(max(1, total), f"Hashing {total} same-size candidate file(s)...")
        hashes: Dict[tuple[int, str], List[str]] = {}
        for index, path in enumerate(candidates, 1):
            if self._cancelled():
                return {"status": "cancelled", "groups": [], "filesScanned": files_scanned,
                        "bytesRecoverable": 0, "errors": scan_errors}
            try:
                size = os.stat(path, follow_symlinks=False).st_size
                digest = file_hash(path)
                if digest:
                    hashes.setdefault((size, digest), []).append(path)
            except OSError as exc:
                scan_errors.append(f"Could not hash {os.path.basename(path)}: {exc}")
            self._work_done = index
            self._emit_progress(f"Hashed {index} of {total} candidate file(s)...", indeterminate=False)

        groups = []
        recoverable = 0
        for index, ((size, digest), paths) in enumerate(hashes.items(), 1):
            if len(paths) < 2:
                continue
            ordered = sorted(paths, key=lambda p: (os.path.normcase(p), p))
            duplicate_paths = ordered[1:]
            saved = size * len(duplicate_paths)
            recoverable += saved
            groups.append({
                "groupId": f"DUP-{index:05d}",
                "fileSize": size,
                "fileHash": digest,
                "keepPath": ordered[0],
                "duplicatePaths": duplicate_paths,
                "fileCount": len(ordered),
                "bytesRecoverable": saved,
                "deletable": False,
            })
        if total == 0:
            self._complete_work("Duplicate scan complete. No same-size candidates found.")
        return {"status": "completed", "root": root, "groups": groups,
                "filesScanned": files_scanned, "bytesRecoverable": recoverable,
                "errors": scan_errors}

    def scan_downloads(self) -> List[dict]:
        """Scan the Downloads folder for the Downloads Cleaner."""
        downloads = os.path.expandvars(r"%USERPROFILE%\Downloads")
        items = []
        if not os.path.isdir(downloads):
            return items
        try:
            entries = list(os.scandir(downloads))
            self._begin_work(max(1, len(entries)), f"Checking {len(entries)} Downloads item(s)...")
            if not entries:
                self._complete_work("Downloads scan complete. No items found.")
            for index, entry in enumerate(entries, 1):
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
                    pass
                finally:
                    self._work_done = index
                    self._emit_progress(f"Checked {index} of {len(entries)} Downloads item(s)...", indeterminate=False)
        except (OSError, PermissionError):
            pass
        items.sort(key=lambda x: x["size"], reverse=True)
        return items
