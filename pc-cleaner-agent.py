#!/usr/bin/env python3
"""
WEBZONEBW PC Cleaner — Local Windows Companion Agent
====================================================
Runs locally on Windows (localhost:8765) and performs real system
cleanup operations requested by the WebZoneBW web dashboard.

Security model:
- Binds to 127.0.0.1 only (no external network exposure)
- Requires Bearer token authentication (PC_CLEANER_AGENT_TOKEN)
- Read-only scanning by default
- Explicit confirmation required for destructive operations
- Path allowlisting — never touches System32, personal documents, etc.
- No arbitrary command execution

Endpoints:
  GET  /health          — agent health check
  POST /api/scan        — read-only system scan
  POST /api/cleanup     — confirmed cleanup operation
  GET  /api/status      — agent status and capabilities
"""

import os
import sys
import json
import hashlib
import shutil
import ctypes
import ctypes.wintypes
import subprocess
import threading
import time
from datetime import datetime, timezone
from http.server import HTTPServer, BaseHTTPRequestHandler

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------
HOST = "127.0.0.1"
PORT = 8765
AGENT_TOKEN = os.environ.get("PC_CLEANER_AGENT_TOKEN", "")
VERSION = "1.0.0"

# Cancellation tracker: operation_id => True means cancelled
CANCELLED_OPERATIONS = set()

# Token revocation list: revoked tokens
REVOKED_TOKENS = set()

# Active operation lock: prevents concurrent destructive operations
import threading as _threading
_OPERATION_LOCK = _threading.Lock()
_ACTIVE_OPERATION = None

# ---------------------------------------------------------------------------
# Safe cleanup path allowlist (Windows)
# ---------------------------------------------------------------------------
SAFE_TEMP_DIRS = [
    os.environ.get("TEMP", r"C:\Windows\Temp"),
    os.environ.get("TMP", r"C:\Windows\Temp"),
    os.path.expandvars(r"%LOCALAPPDATA%\Temp"),
    os.path.expandvars(r"%LOCALAPPDATA%\Microsoft\Windows\INetCache"),
    os.path.expandvars(r"%LOCALAPPDATA%\Microsoft\Windows\WebCache"),
    os.path.expandvars(r"%LOCALAPPDATA%\Microsoft\Windows\Explorer"),
    os.path.expandvars(r"%USERPROFILE%\AppData\Local\Microsoft\Windows\INetCookies"),
]

BLOCKED_PREFIXES = [
    r"C:\Windows\System32",
    r"C:\Windows\SysWOW64",
    r"C:\Windows\WinSxS",
    r"C:\Windows\Boot",
    r"C:\Windows\WinRE",
]

PERSONAL_FOLDERS = [
    "\\Documents\\",
    "\\Desktop\\",
    "\\Pictures\\",
    "\\Downloads\\",
    "\\Documents and Settings\\",
]

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def is_windows():
    return os.name == "nt" or sys.platform.startswith("win")

def is_path_allowed(path):
    """Validate that a cleanup path is within allowed temp/cache directories.
    Resolves symlinks, junctions and reparse points before checking."""
    if not path:
        return False
    try:
        # Normalize and resolve symlinks/reparse points
        norm = os.path.normpath(path).lower()
        real = os.path.realpath(path).lower()
    except (OSError, ValueError):
        return False

    # Reject traversal sequences in the original path
    if ".." in norm.split("\\"):
        return False

    # Block system directories (check both nominal and resolved paths)
    for blocked in BLOCKED_PREFIXES:
        if norm.startswith(blocked.lower()) or real.startswith(blocked.lower()):
            return False

    # Block personal folders (check both nominal and resolved paths)
    for personal in PERSONAL_FOLDERS:
        if personal.lower() in norm or personal.lower() in real:
            return False

    # Must be within an allowed temp dir OR a known safe cache location
    # Check both nominal and resolved paths
    for safe in SAFE_TEMP_DIRS:
        safe_norm = os.path.normpath(safe).lower()
        if norm.startswith(safe_norm) or real.startswith(safe_norm):
            return True
    return False

