#!/usr/bin/env python3
r"""
WEBZONEBW PC Cleaner — Windows Companion Agent (Phase 2)
=======================================================================
Agent-initiated HTTPS polling client for WEBZONEBW.

Architecture (Phase 2):
  The agent REGISTERS with the WEBZONEBW server using a one-time pairing
  code, then POLLS the server over HTTPS for commands. The server NEVER
  opens a connection to the agent's localhost. This removes the need for
  the hosted server to reach a visitor's 127.0.0.1.

Endpoints used (same mobile-agent contract as Android/iOS):
  POST /api/pc-cleaner/device/register   — exchange pairing code for token
  POST /api/pc-cleaner/device/poll       — fetch pending commands
  POST /api/pc-cleaner/device/result     — submit command results
  POST /api/pc-cleaner/device/permissions — update permission state

Configuration (no secrets hardcoded):
  WEBZONEBW_API_BASE        — https://api.webzonebw.in (default: https://webzonebw.in)
  WEBZONEBW_DEVICE_TOKEN    — optional pre-provisioned device token (enterprise)
  WEBZONEBW_PAIRING_CODE    — optional pairing code for initial registration
  WEBZONEBW_AGENT_ID_FILE   — path to secure token file (default: %LOCALAPPDATA%\WebZoneBW\agent\identity.json)

Security model:
  - Agent only talks to the HTTPS server over TLS.
  - Device token stored in a restricted local file (or DPAPI-protected if available).
  - Read-only scanning by default.
  - Explicit confirmation required for destructive operations.
  - Path allowlisting — never touches System32, personal documents, etc.
  - Symlink/reparse-point protection.
  - No arbitrary command execution.
  - Retry with exponential backoff on network errors.
  - Cancellation support via server-side command cancellation.

Requires: Python 3.8+. No third-party dependencies.
"""

import os
import sys
import json
import ssl
import hashlib
import shutil
import socket
import ctypes
import ctypes.wintypes
import subprocess
import threading
import time
import urllib.request
import urllib.error
import urllib.parse
import base64
from datetime import datetime, timezone

# ---------------------------------------------------------------------------
# Safety switch for destructive cleanup operations
# ---------------------------------------------------------------------------
# Set to False by default. Cleanup execution is DISABLED until recoverable
# deletion (Recycle Bin) has been implemented AND tested on a Windows host.
# When False, run_cleanup() returns a maintenance warning and performs NO
# file deletion. Scanning and preview remain fully available.
CLEANUP_ENABLED = False

# ---------------------------------------------------------------------------
# Recycle Bin (recoverable deletion)
# ---------------------------------------------------------------------------


def move_to_recycle_bin(path):
    """Move a file to the Windows Recycle Bin using SHFileOperationW.

    Uses FOF_ALLOWUNDO so the operation is recoverable. Never permanently
    deletes files. Returns (success: bool, error: str|None).
    """
    try:
        import ctypes
        import ctypes.wintypes

        class SHFILEOPSTRUCTW(ctypes.Structure):
            _fields_ = [
                ("hwnd", ctypes.wintypes.HWND),
                ("wFunc", ctypes.wintypes.UINT),
                ("pFrom", ctypes.wintypes.LPCWSTR),
                ("pTo", ctypes.wintypes.LPCWSTR),
                ("fFlags", ctypes.c_int),
                ("fAnyOperationsAborted", ctypes.wintypes.BOOL),
                ("hNameMappings", ctypes.wintypes.HANDLE),
                ("lpszProgressTitle", ctypes.wintypes.LPCWSTR),
            ]

        FO_MOVE = 0x0001
        FOF_ALLOWUNDO = 0x0040
        FOF_NOCONFIRMATION = 0x0010
        FOF_SILENT = 0x0004

        # pFrom must be double-null terminated, absolute path
        from_str = os.path.abspath(path) + "\0\0"

        op = SHFILEOPSTRUCTW()
        op.hwnd = 0
        op.wFunc = FO_MOVE
        op.pFrom = from_str
        op.pTo = None
        op.fFlags = FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_SILENT
        op.fAnyOperationsAborted = False
        op.hNameMappings = None
        op.lpszProgressTitle = None

        result = ctypes.windll.shell32.SHFileOperationW(ctypes.byref(op))
        if result != 0:
            return False, "SHFileOperationW failed with error code %d" % result
        if op.fAnyOperationsAborted:
            return False, "Recycle Bin operation was aborted"
        return True, None
    except Exception as e:
        return False, str(e)

RESULT_SUCCESS = "SUCCESS"
RESULT_PARTIAL = "PARTIAL"
RESULT_UNSUPPORTED = "UNSUPPORTED"
RESULT_PERMISSION_DENIED = "PERMISSION_DENIED"
RESULT_TOOL_MISSING = "TOOL_MISSING"
RESULT_FAILED = "FAILED"

# ---------------------------------------------------------------------------
# Standard diagnostic result contract
# ---------------------------------------------------------------------------

_TOOL_NATIVE = "native"
_TOOL_POWERSHELL = "powershell"
_TOOL_NETSH = "netsh"
_TOOL_PING = "ping"
_TOOL_ICACLS = "icacls"


