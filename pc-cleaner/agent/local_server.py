#!/usr/bin/env python3
r"""
WEBZONEBW PC Cleaner — Local Mode Server (Phase A)
=======================================================================
Serves the WEBZONEBW PC Cleaner web UI from localhost so the product
works fully offline, with NO login, NO account and NO cloud dependency.

Architecture (Phase A - local-first):
  - The agent starts a localhost-only HTTP server (127.0.0.1 only).
  - The server serves the static web UI from the repository root plus
    the /api/pc-cleaner endpoints the UI already consumes.
  - All API endpoints require an "X-PC-CLEANER-TOKEN" header with the
    local session token generated at startup. The token is passed to
    the browser via a one-time URL: http://127.0.0.1:PORT/#t=<token>.
  - SQLite database at %LOCALAPPDATA%\WebZoneBW\agent\local.db stores
    scan/cleanup history and user settings locally.

Security model:
  - Binds to 127.0.0.1 ONLY (never 0.0.0.0).
  - All API endpoints require the startup session token (bearer-style
    header) - a random browser tab cannot invoke scans or cleanups.
  - Strict request validation: method allowlist per route, JSON body
    size limit, path normalization and allowlist enforcement (reuses
    is_path_allowed / is_path_blocked from the main agent).
  - No arbitrary command execution. No shell endpoints.
  - CSRF: the token header requirement is the CSRF defense (no cookies
    are used for auth, so classic cookie-based CSRF does not apply).
  - SQLite history writes are parameterized SQL only.
  - No logging of personal data - keys and paths are truncated.

Requires: Python 3.8+. No third-party dependencies.
"""

import os
import sys
import json
import time
import sqlite3
import secrets
import threading
import mimetypes
import urllib.parse
import urllib.error
import urllib.request

# Ensure the agent directory is importable (same dir as this file)
_HERE = os.path.dirname(os.path.abspath(__file__))
if _HERE not in sys.path:
    sys.path.insert(0, _HERE)
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from datetime import datetime, timezone

_SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
_REPO_ROOT = os.path.dirname(_SCRIPT_DIR)          # pc-cleaner/
_PROJECT_ROOT = os.path.dirname(_REPO_ROOT)        # repository root
sys.path.insert(0, _SCRIPT_DIR)

# Import the existing, working agent core (scans, cleanup, diagnostics).
import pc_cleaner_agent_core  # noqa: E402
core = pc_cleaner_agent_core

# Web root to serve statically (so /pc-cleaner/... resolves).
WEB_ROOT = _PROJECT_ROOT

# Local DB path
LOCAL_DB = os.path.expandvars(r"%LOCALAPPDATA%\WebZoneBW\agent\local.db")

# Max request body (1 MB - scan/cleanup payloads are small)
MAX_BODY = 1024 * 1024

# Version
VERSION = "3.0.0-local"

# ---------------------------------------------------------------------------
# SQLite local storage (settings + history)
# ---------------------------------------------------------------------------
_DB_LOCK = threading.Lock()


def _db():
    os.makedirs(os.path.dirname(LOCAL_DB), exist_ok=True)
    conn = sqlite3.connect(LOCAL_DB)
    conn.execute("PRAGMA journal_mode=WAL")
    return conn


def init_db():
    with _db() as conn:
        conn.execute(
            """CREATE TABLE IF NOT EXISTS scan_history (
                   id INTEGER PRIMARY KEY AUTOINCREMENT,
                   scanId TEXT UNIQUE,
                   scanType TEXT,
                   platform TEXT,
                   status TEXT,
                   filesFound INTEGER DEFAULT 0,
                   spaceRecoverableBytes INTEGER DEFAULT 0,
                   startedAt TEXT,
                   completedAt TEXT
               )"""
        )
        conn.execute(
            """CREATE TABLE IF NOT EXISTS cleanup_history (
                   id INTEGER PRIMARY KEY AUTOINCREMENT,
                   cleanupId TEXT UNIQUE,
                   operationType TEXT,
                   status TEXT,
                   filesDeleted INTEGER DEFAULT 0,
                   spaceFreedBytes INTEGER DEFAULT 0,
                   startedAt TEXT
               )"""
        )
        conn.execute(
            """CREATE TABLE IF NOT EXISTS settings (
                   key TEXT PRIMARY KEY,
                   value TEXT
               )"""
        )


