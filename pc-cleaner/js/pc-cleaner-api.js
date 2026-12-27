/* ============================================================
   WEBZONEBW PC CLEANER WORKSPACE — API CLIENT
   Dedicated module: /pc-cleaner/js/pc-cleaner-api.js
   All PC Cleaner API calls go to /api/pc-cleaner only.
   Isolated from portfolio APIs.
   ============================================================ */

"use strict";

const PCW_API_BASE = "/api/pc-cleaner";

const pcwApi = {
    csrfToken: null,
    connected: false,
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
    if (config.body && typeof config.body === "object") config.body = JSON.stringify(config.body);
    try {
        const res = await fetch(PCW_API_BASE + path, config);
        clearTimeout(timer);
        let data = {};
        try { data = await res.json(); } catch (e) {}
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        return data;
    } catch (err) {
        clearTimeout(timer);
        throw err;
    }
};

// GET /status — agent health + csrf token
pcwApi.status = async function () {
    const data = await this.fetch("/status");
    this.csrfToken = data.csrfToken || null;
    this.connected = data.agentConnected === true;
    return data;
};

// POST /scan
pcwApi.scan = async function (body) {
    return this.fetch("/scan", { method: "POST", body });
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

// Expose
window.pcwApi = pcwApi;