def is_path_blocked(path):
    if not path:
        return True
    norm = os.path.normpath(path).lower()
    for blocked in BLOCKED_PREFIXES:
        if norm.startswith(blocked.lower()):
            return True
    return False

def get_size_bytes(path):
    """Recursively calculate directory size in bytes."""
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

def count_files(path):
    """Recursively count files in a directory."""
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

def file_hash(path, chunk_size=65536):
    """SHA-256 hash of a file for duplicate detection."""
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

def windows_drives():
    """List logical drives on Windows."""
    drives = []
    bitmask = ctypes.windll.kernel32.GetLogicalDrives()
    for letter in range(26):
        if bitmask & (1 << letter):
            drives.append(f"{chr(65 + letter)}:\\")
    return drives

def disk_usage(path):
    """Return (total, used, free) bytes for a path."""
    try:
        total, used, free = shutil.disk_usage(path)
        return total, used, free
    except OSError:
        return 0, 0, 0

def get_ram_info():
    """Return RAM info using WMI if available, otherwise best effort."""
    try:
        import wmi
        c = wmi.WMI()
        total = 0
        for mem in c.Win32_PhysicalMemory():
            total += int(mem.Capacity)
        # Used RAM via Win32_OperatingSystem
        used = 0
        for os_info in c.Win32_OperatingSystem():
            used = int(os_info.TotalVisibleMemorySize) * 1024 - int(os_info.FreePhysicalMemory) * 1024
        return total, max(0, used)
    except Exception:
        return 0, 0

def get_cpu_info():
    """Return CPU usage percent (best effort via WMI or typeperf)."""
    try:
        import wmi
        c = wmi.WMI()
        for cpu in c.Win32_Processor():
            return int(cpu.LoadPercentage) if cpu.LoadPercentage else 0
    except Exception:
        pass
    return 0

