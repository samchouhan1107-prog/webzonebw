"""Evidence collection and conservative diagnosis, independent of the UI."""

from __future__ import annotations

import csv
import io
import os
import platform
import socket
import subprocess
import ctypes
import threading
import time
import uuid
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from typing import Any, Callable, Dict, List, Optional

from . import scanner, system

RESULT_STATES = {"VERIFIED", "SUSPECTED", "NOT_TESTED", "INCONCLUSIVE", "FAILED", "SKIPPED", "STALE"}
ISSUE_STATES = {
    "DETECTED", "UNDER INVESTIGATION", "RECOMMENDED", "AWAITING APPROVAL", "IN PROGRESS",
    "VERIFICATION REQUIRED", "RESOLVED", "PARTIALLY RESOLVED", "UNRESOLVED", "FAILED",
    "CANCELLED", "INCONCLUSIVE",
}


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


@dataclass
class Evidence:
    evidence_id: str
    check_name: str
    value: Any
    unit: Optional[str]
    measured_at: str
    source: str
    status: str
    error_code: Optional[str] = None
    error_message: Optional[str] = None
    limitations: List[str] = field(default_factory=list)


@dataclass
class Recommendation:
    recommendation_id: str
    detected: str
    evidence_ids: List[str]
    possible_causes: List[str]
    why_it_matters: str
    action: str
    action_id: Optional[str]
    risk_level: str
    required_permissions: str
    expected_result: str
    possible_side_effects: str
    verification: str
    alternative_if_failed: str
    requires_approval: bool = True
    resolves_issue: bool = False


@dataclass
class DiagnosticResult:
    diagnostic_id: str
    device: Dict[str, str]
    platform: str
    check_name: str
    actual_value: Any
    measurement_timestamp: str
    evidence_source: str
    result_status: str
    confidence: Optional[float]
    limitations: List[str]
    recommended_next_action: str
    issue_status: str
    evidence: List[Evidence]
    recommendations: List[Recommendation]

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


def _evidence(name: str, value: Any, unit: Optional[str], source: str,
              status: str = "VERIFIED", error: Optional[Exception] = None,
              limitations: Optional[List[str]] = None) -> Evidence:
    code = None
    if error:
        native_code = getattr(error, "winerror", None)
        if native_code is None:
            native_code = getattr(error, "errno", None)
        if native_code is None:
            native_code = getattr(error, "returncode", None)
        code = str(native_code) if native_code is not None else type(error).__name__
    detail = str(error) if error else None
    if error:
        extra = getattr(error, "stderr", None) or getattr(error, "output", None)
        if extra:
            detail = f"{detail}; system output: {str(extra).strip()}"
    return Evidence(
        str(uuid.uuid4()), name, value, unit, _now(), source,
        "FAILED" if error else status,
        code, detail,
        list(limitations or []),
    )


def _cpu() -> Evidence:
    value = system.get_cpu_info()
    return _evidence("CPU utilization", value.usage_percent, "%", "Windows GetSystemTimes",
                     "VERIFIED" if value.available and value.usage_percent is not None else "INCONCLUSIVE",
                     limitations=["System-wide sample spans 250 ms; it does not establish sustained load."])


def _memory() -> Evidence:
    value = system.get_ram_info()
    if not value.total_bytes:
        return _evidence("Physical memory", None, "bytes", "Windows GlobalMemoryStatusEx",
                         "INCONCLUSIVE", limitations=["Windows did not return a usable physical-memory total."])
    return _evidence("Physical memory", {"total_bytes": value.total_bytes,
                                          "used_bytes": value.used_bytes,
                                          "available_bytes": value.free_bytes,
                                          "used_percent": value.percent_used},
                     "bytes and percent", "Windows GlobalMemoryStatusEx")


def _disks() -> Evidence:
    values = system.get_disk_info()
    valid = [asdict(item) for item in values
             if isinstance(item.total_bytes, (int, float)) and item.total_bytes > 0
             and isinstance(item.free_bytes, (int, float))]
    return _evidence("Logical drive capacity and free space", valid or None, "bytes",
                     "Windows GetLogicalDrives + GetDiskFreeSpaceExW",
                     "VERIFIED" if valid else "INCONCLUSIVE",
                     limitations=[] if valid else ["No logical drive capacity could be measured."])


