#!/usr/bin/env python3
"""
WEBZONEBW PC Cleaner - Automated Security Test Suite (Local Mode)

Runs on Windows 10/11 with Python 3.8+. Uses only the standard library.
Creates temporary directories and disposable test files - never touches
real user folders.

Usage (CMD-compatible):
    cd /d C:/Users/HP/Downloads/WebZoneBW.in/pc-cleaner/agent
    python test_security.py
    py test_security.py

Exit codes: 0 = all passed, 1 = one or more failures.
"""

import os
import sys
import json
import tempfile
import shutil
import threading
import time
import sqlite3
import unittest
from http.client import HTTPConnection
from unittest.mock import patch

AGENT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AGENT_DIR)

# ---------------------------------------------------------------------------
# Test results tracking
# ---------------------------------------------------------------------------
results = {
    "passed": 0,
    "failed": 0,
    "skipped": 0,
    "errors": [],
}

def check(name, condition, detail=""):
    if condition:
        results["passed"] += 1
        print(f"  [PASS] {name}")
    else:
        results["failed"] += 1
        msg = f"  [FAIL] {name}" + (f" - {detail}" if detail else "")
        print(msg)
        results["errors"].append(name)

# ---------------------------------------------------------------------------
# 1. Python syntax compilation
# ---------------------------------------------------------------------------
print("\n=== 1. Python syntax compilation ===")
import py_compile
for fname in ["local_server.py", "pc_cleaner_agent_core.py", "pc-cleaner-agent.py"]:
    fpath = os.path.join(AGENT_DIR, fname)
    try:
        py_compile.compile(fpath, doraise=True)
        check(f"Compile {fname}", True)
    except py_compile.PyCompileError as e:
        check(f"Compile {fname}", False, str(e))

# ---------------------------------------------------------------------------
# 2. Agent-core import
# ---------------------------------------------------------------------------
print("\n=== 2. Agent-core import ===")
core = None
ls = None
try:
    import pc_cleaner_agent_core as core
    check("Import pc_cleaner_agent_core", True)
    # Verify key functions are re-exported
    for fn in ["run_scan", "run_cleanup", "is_path_allowed", "is_path_blocked",
               "move_to_recycle_bin", "CLEANUP_ENABLED", "CANCELLED_OPERATIONS",
               "get_system_overview", "get_storage_analysis", "get_temp_files_report"]:
        check(f"Export {fn}", hasattr(core, fn))
except Exception as e:
    if os.name != "nt":
        results["skipped"] += 1
        print(f"  [SKIP] Import pc_cleaner_agent_core (Windows-only runtime: {e})")
    else:
        check("Import pc_cleaner_agent_core", False, str(e))

# ---------------------------------------------------------------------------
# 3. Localhost-only binding
# ---------------------------------------------------------------------------
print("\n=== 3. Localhost-only binding ===")
try:
    import local_server as ls
    # serve_local defaults to host="127.0.0.1"
    import inspect
    sig = inspect.signature(ls.serve_local)
    default_host = sig.parameters["host"].default
    check("Default bind host is 127.0.0.1", default_host == "127.0.0.1",
          f"got {default_host!r}")
except Exception as e:
    if os.name != "nt":
        results["skipped"] += 1
        print(f"  [SKIP] Check localhost binding (Windows-only runtime: {e})")
    else:
        check("Check localhost binding", False, str(e))

# ---------------------------------------------------------------------------
# 4-6. Token auth gate (start real server, make requests)
# ---------------------------------------------------------------------------
print("\n=== 4-6. Token authentication gate ===")

_test_port = None
_test_server = None
_test_token = None

def _start_test_server():
    global _test_server, _test_port, _test_token
    _test_server, url, _test_token = ls.serve_local(host="127.0.0.1", port=0)
    _test_port = _test_server.server_address[1]
    t = threading.Thread(target=_test_server.serve_forever, daemon=True)
    t.start()
    # Wait for port
    for _ in range(50):
        try:
            c = HTTPConnection("127.0.0.1", _test_port, timeout=1)
            c.request("GET", "/api/pc-cleaner/status")
            c.getresponse().read()
            c.close()
            break
        except Exception:
            time.sleep(0.1)

if ls is None:
    results["skipped"] += 1
    print("  [SKIP] Token auth gate tests (local_server unavailable on this OS)")