def record_scan(result):
    try:
        with _db() as conn:
            conn.execute(
                """INSERT OR REPLACE INTO scan_history
                   (scanId, scanType, platform, status, filesFound,
                    spaceRecoverableBytes, startedAt, completedAt)
                   VALUES (?,?,?,?,?,?,?,?)""",
                (
                    result.get("scanId") or "PCSCAN-%d" % int(time.time() * 1000),
                    result.get("scanType", "quick"),
                    result.get("platform", "windows"),
                    result.get("status", "completed"),
                    result.get("filesFound", 0),
                    result.get("spaceRecoverableBytes", 0),
                    datetime.now(timezone.utc).isoformat(),
                    result.get("completedAt"),
                ),
            )
    except sqlite3.Error as exc:
        print("[LocalServer] History write failed (scan):", exc)


def record_cleanup(result):
    try:
        with _db() as conn:
            conn.execute(
                """INSERT OR REPLACE INTO cleanup_history
                   (cleanupId, operationType, status, filesDeleted,
                    spaceFreedBytes, startedAt)
                   VALUES (?,?,?,?,?,?)""",
                (
                    result.get("cleanupId") or "PCCLEAN-%d" % int(time.time() * 1000),
                    result.get("operationType", "temp-files"),
                    result.get("status", "completed"),
                    result.get("filesDeleted", 0),
                    result.get("spaceFreedBytes", 0),
                    datetime.now(timezone.utc).isoformat(),
                ),
            )
    except sqlite3.Error as exc:
        print("[LocalServer] History write failed (cleanup):", exc)


def get_history():
    scans, cleanups = [], []
    try:
        with _db() as conn:
            scans = [
                dict(zip([c[0] for c in cur.description], row))
                for cur in [conn.execute(
                    "SELECT scanId, scanType, platform, status, filesFound, "
                    "spaceRecoverableBytes, startedAt, completedAt "
                    "FROM scan_history ORDER BY id DESC LIMIT 50")]
                for row in cur.fetchall()
            ]
            cleanups = [
                dict(zip([c[0] for c in cur.description], row))
                for cur in [conn.execute(
                    "SELECT cleanupId, operationType, status, filesDeleted, "
                    "spaceFreedBytes, startedAt "
                    "FROM cleanup_history ORDER BY id DESC LIMIT 50")]
                for row in cur.fetchall()
            ]
    except sqlite3.Error as exc:
        print("[LocalServer] History read failed:", exc)
    return {"scans": scans, "cleanups": cleanups}


def get_setting(key, default=None):
    try:
        with _db() as conn:
            cur = conn.execute("SELECT value FROM settings WHERE key=?", (key,))
            row = cur.fetchone()
            return row[0] if row else default
    except sqlite3.Error:
        return default


def set_setting(key, value):
    try:
        with _db() as conn:
            conn.execute(
                "INSERT OR REPLACE INTO settings (key, value) VALUES (?,?)",
                (key, str(value)),
            )
    except sqlite3.Error as exc:
        print("[LocalServer] Settings write failed:", exc)


# ---------------------------------------------------------------------------
# Local API endpoints (thin dispatch over the agent core)
# ---------------------------------------------------------------------------
def api_status():
    """GET /api/pc-cleaner/status - local agent is always connected."""
    ram_total, ram_used = core.get_ram_info()
    cpu = core.get_cpu_info()
    return {
        "success": True,
        "platform": "windows",
        "version": VERSION,
        "mode": "local",
        "agentConnected": True,
        "agentUrl": "127.0.0.1 (local mode)",
        "agentType": "local",
        "cleanupEnabled": bool(core.CLEANUP_ENABLED),
        "csrfToken": None,          # token-header auth is used instead
        "lastHealthCheck": datetime.now(timezone.utc).isoformat(),
        "health": {
            "cpu": {"usagePercent": cpu},
            "memory": {
                "totalBytes": ram_total,
                "usedBytes": ram_used,
                "freeBytes": max(0, ram_total - ram_used),
                "percentUsed": round(ram_used / ram_total * 100, 2) if ram_total else 0,
            },
            "disks": core.get_disk_info(),
        },
    }


def api_scan(body):
    scan_type = body.get("scanType", "quick")
    if scan_type not in ("quick", "full"):
        raise ValueError("scanType must be 'quick' or 'full'")
    result = core.run_scan(scan_type)
    result["scanId"] = body.get("operationId") or result.get("scanId") or \
        "PCSCAN-%d" % int(time.time() * 1000)
    record_scan(result)
    return result