def _windows_version() -> Evidence:
    ver = platform.win32_ver()
    value = {"release": ver[0], "version": ver[1], "service_pack": ver[2], "build": ver[3]}
    return _evidence("Windows version", value, None, "Python platform.win32_ver",
                     "VERIFIED" if any(ver) else "INCONCLUSIVE")


def _windows_errors() -> Evidence:
    script = (
        "try { $items = @(Get-WinEvent -FilterHashtable @{LogName='System'; Level=2; StartTime=(Get-Date).AddDays(-1)} "
        "-MaxEvents 20 -ErrorAction Stop | Select-Object Id,TimeCreated,ProviderName,Message) } "
        "catch { if ($_.FullyQualifiedErrorId -like '*NoMatchingEventsFound*') { $items = @() } "
        "else { [Console]::Error.WriteLine($_.Exception.Message); exit 2 } }; "
        "ConvertTo-Json -InputObject $items -Compress -Depth 3"
    )
    try:
        from .diagnostics import _system_exe
        completed = subprocess.run([_system_exe("WindowsPowerShell\\v1.0\\powershell.exe"),
                                    "-NoProfile", "-NonInteractive", "-Command", script],
                                   capture_output=True, text=True, encoding="utf-8", errors="replace",
                                   timeout=25, shell=False, check=False)
        if completed.returncode != 0:
            return _evidence("System error events", {"exit_code": completed.returncode,
                                                       "stderr": completed.stderr.strip()},
                             "events", "Windows System event log via Get-WinEvent", "FAILED",
                             error=subprocess.CalledProcessError(completed.returncode, "Get-WinEvent",
                                                                 output=completed.stdout,
                                                                 stderr=completed.stderr.strip()))
        import json
        raw = completed.stdout.strip()
        events = json.loads(raw) if raw else []
        if events is None:
            events = []
        if isinstance(events, dict):
            events = [events]
        return _evidence("System error events", events, "events in last 24 hours",
                         "Windows System event log via Get-WinEvent",
                         limitations=["System error events are correlations, not proof of the user's reported problem."])
    except (OSError, subprocess.TimeoutExpired, ValueError) as exc:
        return _evidence("System error events", None, "events", "Windows System event log via Get-WinEvent", error=exc)


def _startup() -> Evidence:
    try:
        entries = scanner.ScanEngine().scan_startup_entries()
        safe = [{k: item.get(k) for k in ("name", "command", "location", "enabled", "publisher")}
                for item in entries]
        return _evidence("Startup entries", safe, "entries", "Windows Run keys and startup folders",
                         limitations=["This inventory does not measure boot duration or prove startup impact."])
    except Exception as exc:
        return _evidence("Startup entries", None, "entries", "Windows Run keys and startup folders", error=exc)


def _process_memory() -> Evidence:
    try:
        from .diagnostics import _system_exe
        completed = subprocess.run([_system_exe("tasklist.exe"), "/FO", "CSV", "/NH"], capture_output=True,
                                   text=True, encoding="mbcs", errors="replace", timeout=15,
                                   shell=False, check=False)
        if completed.returncode:
            return _evidence("Process working sets", None, "bytes", "Windows tasklist.exe",
                             "FAILED", error=subprocess.CalledProcessError(
                                 completed.returncode, "tasklist.exe", output=completed.stdout,
                                 stderr=completed.stderr.strip()))
        rows = []
        for row in csv.reader(io.StringIO(completed.stdout)):
            if len(row) < 5:
                continue
            digits = "".join(ch for ch in row[4] if ch.isdigit())
            if digits:
                rows.append({"name": row[0], "pid": row[1], "working_set_bytes": int(digits) * 1024})
        rows.sort(key=lambda item: item["working_set_bytes"], reverse=True)
        return _evidence("Process working sets", rows[:10], "bytes", "Windows tasklist.exe",
                         limitations=["tasklist reports working set, not per-process CPU utilization."])
    except (OSError, subprocess.TimeoutExpired, UnicodeError) as exc:
        return _evidence("Process working sets", None, "bytes", "Windows tasklist.exe", error=exc)