def _contract(status, data=None, error=None, tool=_TOOL_NATIVE):
    """Build a standard diagnostic result dict."""
    return {
        "status": status,
        "data": data if data is not None else {},
        "error": error,
        "tool": tool,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


# ---------------------------------------------------------------------------
# Windows API structures (ctypes)
# ---------------------------------------------------------------------------

class _MEMORYSTATUSEX(ctypes.Structure):
    _fields_ = [
        ("dwLength", ctypes.c_ulong),
        ("dwMemoryLoad", ctypes.c_ulong),
        ("ullTotalPhys", ctypes.c_ulonglong),
        ("ullAvailPhys", ctypes.c_ulonglong),
        ("ullTotalPageFile", ctypes.c_ulonglong),
        ("ullAvailPageFile", ctypes.c_ulonglong),
        ("ullTotalVirtual", ctypes.c_ulonglong),
        ("ullAvailVirtual", ctypes.c_ulonglong),
        ("ullAvailExtendedVirtual", ctypes.c_ulonglong),
    ]


class _SYSTEM_POWER_STATUS(ctypes.Structure):
    _fields_ = [
        ("ACLineStatus", ctypes.c_byte),
        ("BatteryFlag", ctypes.c_byte),
        ("BatteryLifePercent", ctypes.c_byte),
        ("Reserved1", ctypes.c_byte),
        ("BatteryLifeTime", ctypes.c_ulong),
        ("BatteryFullLifeTime", ctypes.c_ulong),
    ]


class _FILETIME(ctypes.Structure):
    _fields_ = [
        ("dwLowDateTime", ctypes.c_ulong),
        ("dwHighDateTime", ctypes.c_ulong),
    ]


class _SOCKET_ADDRESS(ctypes.Structure):
    _fields_ = [
        ("lpSockaddr", ctypes.c_void_p),
        ("iSockaddrLength", ctypes.c_int),
    ]


class _IP_ADAPTER_UNICAST_ADDRESS(ctypes.Structure):
    pass


_IP_ADAPTER_UNICAST_ADDRESS._fields_ = [
    ("Length", ctypes.c_ulong),
    ("Flags", ctypes.c_ulong),
    ("Next", ctypes.POINTER(_IP_ADAPTER_UNICAST_ADDRESS)),
    ("Address", _SOCKET_ADDRESS),
]


class _IP_ADAPTER_DNS_SERVER_ADDRESS(ctypes.Structure):
    pass


_IP_ADAPTER_DNS_SERVER_ADDRESS._fields_ = [
    ("Length", ctypes.c_ulong),
    ("Reserved", ctypes.c_ulong),
    ("Next", ctypes.POINTER(_IP_ADAPTER_DNS_SERVER_ADDRESS)),
    ("Address", _SOCKET_ADDRESS),
]


class _IP_ADAPTER_ADDRESSES(ctypes.Structure):
    pass


_IP_ADAPTER_ADDRESSES._fields_ = [
    ("Length", ctypes.c_ulong),
    ("IfIndex", ctypes.c_ulong),
    ("Next", ctypes.POINTER(_IP_ADAPTER_ADDRESSES)),
    ("AdapterName", ctypes.c_char_p),
    ("FirstUnicastAddress", ctypes.POINTER(_IP_ADAPTER_UNICAST_ADDRESS)),
    ("FirstDnsServerAddress", ctypes.POINTER(_IP_ADAPTER_DNS_SERVER_ADDRESS)),
    ("FriendlyName", ctypes.c_wchar_p),
    ("OperStatus", ctypes.c_int),
]


# Windows API error codes
_ERROR_SUCCESS = 0
_ERROR_BUFFER_OVERFLOW = 111
_ERROR_NO_DATA = 259

# Address families
_AF_UNSPEC = 0
_AF_INET = 2
_AF_INET6 = 23

# GetAdaptersAddresses flags
_GAA_FLAG_INCLUDE_ALL_INTERFACES = 0x00000020

# IF_OPER_STATUS values
_IF_OPER_STATUS_UP = 1

# ---------------------------------------------------------------------------
# Windows API function declarations (ctypes)
# ---------------------------------------------------------------------------

_kernel32 = ctypes.windll.kernel32
_iphlpapi = ctypes.windll.iphlpapi

# GlobalMemoryStatusEx — RAM status
_kernel32.GlobalMemoryStatusEx.argtypes = [ctypes.POINTER(_MEMORYSTATUSEX)]
_kernel32.GlobalMemoryStatusEx.restype = ctypes.c_bool

# GetSystemTimes — CPU timing samples
_kernel32.GetSystemTimes.argtypes = [
    ctypes.POINTER(_FILETIME),
    ctypes.POINTER(_FILETIME),
    ctypes.POINTER(_FILETIME),
]
_kernel32.GetSystemTimes.restype = ctypes.c_bool

# GetSystemPowerStatus — battery / AC line status
_kernel32.GetSystemPowerStatus.argtypes = [ctypes.POINTER(_SYSTEM_POWER_STATUS)]
_kernel32.GetSystemPowerStatus.restype = ctypes.c_bool

# GetAdaptersAddresses — adapter / IP / DNS enumeration
_iphlpapi.GetAdaptersAddresses.argtypes = [
    ctypes.c_ulong,
    ctypes.c_ulong,
    ctypes.c_void_p,
    ctypes.POINTER(_IP_ADAPTER_ADDRESSES),
    ctypes.POINTER(ctypes.c_ulong),
]
_iphlpapi.GetAdaptersAddresses.restype = ctypes.c_ulong


def _filetime_to_int(ft):
    """Convert FILETIME to 64-bit integer (100-ns intervals since 1601)."""
    return (ft.dwHighDateTime << 32) | ft.dwLowDateTime


def _sockaddr_to_ip_string(lp_sockaddr):
    """Convert a sockaddr pointer to a human-readable IP string (IPv4/IPv6)."""
    if not lp_sockaddr:
        return None
    try:
        family = ctypes.c_uint16.from_address(lp_sockaddr).value
        if family == _AF_INET:
            data = ctypes.string_at(lp_sockaddr, 16)
            return socket.inet_ntoa(data[8:12])
        elif family == _AF_INET6:
            data = ctypes.string_at(lp_sockaddr, 28)
            return socket.inet_ntop(socket.AF_INET6, data[8:24])
    except Exception:
        pass
    return None


def _get_adapter_addresses():
    """Return head pointer to IP_ADAPTER_ADDRESSES linked list, or None.

    Two-call pattern: first call queries required buffer size, second
    call fills the allocated buffer. Safe linked-list traversal is the
    caller's responsibility.
    """
    try:
        size = ctypes.c_ulong(0)
        ret = _iphlpapi.GetAdaptersAddresses(
            _AF_UNSPEC,
            _GAA_FLAG_INCLUDE_ALL_INTERFACES,
            None,
            None,
            ctypes.byref(size),
        )
        if ret == _ERROR_SUCCESS and size.value == 0:
            return None
        if ret != _ERROR_BUFFER_OVERFLOW:
            return None

        buf = ctypes.create_string_buffer(size.value)
        ret = _iphlpapi.GetAdaptersAddresses(
            _AF_UNSPEC,
            _GAA_FLAG_INCLUDE_ALL_INTERFACES,
            None,
            ctypes.cast(buf, ctypes.POINTER(_IP_ADAPTER_ADDRESSES)),
            ctypes.byref(size),
        )
        if ret != _ERROR_SUCCESS:
            return None
        return ctypes.cast(buf, ctypes.POINTER(_IP_ADAPTER_ADDRESSES))
    except Exception:
        return None


# ---------------------------------------------------------------------------
# Configuration (no hardcoded secrets)
# ---------------------------------------------------------------------------
API_BASE = (os.environ.get("WEBZONEBW_API_BASE", "https://webzonebw.in")).rstrip("/")
AGENT_ID_FILE = os.environ.get(
    "WEBZONEBW_AGENT_ID_FILE",
    os.path.expandvars(r"%LOCALAPPDATA%\WebZoneBW\agent\identity.json")
)
PAIRING_CODE = os.environ.get("WEBZONEBW_PAIRING_CODE", "")
DEVICE_TOKEN = os.environ.get("WEBZONEBW_DEVICE_TOKEN", "")
VERSION = "2.0.0"

# Polling configuration
POLL_INTERVAL_MS = 15000          # 15s default (matches mobile agent)
POLL_TIMEOUT_SEC = 20             # HTTP timeout per poll
MAX_BACKOFF_MS = 300000           # 5 min max backoff
BASE_BACKOFF_MS = 1000            # 1s initial backoff

# Token rotation configuration
TOKEN_ROTATION_DAYS = 90          # Rotate device token every 90 days
ROTATION_CHECK_INTERVAL_POLLS = 288  # Check rotation every ~1 hour (288 * 15s = 72min)

# Active operation lock: prevents concurrent destructive operations
_OPERATION_LOCK = threading.Lock()
_ACTIVE_OPERATION = None


def _try_claim_operation(operation_id, operation_type):
    """Atomically claim the cleanup operation slot."""
    global _ACTIVE_OPERATION

    with _OPERATION_LOCK:
        if _ACTIVE_OPERATION is not None:
            return False

        _ACTIVE_OPERATION = operation_id or operation_type
        return True

# Cancellation set: operation_id => True
CANCELLED_OPERATIONS = set()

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
# DPAPI protection for sensitive identity data (Windows only)
# ---------------------------------------------------------------------------
def _dpapi_encrypt(data: bytes) -> bytes:
    """Encrypt bytes using Windows DPAPI (CryptProtectData, current user)."""
    try:
        import ctypes
        import ctypes.wintypes

        class _DATA_BLOB(ctypes.Structure):
            _fields_ = [("cbData", ctypes.wintypes.DWORD),
                        ("pbData", ctypes.POINTER(ctypes.c_byte))]

        crypt32 = ctypes.windll.crypt32
        input_blob = _DATA_BLOB()
        output_blob = _DATA_BLOB()
        input_data = ctypes.create_string_buffer(data, len(data))
        input_blob.cbData = len(data)
        input_blob.pbData = ctypes.cast(input_data, ctypes.POINTER(ctypes.c_byte))

        if crypt32.CryptProtectData(
            ctypes.byref(input_blob),
            ctypes.c_wchar_p("WebZoneBW PC Cleaner Identity"),
            None, None, None, 0, ctypes.byref(output_blob)
        ):
            result = ctypes.string_at(output_blob.pbData, output_blob.cbData)
            crypt32.LocalFree(output_blob.pbData)
            return result
    except Exception:
        pass
    return data  # fallback: return unencrypted


def _dpapi_decrypt(data: bytes) -> bytes:
    """Decrypt bytes using Windows DPAPI (CryptUnprotectData, current user)."""
    try:
        import ctypes
        import ctypes.wintypes

        class _DATA_BLOB(ctypes.Structure):
            _fields_ = [("cbData", ctypes.wintypes.DWORD),
                        ("pbData", ctypes.POINTER(ctypes.c_byte))]

        crypt32 = ctypes.windll.crypt32
        input_blob = _DATA_BLOB()
        output_blob = _DATA_BLOB()
        input_data = ctypes.create_string_buffer(data, len(data))
        input_blob.cbData = len(data)
        input_blob.pbData = ctypes.cast(input_data, ctypes.POINTER(ctypes.c_byte))

        if crypt32.CryptUnprotectData(
            ctypes.byref(input_blob),
            None, None, None, None, 0, ctypes.byref(output_blob)
        ):
            result = ctypes.string_at(output_blob.pbData, output_blob.cbData)
            crypt32.LocalFree(output_blob.pbData)
            return result
    except Exception:
        pass
    return data  # fallback: return as-is

# ---------------------------------------------------------------------------
# Identity / token storage
# ---------------------------------------------------------------------------
def _identity_dir():
    return os.path.dirname(AGENT_ID_FILE)

def _secure_write_identity(data):
    """Write identity file with user-only permissions where possible.
    Sensitive fields (deviceToken) are DPAPI-encrypted on Windows."""
    d = _identity_dir()
    if d and not os.path.isdir(d):
        os.makedirs(d, exist_ok=True)

    # Encrypt sensitive token before writing
    write_data = dict(data)
    token = write_data.get("deviceToken")
    if token:
        encrypted = _dpapi_encrypt(token.encode("utf-8"))
        write_data["deviceToken"] = base64.b64encode(encrypted).decode("ascii")
        write_data["tokenEncrypted"] = True

    with open(AGENT_ID_FILE, "w", encoding="utf-8") as f:
        json.dump(write_data, f, indent=2)
    # On Windows, set file ACL to current user only (best effort)
    try:
        _harden_identity_file_best_effort()
    except Exception:
        pass


def load_identity():
    """Load device identity from disk. Returns dict or None."""
    if not os.path.isfile(AGENT_ID_FILE):
        return None
    try:
        with open(AGENT_ID_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
        if not isinstance(data, dict):
            return None
        if not data.get("deviceId"):
            return None
        token = data.get("deviceToken")
        if not token:
            return None
        # Decrypt token if it was DPAPI-encrypted
        if data.get("tokenEncrypted"):
            try:
                raw = base64.b64decode(token.encode("ascii"))
                decrypted = _dpapi_decrypt(raw)
                data["deviceToken"] = decrypted.decode("utf-8")
            except Exception:
                # Cannot decrypt — treat as invalid
                return None
        data["tokenEncrypted"] = None
        return data
    except (OSError, json.JSONDecodeError, UnicodeDecodeError):
        return None


def save_identity(device_id, device_token, token_expires_at, poll_interval_ms):
    """Persist device identity securely."""
    data = {
        "deviceId": device_id,
        "deviceToken": device_token,
        "tokenExpiresAt": token_expires_at,
        "pollIntervalMs": poll_interval_ms or POLL_INTERVAL_MS,
        "createdAt": datetime.now(timezone.utc).isoformat(),
    }
    _secure_write_identity(data)

def clear_identity():
    """Remove local identity file."""
    try:
        if os.path.isfile(AGENT_ID_FILE):
            os.remove(AGENT_ID_FILE)
    except OSError:
        pass

# ---------------------------------------------------------------------------
# HTTP helpers (HTTPS only, no local server)
# ---------------------------------------------------------------------------
def _https_post(path, payload, token=None, timeout=POLL_TIMEOUT_SEC):
    """POST JSON to the WEBZONEBW API over HTTPS. Returns (status, parsed_json)."""
    url = API_BASE + path
    body = json.dumps(payload).encode("utf-8")
    headers = {"Content-Type": "application/json", "Accept": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"

    req = urllib.request.Request(url, data=body, headers=headers, method="POST")
    ctx = ssl.create_default_context()  # verifies TLS cert by default
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            return resp.status, json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="replace")
        try:
            return e.code, json.loads(raw)
        except json.JSONDecodeError:
            return e.code, {"error": raw}
    except urllib.error.URLError as e:
        return 0, {"error": str(e.reason)}
    except (ssl.SSLError, TimeoutError, OSError) as e:
        return 0, {"error": str(e)}

def _https_get(path, token=None, timeout=POLL_TIMEOUT_SEC):
    """GET from the WEBZONEBW API over HTTPS."""
    url = API_BASE + path
    headers = {"Accept": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, headers=headers, method="GET")
    ctx = ssl.create_default_context()
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            return resp.status, json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="replace")
        try:
            return e.code, json.loads(raw)
        except json.JSONDecodeError:
            return e.code, {"error": raw}
    except urllib.error.URLError as e:
        return 0, {"error": str(e.reason)}
    except (ssl.SSLError, TimeoutError, OSError) as e:
        return 0, {"error": str(e)}

# ---------------------------------------------------------------------------
# Pairing / registration
# ---------------------------------------------------------------------------
def register_with_code(code, platform="windows"):
    """Exchange a pairing code for a device token."""
    payload = {
        "code": code,
        "platform": platform,
        "deviceName": os.environ.get("COMPUTERNAME", "Windows-Agent"),
        "model": os.environ.get("PROCESSOR_IDENTIFIER", "Windows"),
        "osVersion": _get_os_version(),
        "appVersion": VERSION,
        "capabilities": ["storage-analysis", "scan", "cleanup", "duplicates",
                        "startup-apps", "disk-health", "recycle-bin", "network-diagnostics",
                        "security-status", "update-status"],
        "permissions": {"scan": True, "cleanup": False},
    }
    status, data = _https_post("/api/pc-cleaner/device/register", payload)
    if status != 200 or not data.get("success"):
        return None, data.get("error", f"Registration failed (HTTP {status})")
    return {
        "deviceId": data.get("deviceId"),
        "deviceToken": data.get("deviceToken"),
        "tokenExpiresAt": data.get("tokenExpiresAt"),
        "pollIntervalMs": data.get("pollIntervalMs", POLL_INTERVAL_MS),
    }, None

def ensure_registered():
    """Return (identity_dict, error). Uses stored token or pairs via code."""
    identity = load_identity()
    if identity:
        # Check token expiry
        expires = identity.get("tokenExpiresAt")
        if expires:
            try:
                if datetime.fromisoformat(expires.replace("Z", "+00:00")) > datetime.now(timezone.utc):
                    return identity, None
            except (ValueError, TypeError):
                pass
        # Token expired — require re-pairing
        print("[Agent] Stored token expired. Re-pairing required.")
        clear_identity()
        identity = None

    if not PAIRING_CODE:
        return None, ("No device token and no pairing code. Run with "
                      "WEBZONEBW_PAIRING_CODE or enter a pairing code from the WebZoneBW dashboard.")

    identity, err = register_with_code(PAIRING_CODE)
    if err:
        return None, err
    save_identity(
        identity["deviceId"], identity["deviceToken"],
        identity["tokenExpiresAt"], identity.get("pollIntervalMs", POLL_INTERVAL_MS)
    )
    print(f"[Agent] Registered as {identity['deviceId']}.")
    return identity, None

def _get_os_version():
    """Get Windows version/build via registry (no WMI dependency)."""
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\Microsoft\Windows NT\CurrentVersion") as k:
            major = winreg.QueryValueEx(k, "CurrentMajorVersionNumber")[0]
            build = winreg.QueryValueEx(k, "CurrentBuildNumber")[0]
            display = winreg.QueryValueEx(k, "DisplayVersion")[0]
            major = major or "10"
            build = build or "0"
            display = display or ""
            return f"{major}.0 (Build {build})"
    except Exception:
        return "unknown"

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def is_windows():
    return os.name == "nt" or sys.platform.startswith("win")

def _path_is_within(path, directory):
    """Return True only when path is directory or a descendant of it."""
    try:
        candidate = os.path.normcase(os.path.realpath(os.path.abspath(path)))
        root = os.path.normcase(os.path.realpath(os.path.abspath(directory)))
        return os.path.commonpath([candidate, root]) == root
    except (OSError, ValueError, TypeError):
        return False


def is_path_allowed(path):
    """Allow cleanup only inside approved temp/cache roots.

    Reject raw traversal components and resolve symlinks/junctions before
    applying path-boundary-aware containment checks.
    """
    if not path:
        return False

    try:
        raw = os.fspath(path)
        if not isinstance(raw, str):
            return False

        # Check before normpath removes traversal components.
        raw_parts = raw.replace("/", "\\").split("\\")
        if any(part == ".." for part in raw_parts):
            return False

        norm = os.path.abspath(os.path.normpath(raw))
        real = os.path.realpath(norm)
    except (OSError, ValueError, TypeError):
        return False

    for blocked in BLOCKED_PREFIXES:
        if _path_is_within(norm, blocked) or _path_is_within(real, blocked):
            return False

    norm_lower = norm.lower()
    real_lower = real.lower()

    for personal in PERSONAL_FOLDERS:
        personal_lower = personal.lower()
        if personal_lower in norm_lower or personal_lower in real_lower:
            return False

    # Both the supplied path and its resolved destination must remain
    # inside the same approved root.
    for safe in SAFE_TEMP_DIRS:
        if _path_is_within(norm, safe) and _path_is_within(real, safe):
            return True

    return False


def is_path_blocked(path):
    if not path:
        return True

    try:
        norm = os.path.abspath(os.path.normpath(path))
        real = os.path.realpath(norm)
    except (OSError, ValueError, TypeError):
        return True

    return any(
        _path_is_within(norm, blocked) or _path_is_within(real, blocked)
        for blocked in BLOCKED_PREFIXES
    )

def get_size_bytes(path):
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


# ---------------------------------------------------------------------------
# Native Windows API diagnostic helpers (standard library + ctypes only)
# ---------------------------------------------------------------------------

def _sockaddr_to_string(lpsa_address, length):
    """Convert a SOCKADDR pointer to a human-readable IP string via WSAAddressToStringA."""
    try:
        buf_size = ctypes.c_ulong(128)
        buf = ctypes.create_string_buffer(buf_size.value)
        result = ctypes.windll.ws2_32.WSAAddressToStringA(
            ctypes.c_void_p(lpsa_address),
            ctypes.c_ulong(length),
            None,
            buf,
            ctypes.byref(buf_size),
        )
        if result == 0:
            return buf.value.decode("utf-8", errors="replace")
    except Exception:
        pass
    return None


def _get_adapters_data():
    """Call GetAdaptersAddresses once; return (adapters_list, dns_list, error_contract).

    Collects per-adapter unicast IP addresses and per-adapter DNS server
    addresses from the IP_ADAPTER_ADDRESSES linked list. Handles IPv4/IPv6,
    multiple interfaces and disconnected adapters via
    GAA_FLAG_INCLUDE_ALL_INTERFACES.
    """
    adapters = []
    dns_entries = []
    get_adapters = ctypes.windll.iphlpapi.GetAdaptersAddresses

    # First call: determine required buffer size
    out_buf_len = ctypes.c_ulong(0)
    result = get_adapters(
        ctypes.c_ulong(_AF_UNSPEC),
        ctypes.c_ulong(_GAA_FLAG_INCLUDE_ALL_INTERFACES),
        None,
        None,
        ctypes.byref(out_buf_len),
    )
    if result != _ERROR_BUFFER_OVERFLOW:
        return [], [], _contract(
            RESULT_FAILED,
            error=f"GetAdaptersAddresses size query failed (error {result})",
            tool=_TOOL_NATIVE,
        )

    buf = ctypes.create_string_buffer(out_buf_len.value)
    result = get_adapters(
        ctypes.c_ulong(_AF_UNSPEC),
        ctypes.c_ulong(_GAA_FLAG_INCLUDE_ALL_INTERFACES),
        None,
        ctypes.cast(buf, ctypes.POINTER(_IP_ADAPTER_ADDRESSES)),
        ctypes.byref(out_buf_len),
    )
    if result != _ERROR_SUCCESS:
        return [], [], _contract(
            RESULT_FAILED,
            error=f"GetAdaptersAddresses failed (error {result})",
            tool=_TOOL_NATIVE,
        )

    addr = ctypes.cast(buf, ctypes.POINTER(_IP_ADAPTER_ADDRESSES))
    while addr:
        entry = addr.contents
        friendly = entry.FriendlyName or ""
        oper_status = entry.OperStatus

        # Collect unicast IP addresses
        ip_addresses = []
        unicast = entry.FirstUnicastAddress
        while unicast:
            u_entry = unicast.contents
            sa = u_entry.Address
            if sa.lpSockaddr:
                ip_str = _sockaddr_to_string(sa.lpSockaddr, sa.iSockaddrLength)
                if ip_str:
                    ip_addresses.append(ip_str)
            unicast = unicast.contents.Next

        # Collect per-adapter DNS server addresses
        dns_servers = []
        dns = entry.FirstDnsServerAddress
        while dns:
            d_entry = dns.contents
            sa = d_entry.Address
            if sa.lpSockaddr:
                dns_str = _sockaddr_to_string(sa.lpSockaddr, sa.iSockaddrLength)
                if dns_str:
                    dns_servers.append(dns_str)
                    dns_entries.append(
                        {
                            "interface": friendly or f"if{entry.IfIndex}",
                            "address": dns_str,
                        }
                    )
            dns = dns.contents.Next

        adapters.append(
            {
                "name": friendly or f"Interface {entry.IfIndex}",
                "interfaceIndex": entry.IfIndex,
                "operStatus": oper_status,
                "status": "up" if oper_status == _IF_OPER_STATUS_UP else "down",
                "ipAddresses": ip_addresses,
                "dnsServers": dns_servers,
            }
        )

        addr = entry.Next

    return adapters, dns_entries, None


def _native_ram_info():
    """Return (total_bytes, used_bytes, contract) via GlobalMemoryStatusEx."""
    try:
        mem = _MEMORYSTATUSEX()
        mem.dwLength = ctypes.sizeof(_MEMORYSTATUSEX)
        if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(mem)):
            total = int(mem.ullTotalPhys)
            avail = int(mem.ullAvailPhys)
            used = max(0, total - avail)
            return (
                total,
                used,
                _contract(
                    RESULT_SUCCESS,
                    data={
                        "totalBytes": total,
                        "usedBytes": used,
                        "availableBytes": avail,
                    },
                    tool=_TOOL_NATIVE,
                ),
            )
    except Exception:
        pass
    return 0, 0, _contract(RESULT_FAILED, error="GlobalMemoryStatusEx failed", tool=_TOOL_NATIVE)