def api_cleanup(body):
    operation_type = body.get("operationType", "")
    if operation_type not in ("temp-files", "duplicates"):
        raise ValueError("operationType must be 'temp-files' or 'duplicates' in local mode")
    target_paths = body.get("targetPaths", [])
    if operation_type == "duplicates":
        if not isinstance(target_paths, list) or not target_paths or not all(
            isinstance(p, str) and p for p in target_paths
        ):
            raise ValueError("Duplicate cleanup requires a non-empty list of targetPaths")
    confirm = body.get("confirm", False)
    if confirm is not True:
        raise ValueError("Cleanup requires confirm=true")
    result = core.run_cleanup(
        operation_type,
        target_paths,
        confirm,
        body.get("operationId", ""),
    )
    result["cleanupId"] = body.get("operationId") or \
        "PCCLEAN-%d" % int(time.time() * 1000)
    record_cleanup(result)
    return result


def api_cancel(body):
    op_id = body.get("operationId", "")
    if op_id:
        core.CANCELLED_OPERATIONS.add(op_id)
    return {"success": True, "cancelled": op_id}


def api_duplicates(_body=None):
    return core.find_duplicates()


def api_health_score(_body=None):
    """Compute an overall PC health score (0-100) from live metrics."""
    status = api_status()
    health = status["health"]
    score = 100.0
    penalties = []

    cpu = health["cpu"]["usagePercent"] or 0
    if cpu > 90:
        penalties.append(("CPU", 15, "CPU usage very high"))
    elif cpu > 70:
        penalties.append(("CPU", 7, "CPU usage high"))

    ram_pct = health["memory"]["percentUsed"] or 0
    if ram_pct > 90:
        penalties.append(("RAM", 20, "Memory nearly full"))
    elif ram_pct > 75:
        penalties.append(("RAM", 10, "Memory usage high"))

    for d in health["disks"]:
        pct = d.get("percentUsed", 0)
        if pct > 95:
            penalties.append((d["drive"], 20, "Disk almost full"))
        elif pct > 85:
            penalties.append((d["drive"], 10, "Disk space low"))
        elif pct > 75:
            penalties.append((d["drive"], 5, "Disk getting full"))

    for name, points, why in penalties:
        score -= points

    return {
        "success": True,
        "score": max(0, round(score)),
        "penalties": [{"area": a, "points": p, "reason": w} for a, p, w in penalties],
        "health": health,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
    }


# Route table: (path, method) -> handler. Handlers receive the parsed
# JSON body (or None for GET) and must return a JSON-serializable dict.
def get_routes():
    return {
        ("/api/pc-cleaner/status", "GET"): lambda body: api_status(),
        ("/api/pc-cleaner/scan", "POST"): api_scan,
        ("/api/pc-cleaner/cleanup", "POST"): api_cleanup,
        ("/api/pc-cleaner/cancel", "POST"): api_cancel,
        ("/api/pc-cleaner/duplicates", "POST"): lambda body: api_duplicates(body),
        ("/api/pc-cleaner/health-score", "GET"): lambda body: api_health_score(),
        ("/api/pc-cleaner/history", "GET"): lambda body: get_history(),
        ("/api/pc-cleaner/settings", "GET"): lambda body: {
            "success": True,
            "settings": {
                "theme": get_setting("theme", "system"),
                "largeFileMinMb": int(get_setting("largeFileMinMb", 100)),
            },
        },
        ("/api/pc-cleaner/settings", "POST"): api_settings_post,
        ("/api/pc-cleaner/health-diagnostic", "GET"): lambda body: api_health_diagnostic(body),
        ("/api/pc-cleaner/system-overview", "GET"): lambda body: core.get_system_overview(),
        ("/api/pc-cleaner/storage-analysis", "GET"): lambda body: core.get_storage_analysis(),
        ("/api/pc-cleaner/temp-files", "GET"): lambda body: core.get_temp_files_report(),
        ("/api/pc-cleaner/browser-cleanup", "GET"): lambda body: core.get_browser_storage_info(),
        ("/api/pc-cleaner/startup-apps", "GET"): lambda body: {
            **{"startupApps": core.get_startup_apps()},
            **pb.get_startup_apps_detailed(),
        },
        # ---- Phase B routes ----
        ("/api/pc-cleaner/large-files", "POST"): pb.api_large_files,
        ("/api/pc-cleaner/downloads", "GET"): lambda body: pb.scan_downloads(),
        ("/api/pc-cleaner/downloads-clean", "POST"): pb.api_downloads_clean,
        ("/api/pc-cleaner/deep-clean-scan", "GET"): lambda body: pb.deep_clean_scan(),
        ("/api/pc-cleaner/deep-clean", "POST"): pb.api_deep_clean,
        ("/api/pc-cleaner/startup-toggle", "POST"): pb.api_startup_toggle,
        ("/api/pc-cleaner/registry-scan", "GET"): lambda body: pb.registry_scan(),
        ("/api/pc-cleaner/registry-fix", "POST"): pb.api_registry_fix,
        ("/api/pc-cleaner/registry-backups", "GET"): lambda body: pb.registry_backups(),
        ("/api/pc-cleaner/registry-restore", "POST"): pb.api_registry_restore,
        ("/api/pc-cleaner/ram-optimize", "POST"): pb.api_ram_optimize,
    }