def _network_dns() -> Evidence:
    started = time.monotonic()
    try:
        records = socket.getaddrinfo("example.com", 443, type=socket.SOCK_STREAM)
        addresses = sorted({row[4][0] for row in records})
        return _evidence("DNS resolution", {"hostname": "example.com", "addresses": addresses,
                                              "elapsed_ms": round((time.monotonic() - started) * 1000, 1)},
                         "addresses and milliseconds", "Windows socket.getaddrinfo")
    except OSError as exc:
        return _evidence("DNS resolution", None, "addresses", "Windows socket.getaddrinfo", error=exc,
                         limitations=["This DNS probe needs network access and may be blocked by local policy."])


def _network_config() -> Evidence:
    try:
        from .diagnostics import _system_exe
        result = subprocess.run([_system_exe("ipconfig.exe"), "/all"], capture_output=True,
                                text=True, encoding="mbcs", errors="replace", timeout=15,
                                shell=False, check=False)
        output = result.stdout.strip()
        if result.returncode != 0:
            return _evidence("Network adapter configuration", {"exit_code": result.returncode,
                                                                  "output": output, "stderr": result.stderr.strip()},
                             None, "Windows ipconfig.exe /all", "FAILED",
                             limitations=["Command output is retained as reported; localized fields are not interpreted."])
        return _evidence("Network adapter configuration", {"exit_code": result.returncode, "output": output},
                         None, "Windows ipconfig.exe /all",
                         limitations=["Adapter, gateway, and DNS fields are raw localized Windows output and are not parsed."])
    except (OSError, subprocess.TimeoutExpired, UnicodeError) as exc:
        return _evidence("Network adapter configuration", None, None, "Windows ipconfig.exe /all", error=exc)


def _network_connectivity() -> Evidence:
    started = time.monotonic()
    try:
        connection = socket.create_connection(("1.1.1.1", 443), timeout=3)
        connection.close()
        return _evidence("TCP connectivity probe", {"endpoint": "1.1.1.1:443",
                                                       "elapsed_ms": round((time.monotonic() - started) * 1000, 1)},
                         "milliseconds", "Windows socket.create_connection",
                         limitations=["A TCP connection to this endpoint does not prove all network services work."])
    except OSError as exc:
        return _evidence("TCP connectivity probe", {"endpoint": "1.1.1.1:443"}, "endpoint",
                         "Windows socket.create_connection", "FAILED", error=exc,
                         limitations=["Firewalls or endpoint policy may block this probe even when other connectivity works."])


def _network_packet_loss() -> Evidence:
    return _evidence("Packet loss", None, "%", "not collected",
                     "NOT_TESTED", limitations=["No packet-loss test is implemented; a failed connection is not packet-loss evidence."])


def _storage_candidates() -> Evidence:
    try:
        engine = scanner.ScanEngine()
        temps, _, _ = engine._scan_temp_files()
        caches = engine._scan_browser_caches()
        summary = {
            "temporary_items": len(temps),
            "temporary_bytes": sum(int(item.get("bytes", 0)) for item in temps),
            "browser_cache_locations": len(caches),
            "browser_cache_bytes": sum(int(item.get("bytes", 0)) for item in caches),
        }
        return _evidence("Temporary and browser cache inventory", summary, "items and bytes",
                         "PC Cleaner approved temp/cache scanner",
                         limitations=["Inventory only; this diagnostic did not perform cleanup."])
    except Exception as exc:
        return _evidence("Temporary and browser cache inventory", None, None,
                         "PC Cleaner approved temp/cache scanner", error=exc)


def _large_and_duplicate_files() -> Evidence:
    return _evidence("Large files and duplicates", None, None, "user-selected folder scan",
                     "NOT_TESTED", limitations=["Large-file and duplicate totals require a user-selected folder scan."])


def _disk_activity() -> Evidence:
    return _evidence("Disk activity", None, "%", "not collected", "NOT_TESTED",
                     limitations=["No disk-activity counter collector is implemented in this build."])


