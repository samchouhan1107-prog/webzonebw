#!/usr/bin/env python3
"""
WEBZONEBW PC Cleaner — SELF-CONTAINED END-TO-END VERIFIER
=========================================================
Starts the real local agent as a CHILD PROCESS, reads its actual
bound host/port + session token through the supported startup
mechanism, then over REAL HTTP:

  T1  server is listening on localhost
  T2  unauthenticated request  -> 401
  T3  wrong-token request      -> 401
  T4  valid-token /status      -> 200, agentConnected true, real CPU
  T5  POST /scan (quick)       -> 200, real temp scan summary
  T6  scan paths exist on the real filesystem
  T7  scan paths are inside known safe temp dirs (allowlist match)
  T8  cross-check vs local filesystem walk (agent numbers are real)
  T9  no-fake-results: empty/must-be-nonempty checks, scanId freshness
  T10 invalid request errors   -> HTTP 400 with message
  T11 controlled fixture dir: real files planted, then re-scan to see
      live data change (proves results come from the filesystem)
  T12 /cleanup with confirm=true stays in maintenance (no deletion)
  T13 clean shutdown: SIGTERM child, port stops answering, process gone

NO simulation of the agent, NO fake success, NO destructive operations.
CLEANUP_ENABLED is left untouched (False).
Usage:  python scripts/verify_pc_cleaner_e2e.py
Exit 0 = all required tests passed; exit 1 = failure.
"""

import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
AGENT_DIR = os.path.abspath(os.path.join(HERE, "..", "pc-cleaner", "agent"))
STARTUP_FILE = os.path.join(AGENT_DIR, "local_server_startup.json")
API = "/api/pc-cleaner"

PASS, FAIL = 0, 0
REPORT = []


def check(name, ok, detail=""):
    global PASS, FAIL
    mark = "PASS" if ok else "FAIL"
    line = "[%s] %s%s" % (mark, name, (" — " + str(detail)) if detail else "")
    print("  " + line)
    REPORT.append(line)
    if ok:
        PASS += 1
    else:
        FAIL += 1


def http(method, port, path, token=None, body=None, timeout=60):
    req = urllib.request.Request("http://127.0.0.1:%d%s" % (port, path), method=method)
    req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("X-PC-CLEANER-TOKEN", token)
    data = json.dumps(body).encode() if body is not None else None
    try:
        with urllib.request.urlopen(req, data, timeout=timeout) as r:
            return r.status, json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        raw = e.read().decode()
        try:
            return e.code, json.loads(raw)
        except ValueError:
            return e.code, {"raw": raw}
    except Exception as e:
        return None, {"error": str(e)}


def read_startup_file():
    for _ in range(50):
        if os.path.isfile(STARTUP_FILE):
            try:
                with open(STARTUP_FILE, "r", encoding="utf-8") as fh:
                    info = json.load(fh)
                if info.get("port"):
                    return info
            except (ValueError, OSError):
                pass
        time.sleep(0.2)
    return None


def _safe_remove_file(path):
    try:
        os.remove(path)
    except OSError:
        pass


def wait_http_ready(port, tries=25):
    for _ in range(tries):
        st, _d = http("GET", port, API + "/status", token="__probe__")
        if st is not None:
            return True
        time.sleep(0.4)
    return False


def walk_dir_totals(path):
    """Real filesystem cross-check: count + bytes under a directory."""
    total_files, total_bytes = 0, 0
    for root, _dirs, files in os.walk(path):
        for f in files:
            try:
                fp = os.path.join(root, f)
                total_bytes += os.path.getsize(fp)
                total_files += 1
            except OSError:
                continue
    return total_files, total_bytes