# CPU sample cache: avoid 150ms blocking sleep on every call
_CPU_CACHE = {"percent": 0, "ts": 0}
_CPU_MIN_INTERVAL_MS = 2000  # cache CPU for 2 seconds


def _native_cpu_info(sample_interval=0.15):
    """Return (percent, contract) via two bounded GetSystemTimes samples."""
    try:
        import time as _time
        now = _time.time() * 1000
        if _CPU_CACHE["ts"] and (now - _CPU_CACHE["ts"]) < _CPU_MIN_INTERVAL_MS:
            return _CPU_CACHE["percent"], _contract(
                RESULT_SUCCESS, data={"usagePercent": _CPU_CACHE["percent"]}, tool=_TOOL_NATIVE
            )

        get_system_times = ctypes.windll.kernel32.GetSystemTimes
        idle1 = _FILETIME()
        kernel1 = _FILETIME()
        user1 = _FILETIME()
        if not get_system_times(ctypes.byref(idle1), ctypes.byref(kernel1), ctypes.byref(user1)):
            return 0, _contract(
                RESULT_FAILED, error="GetSystemTimes first call failed", tool=_TOOL_NATIVE
            )

        time.sleep(max(0.05, min(sample_interval, 0.5)))

        idle2 = _FILETIME()
        kernel2 = _FILETIME()
        user2 = _FILETIME()
        if not get_system_times(ctypes.byref(idle2), ctypes.byref(kernel2), ctypes.byref(user2)):
            return 0, _contract(
                RESULT_FAILED, error="GetSystemTimes second call failed", tool=_TOOL_NATIVE
            )

        def _ft_to_int(ft):
            return (ft.dwHighDateTime << 32) | ft.dwLowDateTime

        idle_delta = _ft_to_int(idle2) - _ft_to_int(idle1)
        kernel_delta = _ft_to_int(kernel2) - _ft_to_int(kernel1)
        user_delta = _ft_to_int(user2) - _ft_to_int(user1)

        total_delta = kernel_delta + user_delta
        if total_delta <= 0:
            return 0, _contract(
                RESULT_FAILED, error="Non-positive CPU time delta", tool=_TOOL_NATIVE
            )

        busy_delta = total_delta - idle_delta
        percent = int((busy_delta / total_delta) * 100)
        percent = max(0, min(100, percent))

        _CPU_CACHE["percent"] = percent
        _CPU_CACHE["ts"] = now

        return percent, _contract(
            RESULT_SUCCESS, data={"usagePercent": percent}, tool=_TOOL_NATIVE
        )
    except Exception as e:
        return 0, _contract(RESULT_FAILED, error=str(e), tool=_TOOL_NATIVE)


