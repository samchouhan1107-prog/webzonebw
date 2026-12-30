"""
WEBZONEBW PC Cleaner — Desktop System Info
==========================================
Read-only system metrics: CPU usage, RAM usage, disk usage, health score.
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
    total_bytes: int
    used_bytes: int
    free_bytes: int
    percent_used: float


@dataclass
class DiskInfo:
    drive: str
    total_bytes: int
    used_bytes: int
    free_bytes: int
    percent_used: float


@dataclass
class HealthScore:
    score: Optional[int]  # 0-100 only when all required metrics are available
    level: str  # excellent | good | fair | poor | critical
    factors: List[str]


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

    total = free = 0
    try:
        status = MEMORYSTATUSEX()
        status.dwLength = ctypes.sizeof(status)
        if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status)):
            total = int(status.ullTotalPhys)
            free = int(status.ullAvailPhys)
    except (OSError, AttributeError):
        pass
    used = max(0, total - free)
    percent = round((used / total * 100), 2) if total > 0 else 0.0
    return RamInfo(total_bytes=total, used_bytes=used, free_bytes=free, percent_used=percent)


def _disk_usage(path: str) -> Tuple[int, int, int]:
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
    return 0, 0, 0


def get_disk_info() -> List[DiskInfo]:
    """Return disk usage for all logical drives using GetLogicalDrives bitmask."""
    drives: List[DiskInfo] = []
    try:
        bitmask = ctypes.windll.kernel32.GetLogicalDrives()
        for letter in range(26):
            if bitmask & (1 << letter):
                root = f"{chr(65 + letter)}:\\"
                total, used, free = _disk_usage(root)
                percent = round((used / total * 100), 2) if total > 0 else 0.0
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


def get_health_score(cpu: CpuInfo, ram: RamInfo, disks: List[DiskInfo]) -> HealthScore:
    """Compute an overall PC health score (0-100) from live metrics.

    Factors considered:
      - CPU usage (sustained high = worse)
      - RAM usage (high = worse)
      - Lowest free disk percentage across drives (low free = worse)

    Returns score + level + human-readable factors.
    """
    valid_disks = [d for d in disks if d.total_bytes > 0]
    if not cpu.available or cpu.usage_percent is None or ram.total_bytes <= 0 or not valid_disks:
        missing = []
        if not cpu.available or cpu.usage_percent is None:
            missing.append("CPU reading unavailable")
        if ram.total_bytes <= 0:
            missing.append("memory reading unavailable")
        if not valid_disks:
            missing.append("disk reading unavailable")
        return HealthScore(score=None, level="unknown", factors=missing)

    factors: List[str] = []
    score = 100

    # CPU factor (0-30 points)
    if cpu.usage_percent >= 90:
        score -= 30
        factors.append("CPU usage critically high")
    elif cpu.usage_percent >= 75:
        score -= 18
        factors.append("CPU usage high")
    elif cpu.usage_percent >= 50:
        score -= 8
        factors.append("CPU usage moderate")
    else:
        factors.append("CPU usage normal")

    # RAM factor (0-30 points)
    if ram.percent_used >= 90:
        score -= 30
        factors.append("RAM usage critically high")
    elif ram.percent_used >= 75:
        score -= 18
        factors.append("RAM usage high")
    elif ram.percent_used >= 50:
        score -= 8
        factors.append("RAM usage moderate")
    else:
        factors.append("RAM usage normal")

    # Disk factor (0-40 points) — worst drive
    min_free_pct = 100.0
    worst_drive = ""
    for d in valid_disks:
        free_pct = 100.0 - d.percent_used
        if free_pct < min_free_pct:
            min_free_pct = free_pct
            worst_drive = d.drive

    if valid_disks:
        if min_free_pct <= 5:
            score -= 40
            factors.append(f"Drive {worst_drive} critically low on free space")
        elif min_free_pct <= 15:
            score -= 24
            factors.append(f"Drive {worst_drive} low on free space")
        elif min_free_pct <= 30:
            score -= 12
            factors.append(f"Drive {worst_drive} moderate free space")
        else:
            factors.append("Disk space healthy")
    else:
        factors.append("No drive information available")

    score = max(0, min(100, score))

    if score >= 85:
        level = "excellent"
    elif score >= 70:
        level = "good"
    elif score >= 50:
        level = "fair"
    elif score >= 30:
        level = "poor"
    else:
        level = "critical"

    return HealthScore(score=score, level=level, factors=factors)


def get_system_snapshot() -> Dict[str, object]:
    """Convenience: collect all system metrics + health score in one dict."""
    cpu = get_cpu_info()
    ram = get_ram_info()
    disks = get_disk_info()
    health = get_health_score(cpu, ram, disks)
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
        "health": {
            "score": health.score,
            "level": health.level,
            "factors": health.factors,
        },
    }