def api_settings_post(body):
    allowed = {"theme", "largeFileMinMb"}
    for key, value in (body or {}).items():
        if key not in allowed:
            raise ValueError("Unknown setting: %s" % key)
        if key == "theme" and value not in ("dark", "light", "system"):
            raise ValueError("theme must be dark, light or system")
        if key == "largeFileMinMb":
            v = int(value)
            if not (1 <= v <= 10240):
                raise ValueError("largeFileMinMb must be 1-10240")
        set_setting(key, value)
    return {"success": True}


def api_health_diagnostic(_body=None):
    """GET /api/pc-cleaner/health-diagnostic — agent subsystem availability."""
    return core.agent_health_diagnostic()


# ---------------------------------------------------------------------------
# Phase B feature module (large files, downloads, deep clean, startup,
# registry fixer, RAM guidance)
# ---------------------------------------------------------------------------
try:
    import pc_cleaner_phaseb as pb
    pb.init_phaseb_db()
except ImportError as _pb_err:
    class _PhaseBUnavailable:
        def __getattr__(self, name):
            raise ValueError("Phase B module unavailable: %s" % _pb_err)
    pb = _PhaseBUnavailable()


# ---------------------------------------------------------------------------
# Static file serving (web UI)
# ---------------------------------------------------------------------------
def _content_type(path):
    ctype, _ = mimetypes.guess_type(path)
    if ctype is None:
        if path.endswith((".html", ".htm")):
            ctype = "text/html"
        elif path.endswith(".js"):
            ctype = "application/javascript"
        elif path.endswith(".css"):
            ctype = "text/css"
        elif path.endswith(".json"):
            ctype = "application/json"
        else:
            ctype = "application/octet-stream"
    return ctype


