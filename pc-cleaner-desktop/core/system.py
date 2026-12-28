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
from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple

import ctypes
import ctypes.wintypes


@dataclass
class CpuInfo:
    usage_percent: int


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
    score: int  # 0-100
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
    """Return CPU usage percent via PowerShell Get-CimInstance Win32_Processor.

    Returns usage_percent=0 and does not raise when PowerShell/WMI is
    unavailable — callers should treat 0 as "unknown" and display "N/A".
    """
    data = _run_ps(
        "$p = Get-CimInstance Win32_Processor; "
        "[PSCustomObject]@{ Load = [math]::Round(($p | Measure-Object LoadPercentage -Average).Average) } | ConvertTo-Json",
        timeout=15,
    )
    if data and "Load" in data:
        try:
            val = int(data["Load"])
            if val >= 0:
                return CpuInfo(usage_percent=val)
        except (ValueError, TypeError):
            pass
    return CpuInfo(usage_percent=0)


def get_ram_info() -> RamInfo:
    """Return RAM info via PowerShell Get-CimInstance Win32_OperatingSystem.

    Returns zero bytes when PowerShell/WMI is unavailable — callers should
    treat total_bytes=0 as "unknown" and display "N/A" rather than "0 B / 0 B".
    """
    data = _run_ps(
        "$o = Get-CimInstance Win32_OperatingSystem; "
        "[PSCustomObject]@{ Total=$o.TotalVisibleMemorySize*1KB; Free=$o.FreePhysicalMemory*1KB } | ConvertTo-Json",
        timeout=15,
    )
    total = 0
    free = 0
    if data:
        try:
            total = int(data.get("Total", 0) or 0)
            free = int(data.get("Free", 0) or 0)
        except (ValueError, TypeError):
            total = 0
            free = 0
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
    for d in disks:
        if d.total_bytes > 0:
            free_pct = 100.0 - d.percent_used
            if free_pct < min_free_pct:
                min_free_pct = free_pct
                worst_drive = d.drive

    if disks:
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
    return {
        "cpu": {"usage_percent": cpu.usage_percent},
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
