"""
WEBZONEBW PC Cleaner — Desktop System Info
==========================================
Read-only system metrics: CPU usage, RAM usage, disk usage and uptime.
Uses PowerShell (Win32 classes) and ctypes — standard library only.
No third-party dependencies, no network, no WMI module required.
"""

from __future__ import annotations

import json
import os
import subprocess
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Dict, List, Optional, Tuple

import ctypes
import ctypes.wintypes


@dataclass
class CpuInfo:
    usage_percent: Optional[int]
    available: bool = True


@dataclass
class RamInfo:
    total_bytes: Optional[int]
    used_bytes: Optional[int]
    free_bytes: Optional[int]
    percent_used: Optional[float]


@dataclass
class DiskInfo:
    drive: str
    total_bytes: Optional[int]
    used_bytes: Optional[int]
    free_bytes: Optional[int]
    percent_used: Optional[float]


def _run_ps(command: str, timeout: int = 20) -> Optional[dict]:
    """Run a PowerShell command returning JSON, or None on failure."""
    try:
        result = subprocess.run(
            ["powershell", "-NoProfile", "-NonInteractive", "-Command", command],
            capture_output=True,
            timeout=timeout,
        )
        if result.returncode != 0:
            return None
        raw = result.stdout.decode("utf-8", errors="replace").strip()
        if not raw:
            return None
        return json.loads(raw)
    except (subprocess.TimeoutExpired, OSError, json.JSONDecodeError, ValueError):
        return None


def get_cpu_info() -> CpuInfo:
    """Measure system-wide CPU load from two Windows kernel-time samples."""
    class FILETIME(ctypes.Structure):
        _fields_ = [("low", ctypes.c_ulong), ("high", ctypes.c_ulong)]

    def sample():
        idle, kernel, user = FILETIME(), FILETIME(), FILETIME()
        if not ctypes.windll.kernel32.GetSystemTimes(
            ctypes.byref(idle), ctypes.byref(kernel), ctypes.byref(user)
        ):
            return None
        to_int = lambda ft: (ft.high << 32) | ft.low
        return to_int(idle), to_int(kernel), to_int(user)

    try:
        before = sample()
        if before is None:
            return CpuInfo(None, False)
        time.sleep(0.25)
        after = sample()
        if after is None:
            return CpuInfo(None, False)
        idle = after[0] - before[0]
        total = (after[1] - before[1]) + (after[2] - before[2])
        if total <= 0 or idle < 0:
            return CpuInfo(None, False)
        usage = round(max(0.0, min(100.0, (1 - idle / total) * 100)))
        return CpuInfo(usage, True)
    except (OSError, AttributeError, ValueError):
        return CpuInfo(None, False)


def get_ram_info() -> RamInfo:
    """Read physical memory totals via GlobalMemoryStatusEx."""
    class MEMORYSTATUSEX(ctypes.Structure):
        _fields_ = [
            ("dwLength", ctypes.c_ulong), ("dwMemoryLoad", ctypes.c_ulong),
            ("ullTotalPhys", ctypes.c_ulonglong), ("ullAvailPhys", ctypes.c_ulonglong),
            ("ullTotalPageFile", ctypes.c_ulonglong), ("ullAvailPageFile", ctypes.c_ulonglong),
            ("ullTotalVirtual", ctypes.c_ulonglong), ("ullAvailVirtual", ctypes.c_ulonglong),
            ("ullAvailExtendedVirtual", ctypes.c_ulonglong),
        ]

    total = free = None
    try:
        status = MEMORYSTATUSEX()
        status.dwLength = ctypes.sizeof(status)
        if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status)):
            measured_total = int(status.ullTotalPhys)
            measured_free = int(status.ullAvailPhys)
            if measured_total > 0 and measured_free <= measured_total:
                total, free = measured_total, measured_free
    except (OSError, AttributeError):
        pass
    used = max(0, total - free) if total is not None and free is not None else None
    percent = round((used / total * 100), 2) if total and used is not None else None
    return RamInfo(total_bytes=total, used_bytes=used, free_bytes=free, percent_used=percent)


def _disk_usage(path: str) -> Tuple[Optional[int], Optional[int], Optional[int]]:
    """Return (total, used, free) bytes for a drive root using ctypes."""
    try:
        free_bytes = ctypes.c_ulonglong(0)
        total_bytes = ctypes.c_ulonglong(0)
        dummy = ctypes.c_ulonglong(0)
        ok = ctypes.windll.kernel32.GetDiskFreeSpaceExW(
            ctypes.c_wchar_p(path),
            ctypes.byref(free_bytes),
            ctypes.byref(total_bytes),
            ctypes.byref(dummy),
        )
        if ok:
            total = total_bytes.value
            free = free_bytes.value
            used = max(0, total - free)
            return total, used, free
    except (OSError, AttributeError):
        pass
    return None, None, None


def get_disk_info() -> List[DiskInfo]:
    """Return disk usage for all logical drives using GetLogicalDrives bitmask."""
    drives: List[DiskInfo] = []
    try:
        bitmask = ctypes.windll.kernel32.GetLogicalDrives()
        for letter in range(26):
            if bitmask & (1 << letter):
                root = f"{chr(65 + letter)}:\\"
                total, used, free = _disk_usage(root)
                percent = round((used / total * 100), 2) if total else None
                drives.append(
                    DiskInfo(
                        drive=root,
                        total_bytes=total,
                        used_bytes=used,
                        free_bytes=free,
                        percent_used=percent,
                    )
                )
    except (OSError, AttributeError):
        pass
    return drives


def get_system_snapshot() -> Dict[str, object]:
    """Collect timestamped raw system metrics without a composite score."""
    cpu = get_cpu_info()
    ram = get_ram_info()
    disks = get_disk_info()
    try:
        uptime_seconds = int(ctypes.windll.kernel32.GetTickCount64() // 1000)
    except (OSError, AttributeError):
        uptime_seconds = None
    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "uptime_seconds": uptime_seconds,
        "cpu": {"usage_percent": cpu.usage_percent, "available": cpu.available},
        "ram": {
            "total_bytes": ram.total_bytes,
            "used_bytes": ram.used_bytes,
            "free_bytes": ram.free_bytes,
            "percent_used": ram.percent_used,
        },
        "disks": [
            {
                "drive": d.drive,
                "total_bytes": d.total_bytes,
                "used_bytes": d.used_bytes,
                "free_bytes": d.free_bytes,
                "percent_used": d.percent_used,
            }
            for d in disks
        ],
    }