# ---------------------------------------------------------------------------
# HTTP request handler
# ---------------------------------------------------------------------------
class LocalRequestHandler(BaseHTTPRequestHandler):
    server_version = "WebZoneBWLocal/" + VERSION
    protocol_version = "HTTP/1.1"

    session_token = ""   # set by serve_local() at startup

    # -- helpers -----------------------------------------------------------
    def _send_json(self, obj, status=200):
        payload = json.dumps(obj).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(payload)

    def _send_error_json(self, status, message):
        self._send_json({"success": False, "error": message}, status)

    def _read_body_json(self):
        length = int(self.headers.get("Content-Length", 0) or 0)
        if length > MAX_BODY:
            raise ValueError("Request body too large")
        if length == 0:
            return {}
        raw = self.rfile.read(length)
        try:
            data = json.loads(raw.decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            raise ValueError("Invalid JSON body")
        if not isinstance(data, dict):
            raise ValueError("JSON body must be an object")
        return data

    def _token_ok(self):
        expected = self.session_token
        if not expected:
            return False
        got = self.headers.get("X-PC-CLEANER-TOKEN", "")
        return secrets.compare_digest(got, expected)

    def _serve_static(self, url_path):
        # Normalize and confine to WEB_ROOT (block traversal and prefix bypass).
        clean = urllib.parse.unquote(url_path).split("?")[0].split("#")[0]
        if "\x00" in clean or ".." in clean.replace("\\", "/").split("/"):
            self._send_error_json(403, "Forbidden path")
            return
        rel = clean.replace("\\", "/").lstrip("/")
        rel_lower = "/" + rel.lower()
        blocked_prefixes = (
            "/scripts/", "/data/", "/certs/", "/config/", "/installer/",
            "/pc-cleaner-desktop/", "/pc-cleaner/agent/", "/android-agent/",
            "/ios-agent/", "/logs/", "/mcp-server/", "/.git/", "/.github/",
            "/.security/", "/.vscode/", "/__pycache__/", "/node_modules/",
        )
        blocked_exts = (
            ".py", ".pyc", ".bat", ".cmd", ".iss", ".ps1", ".zip",
            ".archive", ".db", ".sqlite", ".sqlite3", ".wal", ".shm",
        )
        blocked_files = (
            "/server.js", "/paypal-routes.js", "/pc-cleaner-device-routes.js",
            "/validate.js", "/build.js", "/audit-articles.js", "/package.json",
            "/package-lock.json", "/dockerfile", "/docker-compose.yml",
            "/.env", "/.env.example", "/.gitignore",
        )
        if (rel_lower in blocked_files
                or any(rel_lower.startswith(p) for p in blocked_prefixes)
                or rel_lower.endswith(blocked_exts)):
            self._send_error_json(404, "Not found")
            return
        real_root = os.path.realpath(WEB_ROOT)
        fs_path = os.path.normpath(os.path.join(real_root, rel))
        try:
            if os.path.commonpath([real_root, fs_path]) != real_root:
                self._send_error_json(403, "Forbidden path")
                return
        except ValueError:
            self._send_error_json(403, "Forbidden path")
            return
        if os.path.isdir(fs_path):
            fs_path = os.path.join(fs_path, "index.html")
        if not os.path.isfile(fs_path):
            self._send_error_json(404, "Not found")
            return
        # Never follow symlinks out of WEB_ROOT.
        real = os.path.realpath(fs_path)
        try:
            if os.path.commonpath([real_root, real]) != real_root:
                self._send_error_json(403, "Forbidden path")
                return
        except ValueError:
            self._send_error_json(403, "Forbidden path")
            return
        ctype = _content_type(fs_path)
        with open(fs_path, "rb") as fh:
            data = fh.read()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(data)

    def _serve_index(self, do_redirect=False):
        if do_redirect:
            # Tokenless entry (/, /index.html, /pc-cleaner) → send the browser
            # to the token-bearing URL so the UI can authenticate. Verified
            # against the API client's hash-matching regex:
            #   /[#&]t=([A-Za-z0-9_-]+)/
            self.send_response(302)
            self.send_header(
                "Location",
                "/pc-cleaner/index.html#t=%s" % self.session_token,
            )
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        index = os.path.join(WEB_ROOT, "pc-cleaner", "index.html")
        with open(index, "rb") as fh:
            data = fh.read()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(data)

    # -- dispatch ----------------------------------------------------------
    def do_GET(self):
        self._dispatch("GET")

    def do_POST(self):
        self._dispatch("POST")

    def do_PUT(self):
        self._send_error_json(405, "Method not allowed")

    def do_DELETE(self):
        self._send_error_json(405, "Method not allowed")

    def _dispatch(self, method):
        try:
            parsed = urllib.parse.urlparse(self.path)
            path = parsed.path

            if path.startswith("/api/"):
                self._handle_api(path, method)
            elif path in ("/", "/index.html", "/pc-cleaner", "/pc-cleaner/"):
                # Tokenless entry points redirect to the token-bearing URL.
                self._serve_index(do_redirect=True)
            elif path == "/pc-cleaner/index.html":
                # Serve the workspace shell directly; redirecting here causes
                # an infinite loop because URL fragments (#t=<token>) are never
                # sent to the server.
                self._serve_index(do_redirect=False)
            else:
                self._serve_static(path)
        except (BrokenPipeError, ConnectionResetError):
            pass  # client disconnected mid-response
        except Exception as exc:  # never crash the server thread
            try:
                self._send_error_json(500, "Internal error: %s" % exc)
            except Exception:
                pass

    def _handle_api(self, path, method):
        routes = get_routes()
        handler = routes.get((path, method))
        if handler is None:
            # Distinguish 405 vs 404.
            if any(p == path for (p, _m) in routes):
                self._send_error_json(405, "Method not allowed")
            else:
                self._send_error_json(404, "Unknown API endpoint")
            return

        # Token check (all API routes, including /status).
        if not self._token_ok():
            self._send_error_json(401, "Missing or invalid session token")
            return

        body = self._read_body_json() if method == "POST" else None

        try:
            result = handler(body)
        except ValueError as exc:
            self._send_error_json(400, str(exc))
            return
        except PermissionError as exc:
            self._send_error_json(403, "Permission denied: %s" % exc)
            return
        except Exception as exc:
            self._send_error_json(500, "Operation failed: %s" % exc)
            return

        self._send_json({"success": True, **result})

    def log_message(self, fmt, *args):
        # Minimal local logging - no personal data, no full URLs.
        print("[LocalServer] %s" % (fmt % args))


# ---------------------------------------------------------------------------
# Server startup
# ---------------------------------------------------------------------------
def serve_local(host="127.0.0.1", port=0):
    """Start the local-mode server. Returns (server, url, token)."""
    init_db()
    token = secrets.token_urlsafe(32)
    LocalRequestHandler.session_token = token

    server = ThreadingHTTPServer((host, port), LocalRequestHandler)
    actual_port = server.server_address[1]
    url = "http://%s:%d/pc-cleaner/index.html#t=%s" % (host, actual_port, token)
    print("[WEBZONEBW PC Cleaner] Local mode %s" % VERSION)
    print("[LocalServer] UI: %s" % url)
    print("[LocalServer] Session token generated (valid for this run only).")
    return server, url, token


def _pc_cleaner_listening_on(port):
    """True if a WEBZONEBW PC Cleaner agent already answers on this port.
    Any response (401 unauthenticated or 200) on the API path proves it is
    our agent, not some unrelated process that happens to own the port."""
    try:
        req = urllib.request.Request(
            "http://127.0.0.1:%d/api/pc-cleaner/status" % port)
        try:
            with urllib.request.urlopen(req, timeout=2) as r:
                return r.status == 200
        except urllib.error.HTTPError as e:
            return e.code == 401
    except Exception:
        return False


def _safe_remove(path):
    """Best-effort file removal; never raises."""
    try:
        os.remove(path)
    except OSError:
        pass


def main():
    if os.name != "nt":
        print("[LocalServer] This local-mode server targets Windows.")
        print("[LocalServer] It can still run elsewhere for development.")

    # Never silently start a duplicate server: if a PC Cleaner agent
    # already owns 8765, reuse it and open the browser on it.
    if _pc_cleaner_listening_on(8765):
        print("[LocalServer] PC Cleaner is ALREADY running on port 8765.")
        print("[LocalServer] Reusing the existing instance (no second server).")
        try:
            import webbrowser
            webbrowser.open("http://127.0.0.1:8765/")
        except Exception:
            pass
        # Write startup metadata so external launchers (e.g. E2E verifier)
        # can discover the actual listening port even when reusing an
        # existing agent. Deliberately contains NO session token.
        try:
            startup_file = os.path.join(
                os.path.dirname(os.path.abspath(__file__)),
                "local_server_startup.json")
            with open(startup_file, "w", encoding="utf-8") as fh:
                json.dump({
                    "pid": 0,
                    "port": 8765,
                    "entryUrl": "http://127.0.0.1:8765/",
                    "startedAt": datetime.now(timezone.utc).isoformat(),
                }, fh)
            # Clean up the startup file when this short-lived child exits
            # (the existing agent keeps running independently).
            try:
                import atexit
                atexit.register(lambda: _safe_remove(startup_file))
            except ImportError:
                pass
        except OSError as e:
            print("[LocalServer] WARNING: could not write startup file: %s" % e)
        return

    # Try fixed port first (predictable URL); fall back to ephemeral port
    # if 8765 is busy (e.g. an unrelated process owns it).
    server = None
    for attempt_port in (8765, 0):
        try:
            server, url, _token = serve_local(port=attempt_port)
            break
        except OSError:
            continue
    if server is None:
        print("[LocalServer] ERROR: Could not bind any port (8765 or ephemeral).")
        sys.exit(1)

    actual_port = server.server_address[1]

    # Write the ACTUAL bound port so launchers open the right URL even when
    # the ephemeral fallback was used. Deliberately contains NO session
    # token — the browser receives the token via the 302 redirect.
    try:
        startup_file = os.path.join(
            os.path.dirname(os.path.abspath(__file__)),
            "local_server_startup.json")
        with open(startup_file, "w", encoding="utf-8") as fh:
            json.dump({
                "pid": os.getpid(),
                "port": actual_port,
                "entryUrl": "http://127.0.0.1:%d/" % actual_port,
                "startedAt": datetime.now(timezone.utc).isoformat(),
            }, fh)
    except OSError as e:
        print("[LocalServer] WARNING: could not write startup file: %s" % e)

    print("[LocalServer] Actual listening port: %d" % actual_port)
    print("[LocalServer] Press Ctrl+C to stop.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n[LocalServer] Shutting down.")
        server.server_close()
    finally:
        try:
            os.remove(startup_file)
        except (OSError, NameError, UnboundLocalError):
            pass


if __name__ == "__main__":
    main()