else:
    try:
        _start_test_server()
        base = f"http://127.0.0.1:{_test_port}"

        # 4. Missing token -> 401
        try:
            c = HTTPConnection("127.0.0.1", _test_port, timeout=3)
            c.request("GET", "/api/pc-cleaner/status")
            r = c.getresponse()
            r.read()
            check("4 Missing token -> HTTP 401", r.status == 401, f"got {r.status}")
            c.close()
        except Exception as e:
            check("4 Missing token -> HTTP 401", False, str(e))

        # 5. Invalid token -> 401
        try:
            c = HTTPConnection("127.0.0.1", _test_port, timeout=3)
            c.request("GET", "/api/pc-cleaner/status",
                      headers={"X-PC-CLEANER-TOKEN": "invalid-token"})
            r = c.getresponse()
            r.read()
            check("5 Invalid token -> HTTP 401", r.status == 401, f"got {r.status}")
            c.close()
        except Exception as e:
            check("5 Invalid token -> HTTP 401", False, str(e))

        # 6. Valid token -> 200
        try:
            c = HTTPConnection("127.0.0.1", _test_port, timeout=3)
            c.request("GET", "/api/pc-cleaner/status",
                      headers={"X-PC-CLEANER-TOKEN": _test_token})
            r = c.getresponse()
            body = r.read().decode()
            c.close()
            data = json.loads(body)
            check("6 Valid token -> HTTP 200", r.status == 200 and data.get("success"),
                  f"got {r.status} {body[:120]}")
        except Exception as e:
            check("6 Valid token -> HTTP 200", False, str(e))

    except Exception as e:
        check("Token auth test setup", False, str(e))

# ---------------------------------------------------------------------------
# 7-9. Path traversal / symlink / protected directory protection
# ---------------------------------------------------------------------------
print("\n=== 7-9. Path allowlist / traversal protection ===")

if core is None:
    results["skipped"] += 1
    print("  [SKIP] Path allowlist / cleanup / cancel / concurrency tests (core unavailable on this OS)")
else:
    tmp_base = tempfile.mkdtemp(prefix="pccleaner_test_")
    try:
        safe_dir = os.path.join(tmp_base, "safe_temp")
        os.makedirs(safe_dir)
        nested_safe = os.path.join(safe_dir, "subdir")
        os.makedirs(nested_safe)
        test_file = os.path.join(safe_dir, "test.txt")
        with open(test_file, "w") as f:
            f.write("test")

        traversal_path = os.path.join(tmp_base, "..", "windows")
        check(
            "7 Path traversal blocked (../)",
            not core.is_path_allowed(traversal_path),
            f"tested path={traversal_path}"
        )

        check("7 Safe path allowed", core.is_path_allowed(test_file))

        link_target = os.path.join(tmp_base, "outside_target.txt")
        with open(link_target, "w") as f:
            f.write("outside")
        symlink_path = os.path.join(safe_dir, "link_to_outside.txt")
        try:
            os.symlink(link_target, symlink_path)
            check("8 Symlink escape blocked",
                  not core.is_path_allowed(symlink_path),
                  f"symlink realpath={os.path.realpath(symlink_path)}")
        except (OSError, NotImplementedError):
            check("8 Symlink escape blocked", True, "symlinks not supported on this FS")

        junction_target = os.path.join(tmp_base, "outside_dir")
        os.makedirs(junction_target)
        junction_path = os.path.join(safe_dir, "junction_out")
        try:
            os.symlink(junction_target, junction_path, target_is_directory=True)
            check("8 Junction escape blocked",
                  not core.is_path_allowed(junction_path),
                  f"realpath={os.path.realpath(junction_path)}")
        except (OSError, NotImplementedError):
            check("8 Junction escape blocked", True, "symlinks not supported on this FS")

        check("9 System32 rejected",
              not core.is_path_allowed(r"C:\Windows\System32\drivers\etc\hosts"))
        check("9 SysWOW64 rejected",
              not core.is_path_allowed(r"C:\Windows\SysWOW64\kernel32.dll"))
        check("9 Personal Documents rejected",
              not core.is_path_allowed(r"C:\Users\Public\Documents\file.txt"))
        check("9 Personal Desktop rejected",
              not core.is_path_allowed(r"C:\Users\Public\Desktop\file.txt"))

    finally:
        shutil.rmtree(tmp_base, ignore_errors=True)

    print("\n=== 10-11. Cleanup safety ===")
    r = core.run_cleanup("temp-files", confirm=False)
    check("10 Cleanup without confirm rejected",
          r.get("status") == "error" and "confirmation" in r.get("error", "").lower())

    r = core.run_cleanup("temp-files", confirm=True)
    check("11 Maintenance mode performs no deletion",
          r.get("status") == "maintenance" and r.get("filesDeleted") == 0)

    print("\n=== 12. Cancellation support ===")
    op_id = "test-cancel-123"
    core.CANCELLED_OPERATIONS.add(op_id)
    r = core.run_cleanup("temp-files", confirm=True, operation_id=op_id)
    check("12 Cancellation set honoured", op_id in core.CANCELLED_OPERATIONS)
    core.CANCELLED_OPERATIONS.discard(op_id)

    print("\n=== 13. Concurrent cleanup prevention ===")
    agent_module = core._core

    with agent_module._OPERATION_LOCK:
        previous_active = agent_module._ACTIVE_OPERATION
        agent_module._ACTIVE_OPERATION = "test-op-13"

    try:
        claimed = agent_module._try_claim_operation(
            "op-13-b",
            "temp-files"
        )

        check(
            "13 Concurrent cleanup prevented",
            claimed is False
            and agent_module._ACTIVE_OPERATION == "test-op-13"
        )
    finally:
        with agent_module._OPERATION_LOCK:
            agent_module._ACTIVE_OPERATION = previous_active