def _system_integrity_checks() -> Evidence:
    return _evidence("System file integrity diagnostics", None, None, "not run",
                     "NOT_TESTED", limitations=["SFC and DISM checks are available in the Repair Toolkit and require explicit user start."])


def _filesystem_check() -> Evidence:
    return _evidence("Filesystem integrity diagnostic", None, None, "not run",
                     "NOT_TESTED", limitations=["CHKDSK online scan is available in the Repair Toolkit and requires explicit user start."])


def _battery_capacity() -> Evidence:
    return _evidence("Battery design and full-charge capacity", None, "mWh", "not collected",
                     "NOT_TESTED", limitations=["GetSystemPowerStatus does not expose design or full-charge capacity; no battery report was created."])


def _battery() -> Evidence:
    if os.name != "nt":
        return _evidence("Battery status", None, None, "Windows GetSystemPowerStatus", "NOT_TESTED",
                         limitations=["Battery collection is implemented for Windows only."])
    class PowerStatus(ctypes.Structure):
        _fields_ = [("ACLineStatus", ctypes.c_ubyte), ("BatteryFlag", ctypes.c_ubyte),
                    ("BatteryLifePercent", ctypes.c_ubyte), ("SystemStatusFlag", ctypes.c_ubyte),
                    ("BatteryLifeTime", ctypes.c_ulong), ("BatteryFullLifeTime", ctypes.c_ulong)]
    value = PowerStatus()
    try:
        if not ctypes.windll.kernel32.GetSystemPowerStatus(ctypes.byref(value)):
            raise OSError("GetSystemPowerStatus returned failure")
        percent = None if value.BatteryLifePercent == 255 else int(value.BatteryLifePercent)
        unknown_lifetime = 0xFFFFFFFF
        ac_online = None if value.ACLineStatus == 255 else value.ACLineStatus == 1
        battery_present = None if value.BatteryFlag == 255 else (value.BatteryFlag & 128) == 0
        return _evidence("Battery status", {"battery_percent": percent,
                                              "ac_online": ac_online,
                                              "battery_present": battery_present,
                                              "life_seconds": None if value.BatteryLifeTime == unknown_lifetime else value.BatteryLifeTime},
                         "percent and seconds", "Windows GetSystemPowerStatus",
                         limitations=["Design capacity and full-charge capacity are not available from this API."])
    except (OSError, AttributeError) as exc:
        return _evidence("Battery status", None, None, "Windows GetSystemPowerStatus", error=exc)


COLLECTORS: Dict[str, Callable[[], Evidence]] = {
    "cpu": _cpu, "memory": _memory, "storage": _disks,
    "windows_version": _windows_version, "startup": _startup,
    "windows_errors": _windows_errors,
    "process_memory": _process_memory, "network_dns": _network_dns,
    "network_config": _network_config, "network_connectivity": _network_connectivity,
    "network_packet_loss": _network_packet_loss, "temp_cache": _storage_candidates,
    "large_duplicate": _large_and_duplicate_files, "disk_activity": _disk_activity,
    "integrity_checks": _system_integrity_checks, "filesystem_check": _filesystem_check,
    "battery": _battery, "battery_capacity": _battery_capacity,
}
WORKFLOWS = {
    "slow_computer": ["cpu", "memory", "disk_activity", "process_memory", "startup", "storage"],
    "low_storage": ["storage", "temp_cache", "large_duplicate"],
    "windows_errors": ["windows_version", "windows_errors", "integrity_checks"],
    "network_problems": ["network_config", "network_dns", "network_connectivity", "network_packet_loss"],
    "startup_problems": ["startup"],
    "disk_problems": ["storage", "filesystem_check"],
    "battery_problems": ["battery", "battery_capacity"],
    "hardware_monitor": ["cpu", "memory", "storage", "battery", "disk_activity"],
}


def collect_check(check_name: str) -> Evidence:
    """Collect exactly one known check, preserving errors as evidence."""
    collector = COLLECTORS.get(check_name)
    if collector is None:
        return _evidence(check_name, None, None, "collector registry", "NOT_TESTED",
                         limitations=["No collector is available for this check."])
    try:
        return collector()
    except Exception as exc:
        return _evidence(check_name, None, None, check_name, error=exc)