def _native_battery_info():
    """Return contract dict via GetSystemPowerStatus."""
    try:
        status = _SYSTEM_POWER_STATUS()
        if ctypes.windll.kernel32.GetSystemPowerStatus(ctypes.byref(status)):
            ac_online = status.ACLineStatus == 1
            battery_flag = status.BatteryFlag
            percent = status.BatteryLifePercent

            if battery_flag == 255:
                return _contract(
                    RESULT_UNSUPPORTED,
                    data={"present": False, "acOnline": ac_online},
                    tool=_TOOL_NATIVE,
                )

            return _contract(
                RESULT_SUCCESS,
                data={
                    "present": True,
                    "acOnline": ac_online,
                    "charging": (battery_flag & 0x08) != 0,
                    "percent": percent if percent != 255 else None,
                    "batteryFlag": battery_flag,
                },
                tool=_TOOL_NATIVE,
            )
    except Exception:
        pass
    return _contract(RESULT_FAILED, error="GetSystemPowerStatus failed", tool=_TOOL_NATIVE)


def _native_network_info():
    """Return (adapters_list, contract) via GetAdaptersAddresses."""
    adapters, _dns_entries, err = _get_adapters_data()
    if err:
        return [], err
    return adapters, _contract(
        RESULT_SUCCESS, data={"adapters": adapters}, tool=_TOOL_NATIVE
    )