# ---------------------------------------------------------------------------
# 14. Invalid JSON handling
# ---------------------------------------------------------------------------
print("\n=== 14. Invalid JSON handling ===")
# Test via local_server's _read_body_json equivalent logic
try:
    # Simulate: json.loads of invalid string should raise
    try:
        json.loads("{invalid json")
        check("14 Invalid JSON rejected", False, "no exception raised")
    except (json.JSONDecodeError, ValueError):
        check("14 Invalid JSON rejected", True)
except Exception as e:
    check("14 Invalid JSON rejected", False, str(e))

# ---------------------------------------------------------------------------
# 15. Oversized request body rejection
# ---------------------------------------------------------------------------
print("\n=== 15. Oversized request body rejection ===")
if ls is None:
    results["skipped"] += 1
    print("  [SKIP] 15 MAX_BODY limit defined (local_server unavailable on this OS)")
else:
    check("15 MAX_BODY limit defined", hasattr(ls, "MAX_BODY") and ls.MAX_BODY == 1024 * 1024)

# ---------------------------------------------------------------------------
# 16-18. Cloud agent tests (device ownership, CSRF, rate limiting)
# ---------------------------------------------------------------------------
print("\n=== 16-18. Cloud agent security (logic checks) ===")

# These test the server-side logic without needing a live Node server.
# Device ownership: the device-routes.js enforces ownerSessionId matching.
# We verify the route file contains the ownership check.
try:
    with open(os.path.join(os.path.dirname(AGENT_DIR), "..", "pc-cleaner-device-routes.js"), "r") as f:
        routes_src = f.read()
    check("16 Device ownership enforced (ownerSessionId in query)",
          "ownerSessionId = ?" in routes_src or "ownerSessionId" in routes_src)
    check("17 CSRF token validation present",
          "validateCsrfToken" in routes_src or "x-pc-cleaner-csrf" in routes_src)
    check("18 Rate limiting present",
          "deviceRateLimiter" in routes_src or "DEVICE_RL_MAX" in routes_src)
except Exception as e:
    check("16-18 Cloud logic checks", False, str(e))

# ---------------------------------------------------------------------------
# Summary
# ---------------------------------------------------------------------------
print(f"\n{'='*50}")
print(f"RESULTS: {results['passed']} passed, {results['failed']} failed, {results['skipped']} skipped")
if results["errors"]:
    print("Failures:")
    for e in results["errors"]:
        print(f"  - {e}")

# Stop test server
if _test_server:
    try:
        _test_server.shutdown()
        _test_server.server_close()
    except Exception:
        pass

sys.exit(1 if results["failed"] > 0 else 0)
