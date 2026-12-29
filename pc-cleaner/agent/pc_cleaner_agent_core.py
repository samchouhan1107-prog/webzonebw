#!/usr/bin/env python3
"""
WEBZONEBW PC Cleaner — Agent Core Wrapper
=======================================================================
Re-exports the proven, working functions from the main polling agent
(`pc-cleaner-agent.py`). Because that filename contains hyphens it is
not a valid Python module name, so this wrapper loads it by path and
re-exports only what local_server.py needs.

This wrapper does NOT start the polling loop, does NOT contact the
WEBZONEBW server, and stores no identity/token. It exposes only
read-only diagnostics + the safe, confirm-gated cleanup path.

Requires: Python 3.8+. No third-party dependencies.
"""

import importlib.util
import os
import sys
from datetime import datetime, timezone

_HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, _HERE)

_AGENT_PATH = os.path.join(_HERE, "pc-cleaner-agent.py")


def _load_agent_module():
    if not os.path.isfile(_AGENT_PATH):
        raise ImportError(
            "Agent file not found: %s -- local mode cannot start." % _AGENT_PATH
        )
    spec = importlib.util.spec_from_file_location(
        "pc_cleaner_agent", _AGENT_PATH
    )
    module = importlib.util.module_from_spec(spec)
    # Module-level code only defines constants/functions; main() is
    # guarded by `if __name__ == "__main__"`, so nothing runs here.
    spec.loader.exec_module(module)
    return module


_core = _load_agent_module()

# ---------------------------------------------------------------------------
# Re-exports — read-only diagnostics
# ---------------------------------------------------------------------------
get_ram_info = _core.get_ram_info
get_cpu_info = _core.get_cpu_info
windows_drives = _core.windows_drives
disk_usage = _core.disk_usage
get_os_version = _core._get_os_version
get_installed_apps = _core.get_installed_apps
get_startup_apps = _core.get_startup_apps
get_recycle_bin_info = _core.get_recycle_bin_info
find_duplicates = _core.find_duplicates
get_network_info = _core.get_network_info
get_dns_info = _core.get_dns_info
get_security_status = _core.get_security_status
get_disk_health = _core.get_disk_health
get_battery_info = _core.get_battery_info
get_windows_update_status = _core.get_windows_update_status
get_wifi_info = _core.get_wifi_info
test_connectivity = _core.test_connectivity
get_browser_storage_info = _core.get_browser_storage_info
SAFE_TEMP_DIRS = getattr(_core, "SAFE_TEMP_DIRS", [])
get_size_bytes = _core.get_size_bytes
count_files = _core.count_files

# ---------------------------------------------------------------------------
# Re-exports — safe operations
# ---------------------------------------------------------------------------
run_scan = _core.run_scan
run_cleanup = _core.run_cleanup
move_to_recycle_bin = _core.move_to_recycle_bin
CLEANUP_ENABLED = _core.CLEANUP_ENABLED
CANCELLED_OPERATIONS = _core.CANCELLED_OPERATIONS
is_path_allowed = _core.is_path_allowed
is_path_blocked = _core.is_path_blocked
detect_locked_file = _core.detect_locked_file

# Version passthrough
VERSION = getattr(_core, "VERSION", "2.0.0")


def get_disk_info():
    """Build per-drive disk info from available logical drives.

    Returns a list of dicts with keys: drive, totalBytes, usedBytes,
    freeBytes, percentUsed — matching the format expected by the web UI.
    """
    disks = []
    for drive in windows_drives():
        try:
            total, used, free = disk_usage(drive)
            disks.append({
                "drive": drive,
                "totalBytes": total,
                "usedBytes": used,
                "freeBytes": free,
                "percentUsed": round((used / total * 100), 2) if total > 0 else 0
            })
        except OSError:
            continue
    return disks