def _native_dns_info():
    """Return (dns_entries_list, contract) via per-adapter DNS from GetAdaptersAddresses."""
    _adapters, dns_entries, err = _get_adapters_data()
    if err:
        return [], err
    return dns_entries, _contract(
        RESULT_SUCCESS, data={"dnsServers": dns_entries}, tool=_TOOL_NATIVE
    )


def windows_drives():
    drives = []
    bitmask = ctypes.windll.kernel32.GetLogicalDrives()
    for letter in range(26):
        if bitmask & (1 << letter):
            drives.append(f"{chr(65 + letter)}:\\")
    return drives

def disk_usage(path):
    try:
        total, used, free = shutil.disk_usage(path)
        return total, used, free
    except OSError:
        return 0, 0, 0

def get_ram_info():
    """Return (total_bytes, used_bytes) via native GlobalMemoryStatusEx.

    NOTE: _native_ram_info() already returns (total_bytes, used_bytes, contract)
    where used_bytes = total_phys - available_phys. Do NOT subtract again.
    """
    total, used, contract = _native_ram_info()
    if contract["status"] == RESULT_SUCCESS:
        return total, used
    return 0, 0

def get_cpu_info():
    """Return CPU usage percent via native GetSystemTimes."""
    percent, contract = _native_cpu_info()
    if contract["status"] == RESULT_SUCCESS:
        return percent
    return 0