def collect_evidence(workflow: str, collectors: Optional[Dict[str, Callable[[], Evidence]]] = None,
                     cancel_event: Optional[threading.Event] = None) -> List[Evidence]:
    """Run concrete collectors for a supported workflow; never fill gaps with zero."""
    selected = WORKFLOWS.get(workflow)
    if selected is None:
        raise ValueError(f"Unsupported diagnostic workflow: {workflow}")
    available = collectors or COLLECTORS
    evidence = []
    for name in selected:
        if cancel_event and cancel_event.is_set():
            evidence.append(_evidence(name, None, None, "cancelled before collection", "SKIPPED",
                                      limitations=["Check was cancelled before this measurement started."]))
            continue
        collector = available.get(name)
        if collector is None:
            evidence.append(_evidence(name, None, None, "collector registry", "NOT_TESTED",
                                      limitations=["No collector is available for this check."]))
            continue
        try:
            evidence.append(collector())
        except Exception as exc:
            evidence.append(_evidence(name, None, None, name, error=exc))
    return evidence


def _recommendation(detected: str, evidence: List[Evidence], action: str,
                    action_id: Optional[str], risk: str = "low",
                    permissions: str = "Standard user", resolves_issue: bool = False) -> Recommendation:
    return Recommendation(
        str(uuid.uuid4()), detected, [item.evidence_id for item in evidence],
        ["Possible cause only; current measurements do not establish causation."],
        "The observed condition may affect performance or availability if it persists.",
        action, action_id, risk, permissions,
        "The selected check or approved operation completes and a fresh measurement is collected.",
        "The check may take time; system-changing actions can interrupt the related service.",
        "Repeat the relevant measurement after the operation and compare timestamps and values.",
        "Leave the system unchanged and consult Windows support or the component vendor.", True, resolves_issue,
    )


