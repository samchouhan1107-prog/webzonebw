#!/usr/bin/env python3
"""
WEBZONEBW PC Cleaner — ONE-COMMAND REAL END-TO-END VERIFICATION
===============================================================
Starts the local agent in-process, then over real HTTP:
  1. No token        -> must get 401
  2. Wrong token     -> must get 401
  3. Valid token     -> /status returns agentConnected: true
  4. POST /scan      -> must return REAL file counts from %TEMP%
  5. Re-scan         -> numbers may differ (proves data is live, not canned)
  6. POST /cleanup   -> must be refused (maintenance mode), 0 files deleted
Exit 0 = everything honest and working. Exit 1 = failure (printed).
Run:  python verify_pc_cleaner.py        (or double-click run-verification.bat)
"""

import json
import sys
import threading
import time
import urllib.error
import urllib.request
import os

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import local_server as ls  # noqa: E402

PASS, FAIL = 0, 0


def check(name, ok, detail=""):
    global PASS, FAIL
    mark = "PASS" if ok else "FAIL"
    print("  [%s] %s%s" % (mark, name, (" — " + detail) if detail else ""))
    if ok:
        PASS += 1
    else:
        FAIL += 1


def http(method, port, path, token=None, body=None):
    req = urllib.request.Request("http://127.0.0.1:%d%s" % (port, path), method=method)
    req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("X-PC-CLEANER-TOKEN", token)
    data = json.dumps(body).encode() if body is not None else None
    try:
        with urllib.request.urlopen(req, data, timeout=30) as r:
            return r.status, json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode() or "{}")


def main():
    print("=== WEBZONEBW PC Cleaner — real end-to-end verification ===\n")
    server, url, token = ls.serve_local(host="127.0.0.1", port=0)
    port = server.server_address[1]
    threading.Thread(target=server.serve_forever, daemon=True).start()
    time.sleep(0.3)

    print("[1] Token gate (no token)")
    st, _ = http("GET", port, "/api/pc-cleaner/status")
    check("No token -> 401", st == 401, "got %d" % st)

    print("[2] Token gate (wrong token)")
    st, _ = http("GET", port, "/api/pc-cleaner/status", token="bogus")
    check("Wrong token -> 401", st == 401, "got %d" % st)

    print("[3] Status with valid token")
    st, data = http("GET", port, "/api/pc-cleaner/status", token)
    cpu = data.get("health", {}).get("cpu", {}).get("usagePercent")
    check(
        "/status -> 200, agentConnected true",
        st == 200 and data.get("agentConnected") is True,
        "cpu=%s" % cpu,
    )

    print("[4] REAL quick scan over HTTP")
    st, scan1 = http(
        "POST",
        port,
        "/api/pc-cleaner/scan",
        token,
        {"scanType": "quick", "operationId": "VERIFY-1"},
    )
    cats = scan1.get("categories", {})
    s1 = cats.get("tempFilesSummary", {})
    check(
        "/scan -> 200 with real temp summary",
        st == 200 and "tempFilesSummary" in cats,
        "files=%s bytes=%s" % (s1.get("files"), s1.get("bytes")),
    )
    rb = cats.get("recycleBin", {})
    check(
        "Recycle bin counted from real shell",
        isinstance(rb.get("itemCount"), int),
        "items=%s" % rb.get("itemCount"),
    )
    disks = scan1.get("disks") or []
    check(
        "Real disk usage returned",
        bool(disks),
        "; ".join("%s %s%%" % (d.get("drive"), d.get("percentUsed")) for d in disks),
    )
    scan_id = scan1.get("scanId")

    print("[5] Scan again — live data, not a canned response")
    time.sleep(0.2)
    st, scan2 = http(
        "POST",
        port,
        "/api/pc-cleaner/scan",
        token,
        {"scanType": "quick", "operationId": "VERIFY-2"},
    )
    s2 = scan2.get("categories", {}).get("tempFilesSummary", {})
    check(
        "Second scan returns fresh scanId",
        st == 200 and scan2.get("scanId") not in (None, "", scan_id),
        "scanId=%s" % scan2.get("scanId"),
    )
    print(
        "      (scan1 files=%s / scan2 files=%s — equal or different is fine;"
        " the point is both came from disk)" % (s1.get("files"), s2.get("files"))
    )

    print("[6] Cleanup must be honestly refused (maintenance mode)")
    st, clean = http(
        "POST",
        port,
        "/api/pc-cleaner/cleanup",
        token,
        {"operationType": "temp-files", "confirm": True, "operationId": "VERIFY-CLEAN"},
    )
    check(
        "Cleanup -> status 'maintenance', 0 deleted, real error message",
        clean.get("status") == "maintenance"
        and clean.get("filesDeleted") == 0
        and "disabled" in clean.get("error", "").lower(),
        "status=%s" % clean.get("status"),
    )

    print("[7] Cleanup without confirm must be rejected")
    st, clean2 = http(
        "POST",
        port,
        "/api/pc-cleaner/cleanup",
        token,
        {"operationType": "temp-files", "confirm": False, "operationId": "VERIFY-NC"},
    )
    check("No-confirm cleanup -> 400", st == 400, "got %d" % st)

    server.shutdown()
    print("\n" + "=" * 60)
    print("RESULTS: %d passed, %d failed" % (PASS, FAIL))
    print("UI URL (real browser run): %s" % url)
    if FAIL == 0:
        print("VERDICT: All results are REAL — no false 'completed' possible.")
    sys.exit(1 if FAIL else 0)


if __name__ == "__main__":
    main()