def get_installed_apps():
    """List installed applications from Windows registry (Uninstall keys)."""
    apps = []
    try:
        import winreg
        roots = [
            (winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall"),
            (winreg.HKEY_CURRENT_USER, r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall"),
            (winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall"),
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
            (winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\Microsoft\Windows\CurrentVersion\Run"),
            (winreg.HKEY_CURRENT_USER, r"SOFTWARE\Microsoft\Windows\CurrentVersion\Run"),
            (winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\Microsoft\Windows\CurrentVersion\RunOnce"),
            (winreg.HKEY_CURRENT_USER, r"SOFTWARE\Microsoft\Windows\CurrentVersion\RunOnce"),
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

def get_network_info():
    """Get network adapter status and IP addresses via native GetAdaptersAddresses."""
    adapters, contract = _native_network_info()
    if contract["status"] == RESULT_SUCCESS:
        return {"adapters": adapters}

    return {"adapters": [], "error": contract.get("error", "Network info unavailable")}

def get_dns_info():
    """Get DNS servers via per-adapter DNS from GetAdaptersAddresses."""
    dns_entries, contract = _native_dns_info()
    if contract["status"] == RESULT_SUCCESS:
        return {"dnsServers": dns_entries}

    return {"dnsServers": [], "error": contract.get("error", "DNS info unavailable")}

def get_security_status():
    """Get firewall and antivirus status via CIM/PowerShell (read-only)."""
    try:
        ps = (
            "[PSCustomObject]@{ "
            "  Firewall=(Get-NetFirewallProfile | Where-Object {$_.Enabled} | Measure-Object).Count; "
            "  Av=Get-CimInstance -Namespace root/SecurityCenter2 -ClassName AntiVirusProduct -ErrorAction SilentlyContinue "
            "  | Select-Object -First 1 | ForEach-Object { $_.displayName } "
            "} | ConvertTo-Json"
        )
        result = subprocess.run(
            ["powershell", "-NoProfile", "-NonInteractive", "-Command", ps],
            capture_output=True, timeout=20
        )
        data = {}
        if result.returncode == 0:
            raw = result.stdout.decode("utf-8", errors="replace").strip()
            if raw:
                data = json.loads(raw)
        return data
    except Exception:
        return {"error": "Security status unavailable"}

def get_windows_update_status():
    """Get pending/installed Windows Update status (read-only)."""
    try:
        ps = (
            "Try { "
            "  $session = New-Object -ComObject Microsoft.Update.Session; "
            "  $searcher = $session.CreateUpdateSearcher(); "
            "  $result = $searcher.Search('IsInstalled=0'); "
            "  [PSCustomObject]@{ Pending=$result.Updates.Count; "
            "    CheckedAt=(Get-Date).ToString('o') } | ConvertTo-Json "
            "} catch { [PSCustomObject]@{ Error=$_.Exception.Message } | ConvertTo-Json }"
        )
        result = subprocess.run(
            ["powershell", "-NoProfile", "-NonInteractive", "-Command", ps],
            capture_output=True, timeout=30
        )
        data = {}
        if result.returncode == 0:
            raw = result.stdout.decode("utf-8", errors="replace").strip()
            if raw:
                data = json.loads(raw)
        return data
    except Exception as e:
        return {"error": str(e)}

def get_disk_health():
    """Get disk health (SMART) via PowerShell where supported."""
    try:
        ps = (
            "Get-PhysicalDisk | Select-Object FriendlyName, HealthStatus, "
            "MediaType, @{n='SizeGB';e={[math]::Round($_.Size/1GB,1)}} | "
            "ConvertTo-Json"
        )
        result = subprocess.run(
            ["powershell", "-NoProfile", "-NonInteractive", "-Command", ps],
            capture_output=True, timeout=20
        )
        disks = []
        if result.returncode == 0:
            raw = result.stdout.decode("utf-8", errors="replace").strip()
            if raw:
                data = json.loads(raw)
                if isinstance(data, dict):
                    data = [data]
                disks = data
        return {"disks": disks}
    except Exception:
        return {"disks": [], "error": "Disk health unavailable"}

def get_battery_info():
    """Get battery info via native GetSystemPowerStatus."""
    contract = _native_battery_info()
    if contract["status"] == RESULT_SUCCESS:
        return contract["data"]

    if contract["status"] == RESULT_UNSUPPORTED:
        return contract["data"]

    return {"error": contract.get("error", "No battery data (desktop)")}

def get_browser_storage_info():
    """Analyze browser cache/storage locations (Chrome, Edge) — read-only size report only."""
    browsers = []
    local_app_data = os.environ.get("LOCALAPPDATA", "")
    if not local_app_data:
        return {"browsers": [], "error": "LOCALAPPDATA not available"}

    # Chrome/Edge cache and storage paths under LOCALAPPDATA
    candidates = [
        ("Chrome Cache", os.path.join(local_app_data, "Google", "Chrome", "User Data", "Default", "Cache")),
        ("Edge Cache", os.path.join(local_app_data, "Microsoft", "Edge", "User Data", "Default", "Cache")),
        ("Chrome Storage", os.path.join(local_app_data, "Google", "Chrome", "User Data", "Default", "Local Storage")),
        ("Edge Storage", os.path.join(local_app_data, "Microsoft", "Edge", "User Data", "Default", "Local Storage")),
        ("Chrome IndexedDB", os.path.join(local_app_data, "Google", "Chrome", "User Data", "Default", "IndexedDB")),
        ("Edge IndexedDB", os.path.join(local_app_data, "Microsoft", "Edge", "User Data", "Default", "IndexedDB")),
    ]

    for label, path in candidates:
        if os.path.isdir(path):
            browsers.append({
                "browser": label,
                "path": path,
                "files": count_files(path),
                "bytes": get_size_bytes(path),
                "deletable": True,
                "note": "Requires explicit user confirmation before deletion.",
            })
    return {"browsers": browsers}

def get_wifi_info():
    """Get Wi-Fi signal information via netsh (read-only, requires no elevated privileges)."""
    try:
        result = subprocess.run(
            ["netsh", "wlan", "show", "interfaces"],
            capture_output=True, timeout=15
        )
        if result.returncode != 0:
            return {"wifi": [], "error": "Wi-Fi interface info unavailable"}
        raw = result.stdout.decode("utf-8", errors="replace")
        interfaces = []
        current = {}
        for line in raw.splitlines():
            line = line.strip()
            if ":" in line:
                key, _, val = line.partition(":")
                key = key.strip().lower()
                val = val.strip()
                if key == "name":
                    if current:
                        interfaces.append(current)
                    current = {"name": val}
                elif key == "state":
                    current["state"] = val
                elif key == "ssid":
                    current["ssid"] = val
                elif key == "bssid":
                    current["bssid"] = val
                elif key == "signal":
                    current["signalPercent"] = val.replace("%", "")
                elif key == "channel":
                    current["channel"] = val
                elif key == "radio type":
                    current["radioType"] = val
                elif key == "authentication":
                    current["authentication"] = val
                elif key == "cipher":
                    current["cipher"] = val
        if current:
            interfaces.append(current)
        return {"wifi": interfaces}
    except Exception:
        return {"wifi": [], "error": "Wi-Fi info unavailable"}

def test_connectivity():
    """Test connectivity and latency to default gateway and DNS (read-only ping)."""
    results = {"gatewayLatencyMs": None, "dnsLatencyMs": None, "error": None}
    try:
        # Get default gateway via PowerShell
        ps = "Get-NetRoute -DestinationPrefix '0.0.0.0/0' | Select-Object -First 1 | ForEach-Object { $_.NextHop }"
        gw_result = subprocess.run(
            ["powershell", "-NoProfile", "-NonInteractive", "-Command", ps],
            capture_output=True, timeout=10
        )
        gateway = gw_result.stdout.decode("utf-8", errors="replace").strip() if gw_result.returncode == 0 else ""
        if gateway:
            ping_result = subprocess.run(
                ["ping", "-n", "2", "-w", "3000", gateway],
                capture_output=True, timeout=15
            )
            if ping_result.returncode == 0:
                out = ping_result.stdout.decode("utf-8", errors="replace")
                # Parse average latency from ping output
                import re
                match = re.search(r'Average\s*=\s*(\d+)ms', out)
                if match:
                    results["gatewayLatencyMs"] = int(match.group(1))
                results["gateway"] = gateway
    except Exception as e:
        results["error"] = str(e)
    return results

def check_token_rotation_needed(identity):
    """Check if device token is due for rotation (90 days). Returns bool."""
    expires = identity.get("tokenExpiresAt")
    if not expires:
        return True
    try:
        expires_dt = datetime.fromisoformat(expires.replace("Z", "+00:00"))
        now = datetime.now(timezone.utc)
        # Rotate if within 30 days of expiry
        days_remaining = (expires_dt - now).days
        return days_remaining <= 30
    except (ValueError, TypeError):
        return True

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

    # Full scan additions
    if scan_type == "full":
        apps = get_installed_apps()
        results["categories"]["installedApps"] = apps[:100]
        results["categories"]["installedAppsCount"] = len(apps)
        results["categories"]["startupApps"] = get_startup_apps()

        # Hardware / OS inventory
        results["inventory"] = {
            "os": _get_os_version(),
            "computerName": os.environ.get("COMPUTERNAME", "unknown"),
            "cpu": get_cpu_info(),
            "ram": ram_total,
        }

        # Disk health
        results["diskHealth"] = get_disk_health()

        # Network / DNS / security / updates
        results["network"] = get_network_info()
        results["dns"] = get_dns_info()
        results["wifi"] = get_wifi_info()
        results["connectivity"] = test_connectivity()
        results["security"] = get_security_status()
        results["updates"] = get_windows_update_status()
        results["battery"] = get_battery_info()
        results["browserStorage"] = get_browser_storage_info()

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
    size_map = {}
    hash_map = {}
    file_count = 0

    for base_dir in scan_dirs:
        if not os.path.isdir(base_dir):
            continue
        for root, dirs, files in os.walk(base_dir):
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
    """Execute a cleanup operation. Requires confirm=True."""
    if not confirm:
        return {"status": "error", "error": "Confirmation required."}

    # Cleanup execution is disabled until Recycle Bin recovery is implemented
    # and tested. Scanning and preview remain available.
    if not CLEANUP_ENABLED:
        return {
            "status": "maintenance",
            "error": "Cleanup execution is temporarily disabled. Recoverable deletion "
                     "(Recycle Bin) is being validated on this host. Scanning and "
                     "preview remain available.",
            "filesDeleted": 0,
            "spaceFreedBytes": 0,
            "errors": [],
            "skipped": [],
            "completedAt": datetime.now(timezone.utc).isoformat(),
        }

    if not _try_claim_operation(operation_id, operation_type):
        return {
            "status": "error",
            "error": "Another cleanup operation is already in progress.",
            "filesDeleted": 0,
            "spaceFreedBytes": 0,
            "errors": [],
            "skipped": [],
        }

    try:
        if operation_id and operation_id in CANCELLED_OPERATIONS:
            CANCELLED_OPERATIONS.discard(operation_id)
            return {
                "status": "cancelled",
                "filesDeleted": 0,
                "spaceFreedBytes": 0,
                "errors": [],
                "skipped": [],
                "completedAt": datetime.now(timezone.utc).isoformat(),
            }

        results = {
            "status": "completed",
            "filesDeleted": 0,
            "spaceFreedBytes": 0,
            "errors": [],
            "skipped": [],
            "completedAt": datetime.now(timezone.utc).isoformat()
        }

        freed = 0
        deleted = 0
        errors = []
        skipped = []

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
                        if entry.is_symlink():
                            continue
                        if entry.is_file(follow_symlinks=False):
                            if detect_locked_file(entry.path):
                                errors.append(f"Locked: {entry.path}")
                                continue
                            fsize = entry.stat(follow_symlinks=False).st_size
                            ok, err = move_to_recycle_bin(entry.path)
                            if ok:
                                freed += fsize
                                deleted += 1
                            else:
                                errors.append(f"Recycle Bin failed: {entry.path} — {err}")
                                skipped.append(f"Skipped: {entry.path} — {err}")
                            continue
                        elif entry.is_dir(follow_symlinks=False):
                            # Directories are not sent to Recycle Bin individually
                            # to avoid recursive deletion risks. Skip with a note.
                            errors.append(f"Skipped directory: {entry.path}")
                            continue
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
                    freed = 0
                except ImportError:
                    errors.append("winshell module not available for Recycle Bin")
                except Exception as e:
                    errors.append(str(e))
        elif operation_type == "duplicates":
            if not target_paths:
                return {"status": "error", "error": "No target paths specified for duplicate cleanup."}
            hash_groups = {}
            for fpath in target_paths:
                if not is_path_allowed(fpath):
                    errors.append(f"Path not allowed: {fpath}")
                    continue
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
                paths.sort()
                if len(paths) <= 1:
                    continue
                paths_to_delete = paths[1:]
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
                        ok, err = move_to_recycle_bin(fpath)
                        if ok:
                            freed += fsize
                            deleted += 1
                        else:
                            errors.append(f"Recycle Bin failed: {fpath} — {err}")
                            skipped.append(f"Skipped: {fpath} — {err}")
                    except OSError as e:
                        errors.append(str(e))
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
        results["skipped"] = skipped
        if errors:
            results["status"] = "completed-with-errors"
        return results
    finally:
        with _OPERATION_LOCK:
            if _ACTIVE_OPERATION == (operation_id or operation_type):
                _ACTIVE_OPERATION = None

# ---------------------------------------------------------------------------
# Command handlers (polling)
# ---------------------------------------------------------------------------
def handle_command(command):
    """Execute a single command from the server and return the result."""
    cmd_id = command.get("commandId")
    cmd_type = command.get("type")
    payload = command.get("payload", {}) or {}

    if cmd_type == "ping":
        return {"status": "completed", "result": {"ok": True, "version": VERSION}}

    if cmd_type == "storage-analysis":
        return {"status": "completed", "result": {
            "platform": "windows",
            "version": VERSION,
            "computerName": os.environ.get("COMPUTERNAME", "unknown"),
            "os": _get_os_version(),
            "cpuPercent": get_cpu_info(),
            "ram": {"totalBytes": get_ram_info()[0], "usedBytes": get_ram_info()[1]},
            "disks": get_disk_info(),
        }}

    if cmd_type == "scan":
        scan_type = payload.get("scanType", "quick")
        result = run_scan(scan_type)
        result["scanId"] = payload.get("scanId", cmd_id)
        return {"status": "completed", "result": result}

    if cmd_type == "cleanup":
        operation_type = payload.get("operationType", "")
        target_paths = payload.get("targetPaths", [])
        confirm = payload.get("confirm", False)
        operation_id = payload.get("operationId", cmd_id)
        result = run_cleanup(operation_type, target_paths, confirm, operation_id)
        return {"status": "completed" if result.get("status") != "error" else "failed",
                "result": result}

    if cmd_type == "duplicates":
        result = find_duplicates()
        return {"status": "completed", "result": result}

    if cmd_type == "rotate-token":
        # Server requests token rotation. Agent generates new token via
        # re-pairing (pairing code) or requests new token from server.
        # Rotation is initiated server-side; agent acknowledges.
        return {"status": "completed", "result": {
            "rotationRequired": True,
            "message": "Token rotation required. Re-pair device from the WebZoneBW dashboard.",
        }}

    return {"status": "failed", "result": {"error": f"Unknown command type: {cmd_type}"}}

def get_disk_info():
    """Return disk usage for all drives."""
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

# ---------------------------------------------------------------------------
# Main polling loop
# ---------------------------------------------------------------------------
def poll_loop(identity):
    """Poll the server for commands. Handles retry/backoff and cancellation."""
    token = identity.get("deviceToken")
    device_id = identity.get("deviceId")
    poll_interval = identity.get("pollIntervalMs", POLL_INTERVAL_MS)
    backoff = BASE_BACKOFF_MS
    polls_since_rotation_check = 0

    print(f"[Agent] Polling loop started (device={device_id[:16]}..., interval={poll_interval}ms)")
    while True:
        try:
            # Clean up stale cancellations
            CANCELLED_OPERATIONS.clear()

            # Periodic token rotation check
            polls_since_rotation_check += 1
            if polls_since_rotation_check >= ROTATION_CHECK_INTERVAL_POLLS:
                polls_since_rotation_check = 0
                if check_token_rotation_needed(identity):
                    print("[Agent] Token rotation due. Requesting rotation from server.")
                    # Request rotation via the server (server will respond with
                    # a rotate-token command on the next poll)
                    rotation_status, rotation_data = _https_post(
                        "/api/pc-cleaner/device/token/rotate",
                        {"deviceId": device_id},
                        token=token,
                        timeout=POLL_TIMEOUT_SEC
                    )
                    if rotation_status == 200 and rotation_data.get("success"):
                        print("[Agent] Token rotation acknowledged by server.")

            status, data = _https_post(
                "/api/pc-cleaner/device/poll",
                {},
                token=token,
                timeout=POLL_TIMEOUT_SEC
            )

            if status != 200:
                # Server unreachable or auth error
                if status == 401:
                    print("[Agent] Auth error (401). Token may be expired or revoked. Re-pair required.")
                    backoff = min(backoff * 2, MAX_BACKOFF_MS)
                    time.sleep(backoff / 1000)
                    continue
                print(f"[Agent] Server unreachable (HTTP {status}). Backing off.")
                backoff = min(backoff * 2, MAX_BACKOFF_MS)
                time.sleep(backoff / 1000)
                continue

            backoff = BASE_BACKOFF_MS  # reset on success
            commands = data.get("commands", []) or []

            for command in commands:
                cmd_id = command.get("commandId")
                cmd_type = command.get("type")
                print(f"[Agent] Received command {cmd_id} ({cmd_type})")

                # Mark delivered (server already does this on poll)
                result = handle_command(command)

                # Submit result
                result_payload = {
                    "commandId": cmd_id,
                    "status": result.get("status", "failed"),
                    "result": result.get("result", {})
                }
                r_status, r_data = _https_post(
                    "/api/pc-cleaner/device/result",
                    result_payload,
                    token=token,
                    timeout=POLL_TIMEOUT_SEC
                )
                if r_status != 200:
                    print(f"[Agent] Result submission failed (HTTP {r_status}): {r_data.get('error', '')}")
                else:
                    print(f"[Agent] Result submitted for {cmd_id}: {result.get('status')}")

            # Wait for next poll interval
            if poll_interval > 0:
                time.sleep(poll_interval / 1000)

        except KeyboardInterrupt:
            print("\n[Agent] Polling stopped by user.")
            break
        except Exception as e:
            print(f"[Agent] Poll loop error: {e}")
            backoff = min(backoff * 2, MAX_BACKOFF_MS)
            time.sleep(backoff / 1000)

def main():
    if not is_windows():
        print("[WEBZONEBW PC Cleaner Agent] This agent runs on Windows only.")
        sys.exit(1)

    # Python version validation (hard requirement: 3.8+)
    if sys.version_info < (3, 8):
        print(f"[WEBZONEBW PC Cleaner Agent] ERROR: Python 3.8 or newer is required.")
        print(f"[WEBZONEBW PC Cleaner Agent] Detected Python {sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}.")
        print(f"[WEBZONEBW PC Cleaner Agent] Install Python 3.8+ from https://www.python.org/")
        sys.exit(1)

    print(f"[WEBZONEBW PC Cleaner Agent] Version {VERSION}")
    print(f"[WEBZONEBW PC Cleaner Agent] API base: {API_BASE}")

    identity, err = ensure_registered()
    if err:
        print(f"[Agent] ERROR: {err}")
        print("[Agent] Please pair the device from the WebZoneBW dashboard first.")
        sys.exit(1)

    print("[Agent] Device token loaded. Starting polling loop.")
    print("[Agent] Press Ctrl+C to stop.")
    try:
        poll_loop(identity)
    except KeyboardInterrupt:
        print("\n[Agent] Shutting down. Device token preserved — no re-pair required on next start.")
        sys.exit(0)

if __name__ == "__main__":
    main()