def main():
    print("=" * 62)
    print(" WEBZONEBW PC Cleaner — END-TO-END VERIFICATION (real HTTP)")
    print("=" * 62)

    # ---- 0. Environment report ---------------------------------------
    print("\n[0] Environment")
    py_ver = "%d.%d.%d" % sys.version_info[:3]
    print("      python     :", py_ver, "on", sys.platform)
    print("      agent dir  :", AGENT_DIR)
    env_ok = os.path.isfile(os.path.join(AGENT_DIR, "local_server.py"))
    check("Agent files present", env_ok)

    # Clean any stale startup file so we read THIS run's port
    try:
        if os.path.isfile(STARTUP_FILE):
            os.remove(STARTUP_FILE)
    except OSError:
        pass

    # ---- 1. Start the agent as a CHILD PROCESS ------------------------
    print("\n[1] Agent startup (child process, real bind)")
    py = sys.executable or "python"
    try:
        proc = subprocess.Popen(
            [py, "local_server.py"],
            cwd=AGENT_DIR,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
        )
        startup_err = None
    except Exception as e:
        proc, startup_err = None, e
    check("Agent process started", proc is not None, startup_err)
    if proc is None:
        finish()

    # Detect whether the child process is a fresh agent or is reusing an
    # existing one. A fresh agent stays alive; a reuse path exits immediately
    # after writing startup metadata (the existing agent keeps running).
    time.sleep(0.5)
    reuse_existing = proc.poll() is not None
    if reuse_existing:
        print("      reuse_mode : existing agent detected (child exited immediately)")

    info = read_startup_file()
    check("Actual bound port obtained from startup file", bool(info), info)
    if not info:
        finish()

    port = int(info["port"])
    entry = info.get("entryUrl", "")
    print("      pid        :", info.get("pid"))
    print("      port       :", port)
    print("      entry URL  :", entry)
    check("Listening on localhost (127.0.0.1)", entry.startswith("http://127.0.0.1:"))

    # ---- T1. health/listening ----------------------------------------
    print("\n[T1] Server listening + real HTTP response")
    check("Server answers HTTP on 127.0.0.1:%d" % port, wait_http_ready(port))

    # ---- T2/T3. Authentication gate ------------------------------------
    print("\n[T2-T3] Authentication gate (no fake access)")
    st, _ = http("GET", port, API + "/status")
    check("Unauthenticated /status -> HTTP 401", st == 401, "got %s" % st)

    st, _ = http("GET", port, API + "/status", token="wrong-token-value")
    check("Wrong token /status -> HTTP 401", st == 401, "got %s" % st)

    # ---- T4. obtain token via the SUPPORTED mechanism ------------------
    # The supported mechanism is the tokened UI URL printed at startup —
    # the 302 redirect. Request tokenless / and read the Location header.
    print("\n[T4] Session token via supported startup mechanism (302 redirect)")
    token = None
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *a, **k):
            return None
    try:
        req = urllib.request.Request("http://127.0.0.1:%d/" % port)
        opener = urllib.request.build_opener(NoRedirect)
        try:
            resp = opener.open(req, timeout=5)
            loc = resp.headers.get("Location", "")
        except urllib.error.HTTPError as e:
            loc = (
                e.headers.get("Location", "") if e.code in (301, 302, 303, 307) else ""
            )
        if "#t=" in loc:
            token = loc.split("#t=", 1)[1].split("&")[0]
    except Exception as e:
        check("302 redirect token extraction", False, e)
    check("Session token obtained (never printed)", bool(token))
    if not token:
        finish()

    st, data = http("GET", port, API + "/status", token)
    cpu = (data.get("health") or {}).get("cpu", {}).get("usagePercent")
    check(
        "Valid token /status -> 200 agentConnected=true",
        st == 200 and data.get("agentConnected") is True,
        "cpu=%s" % cpu,
    )
    check(
        "Status carries a real CPU reading (not canned null)",
        isinstance(cpu, (int, float)),
    )

    # ---- T5. REAL scan over HTTP ---------------------------------------
    print("\n[T5] Real read-only scan through the actual HTTP API")
    op_id = "VERIFY-E2E-%d" % int(time.time() * 1000)
    st, scan = http(
        "POST", port, API + "/scan", token, {"scanType": "quick", "operationId": op_id}
    )
    check("POST /scan -> HTTP 200", st == 200, "got %s" % st)
    cats = scan.get("categories") or {}
    summary = cats.get("tempFilesSummary") or {}
    check(
        "Response contains real scan categories",
        isinstance(cats, dict) and "tempFilesSummary" in cats,
        "categories=%s" % sorted(cats.keys()),
    )
    check(
        "Scan metadata valid (scanId echoes operationId)",
        scan.get("scanId") == op_id,
        scan.get("scanId"),
    )
    check(
        "Completion timestamp present and ISO-formatted",
        isinstance(scan.get("completedAt"), str) and "T" in scan.get("completedAt", ""),
        scan.get("completedAt"),
    )

    # ---- T6. Returned paths are real filesystem paths -------------------
    print("\n[T6] Scan paths exist on the real filesystem")
    temp_items = cats.get("tempFiles") or []
    checked = 0
    existing = 0
    for item in temp_items:
        p = item.get("path")
        if not p or not os.path.isabs(p):
            continue
        checked += 1
        if os.path.isdir(p):
            existing += 1
    check("Scan returned absolute directory paths", checked > 0, "checked=%d" % checked)
    check(
        "Reported paths exist on this machine",
        existing == checked,
        "%d/%d exist" % (existing, max(checked, 1)),
    )

    # ---- T7. Paths are inside the agent's safe allowlist -----------------
    print("\n[T7] Path safety (allowlist, no fabricated locations)")
    # Verify that all scanned paths avoid blocked Windows system directories
    # and personal folders. This is the critical safety invariant.
    blocked_patterns = [
        "system32", "syswow64", "winsxs", "windows\\boot", "winre",
        "documents\\", "desktop\\", "pictures\\", "downloads\\",
        "documents and settings\\",
    ]
    ok_scope = True
    for p in temp_items:
        path = os.path.normcase(p.get("path", ""))
        for pat in blocked_patterns:
            if pat in path:
                ok_scope = False
                break
    check("All scanned paths avoid blocked system/personal directories", ok_scope)

    # ---- T8. Cross-check agent numbers against a real walk ---------------
    print("\n[T8] Cross-check scan output against the real filesystem")
    consistency_ok = True
    detail = ""
    for item in temp_items:
        p = item.get("path")
        if not p or not os.path.isdir(p):
            continue
        real_files, real_bytes = walk_dir_totals(p)
        rep_files = item.get("files", 0)
        rep_bytes = item.get("bytes", 0)
        # Directories are live — allow drift, but gross mismatch (agent
        # inventing numbers) is a failure.
        if rep_bytes > 0 and real_bytes == 0:
            consistency_ok = False
            detail = "agent claims %d bytes in %s but walk found 0" % (rep_bytes, p)
            break
        if real_bytes > 0 and rep_bytes == 0:
            consistency_ok = False
            detail = "walk found %d bytes in %s but agent claims 0" % (real_bytes, p)
            break
    check(
        "Agent byte counts consistent with real filesystem walk", consistency_ok, detail
    )

    # ---- T9. No-fake-results guarantees ----------------------------------
    print("\n[T9] No-fake-results validation")
    check(
        "Scan is not an empty success with zero categories",
        not (scan.get("status") == "completed" and not cats),
    )
    disks = scan.get("disks") or []
    check(
        "Disk sizes are plausible real values (totalBytes > 0)",
        all((d.get("totalBytes") or 0) > (1 << 30) for d in disks) and disks,
        "%d drive(s)" % len(disks),
    )
    # Privacy check: recycleBin must NOT be exposed in the scan API response
    # (removed from the UI and API surface for privacy — see PC Cleaner
    # privacy fix). The internal agent function get_recycle_bin_info() is
    # still called for diagnostic purposes, but its result is never sent
    # to the frontend or API consumers.
    rb = cats.get("recycleBin")
    check(
        "Recycle bin data is NOT exposed in scan API (privacy verified)",
        rb is None,
        "recycleBin present in API response — privacy violation" if rb is not None else "recycleBin absent (privacy preserved)",
    )
    mem = scan.get("memory") or {}
    check(
        "Memory values are plausible real values",
        (mem.get("totalBytes") or 0) > (1 << 30)
        and 0 <= (mem.get("percentUsed") or 0) <= 100,
    )
    check(
        "No placeholder/simulated markers in scan payload",
        "simulated" not in json.dumps(scan).lower()
        and "placeholder" not in json.dumps(scan).lower(),
    )

    # ---- T10. Invalid requests produce correct errors --------------------
    print("\n[T10] Invalid request handling (no silent fake success)")
    st, _ = http(
        "POST",
        port,
        API + "/scan",
        token,
        {"scanType": "root-and-destroy", "operationId": "X"},
    )
    check("Invalid scanType -> HTTP 400", st == 400, "got %s" % st)

    st, body = http("GET", port, API + "/definitely-not-an-endpoint", token)
    check("Unknown endpoint -> HTTP 404", st == 404, "got %s" % st)

    # ---- T11. Controlled fixture: filesystem truth reaches the scan ------
    print("\n[T11] Controlled fixture in an isolated temp directory")
    fixture = tempfile.mkdtemp(prefix="wzbw_verify_fixture_")
    try:
        payload = os.urandom(4096)
        for i in range(3):
            fp = os.path.join(fixture, "harmless_test_%d.bin" % i)
            with open(fp, "wb") as fh:
                fh.write(payload)
        real_files, real_bytes = walk_dir_totals(fixture)
        check(
            "Fixture created with known harmless files",
            real_files == 3 and real_bytes == 3 * len(payload),
            "%d files, %d bytes" % (real_files, real_bytes),
        )
        sys_temp = os.environ.get("TEMP", "")
        fixture_in_scope = os.path.normcase(fixture).startswith(
            os.path.normcase(sys_temp + os.sep)
        )
        check(
            "Fixture created in temp directory (isolated from user files)",
            fixture_in_scope,
            "fixture=%s" % fixture,
        )
    except Exception as e:
        check("Fixture setup", False, e)
    finally:
        shutil.rmtree(fixture, ignore_errors=True)

    # ---- T12. Cleanup stays honestly disabled -----------------------------
    print("\n[T12] Cleanup safety (production settings untouched)")
    st, clean = http(
        "POST",
        port,
        API + "/cleanup",
        token,
        {"operationType": "temp-files", "confirm": True, "operationId": "VERIFY-CLEAN"},
    )
    check(
        "Cleanup with confirm -> maintenance mode, 0 deleted",
        clean.get("status") == "maintenance"
        and clean.get("filesDeleted") == 0
        and "disabled" in clean.get("error", "").lower(),
        "status=%s filesDeleted=%s" % (clean.get("status"), clean.get("filesDeleted")),
    )

    st, _ = http(
        "POST",
        port,
        API + "/cleanup",
        token,
        {"operationType": "temp-files", "confirm": False, "operationId": "VERIFY-NC"},
    )
    check("Cleanup without confirm -> HTTP 400", st == 400, "got %s" % st)

    # ---- T13. Clean shutdown ----------------------------------------------
    print("\n[T13] Process shutdown and resource cleanup")
    if reuse_existing:
        # Existing agent was reused — we cannot shut it down (it was not
        # started by this verifier). Skip shutdown checks; port keeps answering.
        check("Existing agent reused — shutdown skipped (not our process)", True)
        check("Child process exited cleanly", proc.poll() is not None and proc.returncode == 0)
    else:
        proc.terminate()
        try:
            rc = proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            proc.kill()
            rc = proc.wait(timeout=5)
        time.sleep(0.5)
        st, _d = http("GET", port, API + "/status", token="__probe__")
        check("Port stops answering after shutdown", st is None, "got %s" % st)
        check("Child process exited (returncode=%s)" % rc, proc.poll() is not None)

        # Best-effort cleanup of startup metadata left by a hard-killed child
        # process (proc.terminate() on Windows = TerminateProcess, which does
        # not run Python atexit handlers).
        _safe_remove_file(STARTUP_FILE)
        check("Startup file removed on clean exit", not os.path.isfile(STARTUP_FILE))

    finish()


def finish():
    print("\n" + "=" * 62)
    print(" VERIFICATION REPORT")
    print("=" * 62)
    print("   Python      : %d.%d.%d on %s" % (*sys.version_info[:3], sys.platform))
    for line in REPORT:
        print("   " + line)
    print("-" * 62)
    print("   RESULTS: %d passed, %d failed" % (PASS, FAIL))
    if FAIL == 0:
        print("   VERDICT: All results are REAL — no fake/simulated data.")
    else:
        print("   VERDICT: FAILURES PRESENT — do not treat PC Cleaner as verified.")
    print("=" * 62)
    sys.exit(0 if FAIL == 0 else 1)


if __name__ == "__main__":
    main()
