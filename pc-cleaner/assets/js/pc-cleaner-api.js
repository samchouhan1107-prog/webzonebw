/* ============================================================
   WEBZONEBW PC CLEANER WORKSPACE — API CLIENT
   Dedicated module: /pc-cleaner/js/pc-cleaner-api.js
   All PC Cleaner API calls go to /api/pc-cleaner only.
   Isolated from portfolio APIs.
   ============================================================ */

"use strict";

const PCW_API_BASE = "/api/pc-cleaner";

// Local-mode session token (Phase A). The local agent serves this UI at
// http://127.0.0.1:<port>/pc-cleaner/index.html#t=<token>. When present,
// every API call carries it as X-PC-CLEANER-TOKEN. Hosted website mode is
// unaffected (no #t= hash there, csrf flow unchanged).
const PCW_LOCAL_TOKEN = (() => {
    const m = window.location.hash.match(/[#&]t=([A-Za-z0-9_-]+)/);
    if (!m) return null;
    try { window.history.replaceState(null, "", window.location.pathname + window.location.search); } catch (e) {}
    try { sessionStorage.setItem("pcwLocalToken", m[1]); } catch (e) {}
    return m[1];
})();

const pcwApi = {
    csrfToken: null,
    connected: false,
    localToken: PCW_LOCAL_TOKEN,
};

// Tiny fetch with timeout + credentials (same session cookie as portfolio).
pcwApi.fetch = async function (path, options = {}, timeoutMs = 8000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const config = {
        ...options,
        credentials: "same-origin",
        signal: controller.signal,
        headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    };
    if ((config.method === "POST" || config.method === "PUT" || config.method === "DELETE") && this.csrfToken) {
        config.headers["X-PC-CLEANER-CSRF"] = this.csrfToken;
    }
    // Local-mode bearer token (Phase A) — takes precedence when present.
    if (!this.localToken) {
        try { this.localToken = sessionStorage.getItem("pcwLocalToken"); } catch (e) {}
    }
    if (this.localToken) {
        config.headers["X-PC-CLEANER-TOKEN"] = this.localToken;
    }
    if (config.body && typeof config.body === "object") config.body = JSON.stringify(config.body);
    try {
        const res = await fetch(PCW_API_BASE + path, config);
        clearTimeout(timer);
        let data = {};
        try { data = await res.json(); } catch (e) {}
        // 404 means the PC Cleaner API is not available on this host
        // (hosted site without local agent). Return gracefully instead
        // of throwing so the UI can show a disconnected state.
        if (res.status === 404) {
            return { success: false, error: "PC Cleaner API not available on this host" };
        }
        if (res.status === 401) {
            return {
                success: false,
                status: 401,
                error: data.message || data.error || "Sign in or connect the local agent to use this feature.",
            };
        }
        if (!res.ok) throw new Error(data.message || data.error || `HTTP ${res.status}`);
        return data;
    } catch (err) {
        clearTimeout(timer);
        // Network errors (connection refused, timeout) — return gracefully
        // so the UI shows disconnected state instead of infinite retry spam.
        if (err instanceof TypeError && err.message.includes("Failed to fetch")) {
            return { success: false, error: "Connection refused — PC Cleaner agent not running" };
        }
        throw err;
    }
};

// GET /status — agent health + csrf token
pcwApi.status = async function () {
    const data = await this.fetch("/status");
    this.csrfToken = data.csrfToken || null;
    this.connected = data.success === true && data.agentConnected === true;
    return data;
};

// POST /scan — full scans can legitimately take minutes on big temp
// trees; the default 8 s UI timeout would abort them mid-run and report
// a false "Scan failed". Give scans a 10-minute budget instead.
pcwApi.scan = async function (body) {
    return this.fetch("/scan", { method: "POST", body }, 600000);
};

// POST /cleanup
pcwApi.cleanup = async function (body) {
    return this.fetch("/cleanup", { method: "POST", body });
};

// GET /history
pcwApi.history = async function () {
    return this.fetch("/history");
};

// POST /cancel
pcwApi.cancel = async function (body) {
    return this.fetch("/cancel", { method: "POST", body });
};

// Device endpoints (Phase 5)
pcwApi.devices = async function () {
    return this.fetch("/devices");
};
pcwApi.pairingCreate = async function () {
    return this.fetch("/pairing/create", { method: "POST" });
};
pcwApi.deviceCommand = async function (body) {
    return this.fetch("/device/command", { method: "POST", body });
};
pcwApi.deviceRevoke = async function (deviceId) {
    return this.fetch("/device/revoke", { method: "POST", body: { deviceId } });
};

// Health diagnostic
pcwApi.healthDiagnostic = async function () {
    return this.fetch("/health-diagnostic");
};

// POST /duplicates — find duplicate files by content hash
// (hashing thousands of files also exceeds the default timeout)
pcwApi.duplicates = async function (body) {
    return this.fetch("/duplicates", { method: "POST", body: body || {} }, 600000);
};

// Phase 4 workspace endpoints (all read-only)
pcwApi.systemOverview = async function () {
    return this.fetch("/system-overview");
};
pcwApi.storageAnalysis = async function () {
    return this.fetch("/storage-analysis");
};
pcwApi.tempFiles = async function () {
    return this.fetch("/temp-files");
};
pcwApi.browserCleanup = async function () {
    return this.fetch("/browser-cleanup");
};
pcwApi.startupApps = async function () {
    return this.fetch("/startup-apps");
};

// Phase B endpoints
pcwApi.largeFiles = async function (body) {
    return this.fetch("/large-files", { method: "POST", body: body || {} }, 30000);
};
pcwApi.downloads = async function () {
    return this.fetch("/downloads", {}, 15000);
};
pcwApi.downloadsClean = async function (body) {
    // Recycle-Bin moves can outlast 8 s on big selections
    return this.fetch("/downloads-clean", { method: "POST", body }, 300000);
};
pcwApi.deepCleanScan = async function () {
    return this.fetch("/deep-clean-scan", {}, 120000);
};
pcwApi.deepClean = async function (body) {
    return this.fetch("/deep-clean", { method: "POST", body }, 300000);
};
pcwApi.startupToggle = async function (body) {
    return this.fetch("/startup-toggle", { method: "POST", body });
};
pcwApi.registryScan = async function () {
    return this.fetch("/registry-scan", {}, 60000);
};
pcwApi.registryFix = async function (body) {
    return this.fetch("/registry-fix", { method: "POST", body }, 120000);
};
pcwApi.registryBackups = async function () {
    return this.fetch("/registry-backups");
};
pcwApi.registryRestore = async function (body) {
    // restores can re-read backup rows and re-apply values
    return this.fetch("/registry-restore", { method: "POST", body }, 120000);
};
pcwApi.ramOptimize = async function () {
    return this.fetch("/ram-optimize", { method: "POST", body: {} });
};

// Expose
window.pcwApi = pcwApi;