def agent_health_diagnostic():
    """Report agent status and subsystem availability.

    Returns a dict with keys:
      - agent: status string ("ok", "degraded", "error")
      - cpu: availability and value or error
      - ram: availability and value or error
      - disk: availability and list or error
      - auth: token present / missing
      - api: list of API errors encountered
    """
    api_errors = []
    cpu = {"available": False, "value": None, "error": None}
    ram = {
        "available": False, "totalBytes": None, "usedBytes": None,
        "percentUsed": None, "error": None,
    }
    disks = {"available": False, "drives": [], "error": None}

    # CPU
    try:
        cpu_val = get_cpu_info()
        cpu["available"] = True
        cpu["value"] = cpu_val
    except Exception as e:
        cpu["error"] = str(e)
        api_errors.append("cpu: " + str(e))

    # RAM
    try:
        total, used = get_ram_info()
        ram["available"] = True
        ram["totalBytes"] = total
        ram["usedBytes"] = used
        ram["percentUsed"] = round(used / total * 100, 2) if total else 0
    except Exception as e:
        ram["error"] = str(e)
        api_errors.append("ram: " + str(e))

    # Disk
    try:
        drives = get_disk_info()
        disks["available"] = True
        disks["drives"] = drives
    except Exception as e:
        disks["error"] = str(e)
        api_errors.append("disk: " + str(e))

    # Auth token (presence only, never value)
    auth = {"tokenPresent": bool(globals().get("CLEANUP_ENABLED") is not None)}

    agent_status = "ok"
    if api_errors:
        agent_status = "degraded"
    if not cpu["available"] and not ram["available"] and not disks["available"]:
        agent_status = "error"

    return {
        "agent": agent_status,
        "cpu": cpu,
        "ram": ram,
        "disk": disks,
        "auth": auth,
        "api": api_errors,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
    }


# ---------------------------------------------------------------------------
# Phase 4 workspace data builders (all read-only)
# ---------------------------------------------------------------------------

def get_system_overview():
    """Full system overview: OS, CPU, RAM, disks, security, updates, battery."""
    ram_total, ram_used = get_ram_info()
    overview = {
        "os": get_os_version(),
        "computerName": os.environ.get("COMPUTERNAME", "unknown"),
        "cpu": {"usagePercent": get_cpu_info()},
        "memory": {
            "totalBytes": ram_total,
            "usedBytes": ram_used,
            "percentUsed": round(ram_used / ram_total * 100, 2) if ram_total else 0,
        },
        "disks": get_disk_info(),
        "recycleBin": get_recycle_bin_info(),
    }
    try:
        overview["security"] = get_security_status()
    except Exception as e:
        overview["security"] = {"error": str(e)}
    try:
        overview["updates"] = get_windows_update_status()
    except Exception as e:
        overview["updates"] = {"error": str(e)}
    try:
        overview["battery"] = get_battery_info()
    except Exception as e:
        overview["battery"] = {"error": str(e)}
    return overview


def get_storage_analysis():
    """Per-drive storage breakdown plus largest common cleanable locations."""
    drives = get_disk_info()
    locations = []
    candidate_paths = [
        ("Windows Temp", os.path.expandvars(r"%SystemRoot%\Temp")),
        ("User Temp", os.path.expandvars(r"%TEMP%")),
        ("Downloads", os.path.expandvars(r"%USERPROFILE%\Downloads")),
        ("Recycle Bin", None),  # handled separately below
    ]
    for label, path in candidate_paths:
        try:
            if label == "Recycle Bin":
                rb = get_recycle_bin_info()
                locations.append({
                    "name": label,
                    "path": "shell:RecycleBin",
                    "files": rb.get("itemCount", 0),
                    "bytes": rb.get("sizeBytes", 0),
                })
            elif path and os.path.isdir(path):
                locations.append({
                    "name": label,
                    "path": path,
                    "files": count_files(path),
                    "bytes": get_size_bytes(path),
                })
        except (OSError, PermissionError):
            continue
    return {"drives": drives, "locations": locations}


def get_temp_files_report():
    """Detailed listing of safe temp directories (read-only)."""
    items = []
    total_bytes = 0
    total_files = 0
    for temp_dir in SAFE_TEMP_DIRS:
        if not os.path.isdir(temp_dir):
            continue
        try:
            size = get_size_bytes(temp_dir)
            count = count_files(temp_dir)
        except (OSError, PermissionError):
            continue
        if size > 0 or count > 0:
            items.append({
                "path": temp_dir,
                "files": count,
                "bytes": size,
                "deletable": True,
            })
            total_bytes += size
            total_files += count
    return {
        "items": items,
        "summary": {"directories": len(items), "files": total_files, "bytes": total_bytes},
    }