def get_installed_apps():
    """List installed applications from Windows registry (Uninstall keys)."""
    apps = []
    try:
        import winreg
        roots = [
            (ctypes.wintypes.HKEY_LOCAL_MACHINE, r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall"),
            (ctypes.wintypes.HKEY_CURRENT_USER, r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall"),
            (ctypes.wintypes.HKEY_LOCAL_MACHINE, r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall"),
        ]
        for hkey, subkey in roots:
            try:
                with winreg.OpenKey(hkey, subkey) as key:
                    for i in range(0, winreg.QueryInfoKey(key)[0]):
                        try:
                            subname = winreg.EnumKey(key, i)
                            with winreg.OpenKey(key, subname) as subkey2:
                                name = winreg.QueryValueEx(subkey2, "DisplayName")[0] if winreg.QueryValueEx(subkey2, "DisplayName")[0] else ""
                                version = winreg.QueryValueEx(subkey2, "DisplayVersion")[0] if winreg.QueryValueEx(subkey2, "DisplayVersion")[0] else ""
                                publisher = winreg.QueryValueEx(subkey2, "Publisher")[0] if winreg.QueryValueEx(subkey2, "Publisher")[0] else ""
                                install_date = winreg.QueryValueEx(subkey2, "InstallDate")[0] if winreg.QueryValueEx(subkey2, "InstallDate")[0] else ""
                                if name:
                                    apps.append({
                                        "name": name,
                                        "version": version,
                                        "publisher": publisher,
                                        "installDate": install_date
                                    })
                        except (OSError, PermissionError, FileNotFoundError):
                            continue
            except (OSError, PermissionError, FileNotFoundError):
                continue
    except ImportError:
        pass
    return apps

def get_startup_apps():
    """List startup applications from registry and Startup folder."""
    startups = []
    try:
        import winreg
        run_keys = [
            (ctypes.wintypes.HKEY_LOCAL_MACHINE, r"SOFTWARE\Microsoft\Windows\CurrentVersion\Run"),
            (ctypes.wintypes.HKEY_CURRENT_USER, r"SOFTWARE\Microsoft\Windows\CurrentVersion\Run"),
            (ctypes.wintypes.HKEY_LOCAL_MACHINE, r"SOFTWARE\Microsoft\Windows\CurrentVersion\RunOnce"),
            (ctypes.wintypes.HKEY_CURRENT_USER, r"SOFTWARE\Microsoft\Windows\CurrentVersion\RunOnce"),
        ]
        for hkey, subkey in run_keys:
            try:
                with winreg.OpenKey(hkey, subkey) as key:
                    for i in range(0, winreg.QueryInfoKey(key)[0]):
                        try:
                            name, value, _ = winreg.EnumValue(key, i)
                            startups.append({"name": name, "command": value})
                        except (OSError, PermissionError):
                            continue
            except (OSError, PermissionError):
                continue
    except ImportError:
        pass
    # Startup folder
    startup_folders = [
        os.path.expandvars(r"%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"),
        os.path.expandvars(r"%PROGRAMDATA%\Microsoft\Windows\Start Menu\Programs\Startup"),
    ]
    for folder in startup_folders:
        try:
            if os.path.isdir(folder):
                for entry in os.listdir(folder):
                    startups.append({"name": entry, "command": os.path.join(folder, entry)})
        except (OSError, PermissionError):
            continue
    return startups

def get_recycle_bin_info():
    """Get Recycle Bin size and item count (best effort)."""
    try:
        import winshell
        items = list(winshell.recycle_bin())
        total_size = sum(getattr(i, "size", 0) for i in items)
        return {"itemCount": len(items), "sizeBytes": total_size}
    except ImportError:
        return {"itemCount": 0, "sizeBytes": 0, "note": "winshell not installed"}

def detect_locked_file(path):
    """Check if a file is locked/in use."""
    try:
        if os.path.exists(path):
            try:
                os.rename(path, path)
                return False
            except OSError:
                return True
    except OSError:
        return True
    return False

# ---------------------------------------------------------------------------
# Scan Engine
# ---------------------------------------------------------------------------
def run_scan(scan_type="quick"):
    """Perform a read-only scan of cleanable items."""
    results = {
        "scanId": None,
        "platform": "windows",
        "scanType": scan_type,
        "status": "completed",
        "filesFound": 0,
        "spaceRecoverableBytes": 0,
        "categories": {},
        "completedAt": datetime.now(timezone.utc).isoformat(),
        "items": []
    }

    temp_items = []
    total_bytes = 0
    total_files = 0

    for temp_dir in SAFE_TEMP_DIRS:
        if not os.path.isdir(temp_dir):
            continue
        dir_size = get_size_bytes(temp_dir)
        dir_count = count_files(temp_dir)
        if dir_size > 0 or dir_count > 0:
            temp_items.append({
                "path": temp_dir,
                "type": "temp-directory",
                "files": dir_count,
                "bytes": dir_size,
                "deletable": True,
                "locked": False
            })
            total_bytes += dir_size
            total_files += dir_count

    results["categories"]["tempFiles"] = temp_items
    results["categories"]["tempFilesSummary"] = {
        "count": len(temp_items),
        "files": total_files,
        "bytes": total_bytes
    }

    # Disk info
    for drive in windows_drives():
        try:
            total, used, free = disk_usage(drive)
            results.setdefault("disks", []).append({
                "drive": drive,
                "totalBytes": total,
                "usedBytes": used,
                "freeBytes": free,
                "percentUsed": round((used / total * 100), 2) if total > 0 else 0
            })
        except OSError:
            continue

    # RAM / CPU
    ram_total, ram_used = get_ram_info()
    results["memory"] = {
        "totalBytes": ram_total,
        "usedBytes": ram_used,
        "freeBytes": max(0, ram_total - ram_used),
        "percentUsed": round((ram_used / ram_total * 100), 2) if ram_total > 0 else 0
    }
    results["cpu"] = {"usagePercent": get_cpu_info()}

    # Recycle Bin
    rb = get_recycle_bin_info()
    results["categories"]["recycleBin"] = rb

    # Installed apps (quick scan limited)
    if scan_type == "full":
        apps = get_installed_apps()
        results["categories"]["installedApps"] = apps[:100]  # cap for response size
        results["categories"]["installedAppsCount"] = len(apps)

        # Startup apps
        results["categories"]["startupApps"] = get_startup_apps()

    results["filesFound"] = total_files
    results["spaceRecoverableBytes"] = total_bytes

    return results

# ---------------------------------------------------------------------------
# Duplicate Detection
# ---------------------------------------------------------------------------
def find_duplicates(scan_dirs=None, max_files=5000):
    """Find duplicate files using size + SHA-256 hash."""
    if scan_dirs is None:
        scan_dirs = [os.path.expandvars(r"%LOCALAPPDATA%\Temp"), os.path.expandvars(r"%TEMP%")]
    size_map = {}   # size -> [paths]
    hash_map = {}   # hash -> [paths]
    file_count = 0

    for base_dir in scan_dirs:
        if not os.path.isdir(base_dir):
            continue
        for root, dirs, files in os.walk(base_dir):
            # Skip system dirs
            if any(blocked.lower() in root.lower() for blocked in BLOCKED_PREFIXES):
                dirs[:] = []
                continue
            for fname in files:
                if file_count >= max_files:
                    break
                fpath = os.path.join(root, fname)
                if is_path_blocked(fpath):
                    continue
                try:
                    fsize = os.path.getsize(fpath)
                    if fsize == 0:
                        continue
                    file_count += 1
                    if fsize not in size_map:
                        size_map[fsize] = []
                    size_map[fsize].append(fpath)
                except OSError:
                    continue
            if file_count >= max_files:
                break

    # Hash files that share the same size (candidate duplicates)
    duplicates = []
    for fsize, paths in size_map.items():
        if len(paths) < 2:
            continue
        for fpath in paths:
            fhash = file_hash(fpath)
            if not fhash:
                continue
            if fhash not in hash_map:
                hash_map[fhash] = []
            hash_map[fhash].append(fpath)

    for fhash, paths in hash_map.items():
        if len(paths) >= 2:
            duplicates.append({
                "fileHash": fhash,
                "fileSize": os.path.getsize(paths[0]) if paths else 0,
                "fileCount": len(paths),
                "totalSize": sum(os.path.getsize(p) for p in paths if os.path.exists(p)),
                "filePaths": paths,
                "status": "pending"
            })

    return {
        "duplicateGroups": duplicates,
        "totalGroups": len(duplicates),
        "totalWastedBytes": sum(d["totalSize"] - d["fileSize"] for d in duplicates),
        "filesScanned": file_count
    }

# ---------------------------------------------------------------------------
# Cleanup Engine
# ---------------------------------------------------------------------------
def run_cleanup(operation_type, target_paths=None, confirm=False, operation_id=""):
    """Execute a cleanup operation. Requires confirm=True.
    
    Uses a global operation lock to prevent concurrent destructive operations.
    Checks CANCELLED_OPERATIONS during cleanup to support genuine cancellation.
    For duplicate cleanup, always retains at least one verified copy per group.
    """
    if not confirm:
        return {"status": "error", "error": "Confirmation required."}

    # Prevent concurrent destructive operations
    global _ACTIVE_OPERATION
    with _OPERATION_LOCK:
        if _ACTIVE_OPERATION is not None:
            return {
                "status": "error",
                "error": "Another cleanup operation is already in progress.",
                "filesDeleted": 0,
                "spaceFreedBytes": 0,
                "errors": [],
            }
        _ACTIVE_OPERATION = operation_id or operation_type

    try:
        # Check if already cancelled before starting
        if operation_id and operation_id in CANCELLED_OPERATIONS:
            CANCELLED_OPERATIONS.discard(operation_id)
            return {
                "status": "cancelled",
                "filesDeleted": 0,
                "spaceFreedBytes": 0,
                "errors": [],
                "completedAt": datetime.now(timezone.utc).isoformat(),
            }

        results = {
            "status": "completed",
            "filesDeleted": 0,
            "spaceFreedBytes": 0,
            "errors": [],
            "completedAt": datetime.now(timezone.utc).isoformat()
        }

        freed = 0
        deleted = 0
        errors = []

        def _check_cancelled():
            if operation_id and operation_id in CANCELLED_OPERATIONS:
                CANCELLED_OPERATIONS.discard(operation_id)
                return True
            return False

        if operation_type == "temp-files":
            for temp_dir in SAFE_TEMP_DIRS:
                if _check_cancelled():
                    results["status"] = "cancelled"
                    break
                if not os.path.isdir(temp_dir):
                    continue
                try:
                    entries = list(os.scandir(temp_dir))
                except (OSError, PermissionError):
                    continue
                for entry in entries:
                    if _check_cancelled():
                        results["status"] = "cancelled"
                        break
                    try:
                        # Skip symlinks to prevent following them to protected targets
                        if entry.is_symlink():
                            continue
                        if entry.is_file(follow_symlinks=False):
                            if detect_locked_file(entry.path):
                                errors.append(f"Locked: {entry.path}")
                                continue
                            fsize = entry.stat(follow_symlinks=False).st_size
                            os.remove(entry.path)
                            freed += fsize
                            deleted += 1
                        elif entry.is_dir(follow_symlinks=False):
                            # Only remove empty temp subdirs, skip non-empty to be safe
                            try:
                                os.rmdir(entry.path)
                                deleted += 1
                            except OSError:
                                pass
                    except (OSError, PermissionError) as e:
                        errors.append(str(e))
        elif operation_type == "recycle-bin":
            if _check_cancelled():
                results["status"] = "cancelled"
            else:
                try:
                    import winshell
                    winshell.recycle_bin().empty(confirm=False, show_progress=False, sound=False)
                    deleted = 1
                    freed = 0  # winshell doesn't report size easily
                except ImportError:
                    errors.append("winshell module not available for Recycle Bin")
                except Exception as e:
                    errors.append(str(e))
        elif operation_type == "duplicates":
            if not target_paths:
                return {"status": "error", "error": "No target paths specified for duplicate cleanup."}
            # Group target paths by hash to ensure at least one copy per group is retained
            # Build a map of hash -> [paths] from the target list
            hash_groups = {}
            for fpath in target_paths:
                if not is_path_allowed(fpath):
                    errors.append(f"Path not allowed: {fpath}")
                    continue
                # Skip symlinks
                try:
                    if os.path.islink(fpath):
                        errors.append(f"Symlink skipped: {fpath}")
                        continue
                except OSError:
                    pass
                fhash = file_hash(fpath)
                if not fhash:
                    errors.append(f"Cannot hash: {fpath}")
                    continue
                if fhash not in hash_groups:
                    hash_groups[fhash] = []
                hash_groups[fhash].append(fpath)

            for fhash, paths in hash_groups.items():
                if _check_cancelled():
                    results["status"] = "cancelled"
                    break
                # Always retain the first copy (sorted by path for determinism).
                # Defense-in-depth: never delete the last remaining copy of a group.
                paths.sort()
                if len(paths) <= 1:
                    # Only one copy exists — nothing safe to delete.
                    continue
                paths_to_delete = paths[1:]  # Keep at least one copy
                retained_copy = paths[0]
                for fpath in paths_to_delete:
                    if _check_cancelled():
                        results["status"] = "cancelled"
                        break
                    if detect_locked_file(fpath):
                        errors.append(f"Locked: {fpath}")
                        continue
                    try:
                        fsize = os.path.getsize(fpath)
                        os.remove(fpath)
                        freed += fsize
                        deleted += 1
                    except OSError as e:
                        errors.append(str(e))
                # Post-condition verification: retained copy must still exist
                try:
                    if not os.path.exists(retained_copy):
                        errors.append(f"Integrity: retained copy missing after duplicate cleanup: {retained_copy}")
                except OSError:
                    errors.append(f"Integrity: could not verify retained copy: {retained_copy}")
        else:
            return {"status": "error", "error": f"Unknown operation type: {operation_type}"}

        results["spaceFreedBytes"] = freed
        results["filesDeleted"] = deleted
        results["errors"] = errors
        if errors:
            results["status"] = "completed-with-errors"
        return results
    finally:
        with _OPERATION_LOCK:
            if _ACTIVE_OPERATION == (operation_id or operation_type):
                _ACTIVE_OPERATION = None

# ---------------------------------------------------------------------------
# HTTP Handler
# ---------------------------------------------------------------------------
class PCCleanerHandler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        # Suppress default stderr logging
        pass

    def _send_json(self, status_code, data):
        body = json.dumps(data).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "http://127.0.0.1:3000")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.end_headers()
        self.wfile.write(body)

    def _authenticate(self):
        auth = self.headers.get("Authorization", "")
        if not auth.startswith("Bearer "):
            return False
        token = auth[7:]
        if token in REVOKED_TOKENS:
            return False
        return token == AGENT_TOKEN

    def _read_body(self):
        length = int(self.headers.get("Content-Length", 0))
        if length == 0:
            return {}
        raw = self.rfile.read(length)
        try:
            return json.loads(raw.decode("utf-8"))
        except (json.JSONDecodeError, UnicodeDecodeError):
            return {}

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "http://127.0.0.1:3000")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.end_headers()

    def do_GET(self):
        if self.path == "/health":
            self._send_json(200, {"status": "healthy", "version": VERSION, "platform": "windows"})
        elif self.path == "/api/status":
            if not self._authenticate():
                self._send_json(401, {"error": "Unauthorized"})
                return
            self._send_json(200, {
                "status": "running",
                "version": VERSION,
                "platform": "windows",
                "capabilities": ["scan", "cleanup", "duplicates", "startup-apps", "disk-health", "recycle-bin"]
            })
        else:
            self._send_json(404, {"error": "Not found"})

    def do_POST(self):
        if not self._authenticate():
            self._send_json(401, {"error": "Unauthorized"})
            return

        body = self._read_body()

        if self.path == "/api/scan":
            scan_type = body.get("scanType", "quick")
            result = run_scan(scan_type)
            result["scanId"] = body.get("scanId", "unknown")
            self._send_json(200, result)

        elif self.path == "/api/cleanup":
            operation_type = body.get("operationType", "")
            target_paths = body.get("targetPaths", [])
            confirm = body.get("confirm", False)
            operation_id = body.get("operationId", "")
            result = run_cleanup(operation_type, target_paths, confirm, operation_id)
            self._send_json(200, result)

        elif self.path == "/api/cancel":
            operation_id = body.get("operationId", "")
            if operation_id:
                CANCELLED_OPERATIONS.add(operation_id)
                self._send_json(200, {"status": "cancelled", "operationId": operation_id})
            else:
                self._send_json(400, {"error": "operationId required"})

        elif self.path == "/api/revoke-token":
            # Revoke the current agent token. Requires the current token to be presented.
            token = body.get("token", "")
            if token:
                REVOKED_TOKENS.add(token)
                self._send_json(200, {"status": "revoked", "token": token})
            else:
                self._send_json(400, {"error": "token required"})

        else:
            self._send_json(404, {"error": "Not found"})

# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------
def main():
    if not is_windows():
        print("[WEBZONEBW PC Cleaner Agent] This agent runs on Windows only.")
        sys.exit(1)

    if not AGENT_TOKEN:
        print("[WEBZONEBW PC Cleaner Agent] ERROR: PC_CLEANER_AGENT_TOKEN not set.")
        print("  Set it with: set PC_CLEANER_AGENT_TOKEN=<your-secret-token>")
        sys.exit(1)

    server = HTTPServer((HOST, PORT), PCCleanerHandler)
    print(f"[WEBZONEBW PC Cleaner Agent] Listening on http://{HOST}:{PORT}")
    print(f"[WEBZONEBW PC Cleaner Agent] Version {VERSION}")
    print("[WEBZONEBW PC Cleaner Agent] Press Ctrl+C to stop.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n[WEBZONEBW PC Cleaner Agent] Shutting down.")
        server.server_close()

if __name__ == "__main__":
    main()