def diagnose(workflow: str, evidence: Optional[List[Evidence]] = None,
             collectors: Optional[Dict[str, Callable[[], Evidence]]] = None) -> List[DiagnosticResult]:
    """Turn evidence into cautious, traceable findings and recommendations."""
    measured = evidence if evidence is not None else collect_evidence(workflow, collectors)
    host = {"device_id": platform.node() or "unavailable", "device_name": platform.node() or "unavailable"}
    result: List[DiagnosticResult] = []
    for item in measured:
        status = item.status
        issue_status = "UNDER INVESTIGATION"
        confidence: Optional[float] = None
        recommendations: List[Recommendation] = []
        action = "Review the evidence; no repair is confirmed or started."
        value = item.value
        try:
            measured_at = datetime.fromisoformat(item.measured_at)
            if measured_at.tzinfo is None:
                measured_at = measured_at.replace(tzinfo=timezone.utc)
            age_seconds = (datetime.now(timezone.utc) - measured_at.astimezone(timezone.utc)).total_seconds()
            if age_seconds > 300 and status == "VERIFIED":
                status = "STALE"
                item.status = "STALE"
        except (TypeError, ValueError):
            status = "INCONCLUSIVE"
            item.status = "INCONCLUSIVE"
            item.limitations.append("Measurement timestamp could not be validated.")
        if status == "VERIFIED":
            if item.check_name == "CPU utilization" and isinstance(value, (int, float)) and value >= 90:
                status, issue_status = "SUSPECTED", "DETECTED"
                confidence = 0.55
                action = "Repeat CPU sampling over time and inspect process activity before considering changes."
                recommendations = [_recommendation("A single CPU sample was at least 90%.", [item], action, None)]
            elif item.check_name == "Physical memory" and isinstance(value, dict) and value.get("used_percent", 0) >= 90:
                status, issue_status = "SUSPECTED", "DETECTED"
                confidence = 0.65
                action = "Review current process working sets and repeat memory sampling."
                recommendations = [_recommendation("Measured physical memory use was at least 90%.", [item], action, None)]
            elif item.check_name == "Logical drive capacity and free space" and isinstance(value, list):
                low = [disk for disk in value if disk.get("total_bytes", 0) and disk.get("free_bytes", 0) / disk["total_bytes"] < 0.10]
                if low:
                    status, issue_status = "SUSPECTED", "DETECTED"
                    confidence = 0.8
                    action = "Review measured drive capacity and selected large-file, temporary-file, and cache scan results."
                    recommendations = [_recommendation("A measured logical drive has under 10% free space.", [item], action, None)]
            elif item.check_name == "System error events" and isinstance(value, list) and value:
                status, issue_status = "SUSPECTED", "RECOMMENDED"
                confidence = 0.4
                action = "Review event IDs and timestamps, then run a user-approved SFC integrity verification if appropriate."
                recommendations = [_recommendation(
                    f"{len(value)} System error event(s) were recorded in the last 24 hours.", [item],
                    action, "sfc_verify", permissions="Administrator rights may be required.",
                )]
            if not recommendations:
                action = "No threshold condition was detected by this check; this does not rule out other causes."
        elif status == "FAILED":
            issue_status = "FAILED"
            action = "Review the captured error; retry only after checking permissions and system availability."
            if item.check_name == "DNS resolution":
                issue_status = "AWAITING APPROVAL"
                action = "The DNS probe failed. Clear the local resolver cache only with approval, then repeat the same DNS probe."
                recommendations = [_recommendation(
                    "DNS resolution failed for example.com.", [item], action, "dns_flush", "low",
                    resolves_issue=True,
                )]
        elif status == "STALE":
            issue_status = "INCONCLUSIVE"
            action = "This evidence is older than five minutes; collect a fresh measurement before acting."
        elif status in ("NOT_TESTED", "SKIPPED"):
            issue_status = "INCONCLUSIVE"
            action = "Run this check on a supported platform or with the required collector available."
            if item.check_name == "System file integrity diagnostics":
                issue_status = "RECOMMENDED"
                action = "Run the Windows SFC verification check after reviewing its command and administrator requirement."
                recommendations = [_recommendation(
                    "System file integrity has not yet been checked.", [item], action,
                    "sfc_verify", permissions="Administrator rights may be required.",
                )]
            elif item.check_name == "Filesystem integrity diagnostic":
                issue_status = "RECOMMENDED"
                action = "Choose a drive and run the online filesystem scan from the Repair Toolkit."
                recommendations = [_recommendation(
                    "Filesystem integrity has not yet been checked.", [item], action,
                    "disk_scan", permissions="Administrator rights may be required.",
                )]
        else:
            status = "INCONCLUSIVE" if status not in RESULT_STATES else status
            issue_status = "INCONCLUSIVE"
            action = "The measurement is unavailable; do not infer a zero value. Review the limitation and retry."
        result.append(DiagnosticResult(
            str(uuid.uuid4()), host, platform.platform(), item.check_name, value, item.measured_at,
            item.source, status, confidence, list(item.limitations), action, issue_status,
            [item], recommendations,
        ))
    return result


def compare_measurements(before: Evidence, after: Evidence) -> Dict[str, Any]:
    """Return measured comparison only; never infer that an operation fixed an issue."""
    before_status, after_status = before.status, after.status
    if before_status in ("FAILED", "INCONCLUSIVE") and after_status == "VERIFIED":
        return {"before_evidence_id": before.evidence_id, "after_evidence_id": after.evidence_id,
                "before": before.value, "after": after.value,
                "before_status": before_status, "after_status": after_status,
                "delta": None, "outcome": "VERIFIED", "compared_at": _now()}
    if before.value is None or after.value is None or before.status != "VERIFIED" or after.status != "VERIFIED":
        outcome = "INCONCLUSIVE"
        delta = None
    elif isinstance(before.value, (int, float)) and isinstance(after.value, (int, float)):
        delta = after.value - before.value
        # A numeric change has no resolution meaning without an issue-specific
        # direction/threshold evaluator. Preserve the delta, but do not infer.
        outcome = "INCONCLUSIVE"
    else:
        delta = None
        outcome = "INCONCLUSIVE"
    return {"before_evidence_id": before.evidence_id, "after_evidence_id": after.evidence_id,
            "before": before.value, "after": after.value, "delta": delta,
            "before_status": before_status, "after_status": after_status,
            "outcome": outcome, "compared_at": _now()}
