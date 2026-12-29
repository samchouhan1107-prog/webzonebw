/* ============================================================
 * WEBZONEBW PC CLEANER — SECURE DEVICE PAIRING MODULE
 * ------------------------------------------------------------
 * Phase 4 of the cross-platform cleaner program.
 *
 * ARCHITECTURE (agent-initiated, no inbound ports):
 *   1. User (browser, authenticated session) creates a pairing
 *      code and scans it with the native Android/iOS agent.
 *   2. The agent registers against the public server using that
 *      code and receives a unique long-lived device token.
 *   3. The agent then POLLS the server over HTTPS for commands
 *      (storage analysis, scan, cleanup) and posts results back.
 *      The server never opens a connection to the device, so no
 *      unauthenticated local agent port is exposed.
 *
 * SECURITY:
 *   - Pairing codes are single-use, 8 chars, 10-minute expiry.
 *   - Device tokens are 256-bit random, stored only as SHA-256
 *      hashes; compared in constant time.
 *   - Tokens are bound to the web session that created the pair.
 *   - Revocation is immediate and user-initiated.
 *   - All endpoints are rate limited; request bodies validated.
 *   - No secrets are hardcoded; config comes from environment.
 * ============================================================ */

"use strict";

const express = require("express");
const crypto = require("crypto");

const {
    createErrorResponse,
    validateInput
} = require("./validate");

/* ------------------------------------------------------------
 * CONFIGURATION
 * ------------------------------------------------------------ */

const PAIRING_CODE_TTL_MS = 10 * 60 * 1000;      // 10 minutes
const DEVICE_TOKEN_TTL_DAYS = 90;
const COMMAND_TTL_MS = 5 * 60 * 1000;            // unclaimed commands expire
const MAX_PENDING_COMMANDS_PER_DEVICE = 10;
const MAX_PAYLOAD_BYTES = 512 * 1024;            // 512 KB result cap

// Audit log: in-memory ring buffer (last 1000 entries). Persisted
// to SQLite on write for durability across restarts.
const AUDIT_LOG_MAX = 1000;
let auditLogBuffer = [];

function auditLog(db, actorSessionId, deviceId, action, target, outcome, ip) {
    const entry = {
        timestamp: new Date().toISOString(),
        actorSessionId: actorSessionId || null,
        deviceId: deviceId || null,
        action,
        target: target || null,
        outcome,
        ip: ip || null,
    };
    auditLogBuffer.push(entry);
    if (auditLogBuffer.length > AUDIT_LOG_MAX) {
        auditLogBuffer = auditLogBuffer.slice(-AUDIT_LOG_MAX);
    }
    // Persist to SQLite (best effort; table created in initDeviceTables)
    try {
        db.prepare(
            `INSERT INTO pc_cleaner_audit_log
             (actorSessionId, deviceId, action, target, outcome, ip, createdAt)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(
            entry.actorSessionId, entry.deviceId, entry.action,
            entry.target, entry.outcome, entry.ip, entry.timestamp
        );
    } catch (e) {
        // Table may not exist yet; ignore.
    }
    return entry;
}

/* ------------------------------------------------------------
 * CSRF HELPERS (device web endpoints)
 * ------------------------------------------------------------ */

// Public base URL used in the QR payload. In production this must be the
// real HTTPS origin (e.g. https://webzonebw.in) — never a localhost URL.
function publicBaseUrl() {
    const configured = process.env.PC_CLEANER_PUBLIC_BASE_URL;
    if (configured) return configured.replace(/\/+$/, "");
    // In production, never derive the public URL from request headers
    // (host header spoofing risk). Return null so callers can handle
    // the missing configuration explicitly.
    if (process.env.NODE_ENV === "production") return null;
    // Development fallback only.
    return null;
}

/* ------------------------------------------------------------
 * RATE LIMITING (per-IP, module-scoped)
 * ------------------------------------------------------------ */

const deviceRateBuckets = new Map(); // ip => [timestamps]
const DEVICE_RL_WINDOW_MS = 15 * 60 * 1000;
const DEVICE_RL_MAX = 60;

function deviceRateLimiter(req, res, next) {
    const ip = req.ip || (req.connection && req.connection.remoteAddress) || "unknown";
    const now = Date.now();
    if (!deviceRateBuckets.has(ip)) deviceRateBuckets.set(ip, []);
    const stamps = deviceRateBuckets.get(ip).filter(t => now - t < DEVICE_RL_WINDOW_MS);
    if (stamps.length >= DEVICE_RL_MAX) {
        return createErrorResponse(res, 429, "RATE_LIMITED",
            "Too many device requests. Try again later.");
    }
    stamps.push(now);
    deviceRateBuckets.set(ip, stamps);
    next();
}

/* ------------------------------------------------------------
 * HELPERS
 * ------------------------------------------------------------ */

function sha256(value) {
    return crypto.createHash("sha256").update(String(value)).digest("hex");
}

// Constant-time comparison of two hex digests.
function safeEqualHex(a, b) {
    const ab = Buffer.from(String(a || ""), "utf8");
    const bb = Buffer.from(String(b || ""), "utf8");
    if (ab.length !== bb.length) return false;
    return crypto.timingSafeEqual(ab, bb);
}

function generatePairingCode() {
    // 8 unambiguous characters (no 0/O/1/I/L).
    const alphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
    let code = "";
    const bytes = crypto.randomBytes(8);
    for (let i = 0; i < 8; i++) code += alphabet[bytes[i] % alphabet.length];
    return code;
}

function newId(prefix) {
    return `${prefix}-${crypto.randomBytes(9).toString("hex").toUpperCase()}`;
}

function nowIso() {
    return new Date().toISOString();
}

/* ------------------------------------------------------------
 * DATABASE SCHEMA
 * ------------------------------------------------------------ */

function initDeviceTables(db) {
    db.exec(`
        CREATE TABLE IF NOT EXISTS pc_cleaner_devices (
            deviceId TEXT PRIMARY KEY,
            ownerSessionId TEXT NOT NULL,
            platform TEXT NOT NULL,             -- 'android' | 'ios'
            deviceName TEXT,
            model TEXT,
            osVersion TEXT,
            appVersion TEXT,
            status TEXT DEFAULT 'active',       -- active | revoked
            capabilities TEXT,                  -- JSON array
            permissions TEXT,                   -- JSON object of permission states
            tokenHash TEXT NOT NULL,
            tokenExpiresAt TEXT NOT NULL,
            createdAt TEXT NOT NULL,
            lastSeenAt TEXT
        );
    `);

    db.exec(`
        CREATE TABLE IF NOT EXISTS pc_cleaner_pairing_codes (
            code TEXT PRIMARY KEY,
            ownerSessionId TEXT NOT NULL,
            createdAt TEXT NOT NULL,
            expiresAt TEXT NOT NULL,
            usedAt TEXT,
            usedByDeviceId TEXT
        );
    `);

    db.exec(`
        CREATE TABLE IF NOT EXISTS pc_cleaner_device_commands (
            commandId TEXT PRIMARY KEY,
            deviceId TEXT NOT NULL,
            ownerSessionId TEXT NOT NULL,
            type TEXT NOT NULL,                 -- storage-analysis | scan | cleanup | ping | rotate-token
            payload TEXT,                       -- JSON
            status TEXT DEFAULT 'pending',      -- pending | delivered | completed | failed | expired | cancelled
            result TEXT,                        -- JSON
            createdAt TEXT NOT NULL,
            deliveredAt TEXT,
            completedAt TEXT,
            FOREIGN KEY (deviceId) REFERENCES pc_cleaner_devices(deviceId)
        );
    `);

    db.exec(`
        CREATE TABLE IF NOT EXISTS pc_cleaner_audit_log (
            logId INTEGER PRIMARY KEY AUTOINCREMENT,
            actorSessionId TEXT,
            deviceId TEXT,
            action TEXT NOT NULL,
            target TEXT,
            outcome TEXT NOT NULL,
            ip TEXT,
            createdAt TEXT NOT NULL
        );
    `);
}

/* ------------------------------------------------------------
 * AUDIT LOG TABLE
 * ------------------------------------------------------------ */

function initAuditTable(db) {
    db.exec(`
        CREATE TABLE IF NOT EXISTS pc_cleaner_audit_log (
            logId TEXT PRIMARY KEY,
            actorSessionId TEXT,
            deviceId TEXT,
            action TEXT NOT NULL,
            target TEXT,
            outcome TEXT NOT NULL,
            ip TEXT,
            createdAt TEXT NOT NULL
        );
    `);
}

function auditLog(db, sessionId, deviceId, action, target, outcome, ip) {
    try {
        const logId = `PCAUD-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
        db.prepare(
            `INSERT INTO pc_cleaner_audit_log
             (logId, actorSessionId, deviceId, action, target, outcome, ip, createdAt)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(logId, sessionId || null, deviceId || null, action, target || null,
              outcome, ip || null, new Date().toISOString());
    } catch (e) {
        // Audit logging is best-effort; never block operations.
    }
}

/* ------------------------------------------------------------
 * DEVICE AUTHENTICATION MIDDLEWARE
 * ------------------------------------------------------------ */

function authenticateDevice(db) {
    return (req, res, next) => {
        const header = req.headers["authorization"] || "";
        const match = /^Bearer\s+(.+)$/i.exec(header);
        const presented = match ? match[1].trim() : null;
        if (!presented || presented.length > 200) {
            return createErrorResponse(res, 401, "DEVICE_AUTH_MISSING",
                "Device token required.");
        }

        const presentedHash = sha256(presented);
        // Lookup by hash (constant-time not required for index lookup;
        // hash comparison below is timing-safe).
        const device = db.prepare(
            "SELECT * FROM pc_cleaner_devices WHERE tokenHash = ?"
        ).get(presentedHash);

        if (!device || !safeEqualHex(device.tokenHash, presentedHash)) {
            return createErrorResponse(res, 401, "DEVICE_AUTH_INVALID",
                "Device token is invalid.");
        }
        if (device.status !== "active") {
            return createErrorResponse(res, 403, "DEVICE_REVOKED",
                "This device has been revoked.");
        }
        if (new Date(device.tokenExpiresAt).getTime() < Date.now()) {
            return createErrorResponse(res, 401, "DEVICE_TOKEN_EXPIRED",
                "Device token has expired. Re-pair the device.");
        }

        // Touch lastSeenAt (best effort).
        try {
            db.prepare("UPDATE pc_cleaner_devices SET lastSeenAt = ? WHERE deviceId = ?")
                .run(nowIso(), device.deviceId);
        } catch (e) { /* non-fatal */ }

        req.pcCleanerDevice = device;
        next();
    };
}

/* ------------------------------------------------------------
 * ROUTER FACTORY
 * ------------------------------------------------------------ */

function createDeviceRouter(db, app) {
    initDeviceTables(db);
    initAuditTable(db);
    const router = express.Router();
    const deviceAuth = authenticateDevice(db);

    /* --------------------------------------------------------
     * CSRF PROTECTION (double-submit) for web endpoints
     * -------------------------------------------------------- */

    const getCsrfToken = app.locals.generatePcCleanerCsrfToken;
    const validateCsrfToken = app.locals.validatePcCleanerCsrfToken;
    const rotateCsrfToken = app.locals.rotatePcCleanerCsrfToken;

    function requireCsrf(req, res) {
        if (typeof validateCsrfToken !== "function") {
            createErrorResponse(res, 500, "CSRF_CONFIGURATION_ERROR",
                "CSRF protection is not configured.");
            return false;
        }
        const header = req.headers["x-pc-cleaner-csrf"] || "";
        const bodyToken = req.body && req.body.csrfToken ? String(req.body.csrfToken) : "";
        const token = header || bodyToken;
        if (!token || !validateCsrfToken(req)) {
            createErrorResponse(res, 403, "CSRF_TOKEN_INVALID",
                "CSRF token missing or invalid.");
            return false;
        }
        return true;
    }

    /* --------------------------------------------------------
     * WEB (session-authenticated) ENDPOINTS
     * -------------------------------------------------------- */

    // Helper: require an authenticated web session.
    function requireWebSession(req, res) {
        // server.js injects its own session helpers via locals to avoid
        // a circular dependency between the two modules.
        const getUserSession = req.app.locals.getUserSession;
        if (typeof getUserSession !== "function") {
            createErrorResponse(res, 500, "SESSION_HOOK_MISSING",
                "Session provider not configured.");
            return null;
        }
        const session = getUserSession(req);
        if (!session) {
            createErrorResponse(res, 401, "NO_SESSION",
                "Login required.");
            return null;
        }
        return session;
    }

    // POST /api/pc-cleaner/pairing/create — start a pairing session.
    router.post("/pairing/create", deviceRateLimiter, (req, res) => {
        try {
            if (!requireCsrf(req, res)) return;
            const session = requireWebSession(req, res);
            if (!session) return;

            const code = generatePairingCode();
            const createdAt = nowIso();
            const expiresAt = new Date(Date.now() + PAIRING_CODE_TTL_MS).toISOString();

            db.prepare(
                `INSERT INTO pc_cleaner_pairing_codes (code, ownerSessionId, createdAt, expiresAt)
                 VALUES (?, ?, ?, ?)`
            ).run(code, session.sessionId, createdAt, expiresAt);

            const base = publicBaseUrl();
            if (!base && process.env.NODE_ENV === "production") {
                return createErrorResponse(res, 500, "SERVER_CONFIG_ERROR",
                    "PC_CLEANER_PUBLIC_BASE_URL not configured. Pairing QR codes cannot be generated.");
            }
            const qrBase = base || `${req.protocol}://${req.get("host")}`;

            // QR payload scanned by the native agent. Contains the public
            // HTTPS origin plus the one-time code — no secrets beyond the
            // short-lived code itself.
            const qrPayload = JSON.stringify({
                v: 1,
                app: "webzonebw-pc-cleaner",
                host: qrBase,
                code
            });

            auditLog(db, session.sessionId, null, "PAIRING_CREATE", code, "success",
                req.ip || req.connection.remoteAddress);

            res.json({
                success: true,
                pairingCode: code,
                expiresAt,
                qrPayload
            });
        } catch (error) {
            createErrorResponse(res, 500, "PAIRING_CREATE_FAILED", error.message);
        }
    });

    // GET /api/pc-cleaner/devices — list devices owned by this session.
    router.get("/devices", deviceRateLimiter, (req, res) => {
        try {
            const session = requireWebSession(req, res);
            if (!session) return;

            const devices = db.prepare(
                `SELECT deviceId, platform, deviceName, model, osVersion, appVersion,
                        status, capabilities, permissions, createdAt, lastSeenAt
                 FROM pc_cleaner_devices
                 WHERE ownerSessionId = ? AND status = 'active'
                 ORDER BY lastSeenAt DESC`
            ).all(session.sessionId);

            const enriched = devices.map(d => {
                let caps = [], perms = {};
                try { caps = JSON.parse(d.capabilities || "[]"); } catch (e) {}
                try { perms = JSON.parse(d.permissions || "{}"); } catch (e) {}
                const online = d.lastSeenAt &&
                    (Date.now() - new Date(d.lastSeenAt).getTime()) < 5 * 60 * 1000;
                return {
                    deviceId: d.deviceId,
                    platform: d.platform,
                    deviceName: d.deviceName,
                    model: d.model,
                    osVersion: d.osVersion,
                    appVersion: d.appVersion,
                    capabilities: caps,
                    permissions: perms,
                    online: Boolean(online),
                    lastSeenAt: d.lastSeenAt,
                    createdAt: d.createdAt
                };
            });

            res.json({ success: true, devices: enriched });
        } catch (error) {
            createErrorResponse(res, 500, "DEVICE_LIST_FAILED", error.message);
        }
    });

    // POST /api/pc-cleaner/device/revoke — revoke a paired device.
    router.post("/device/revoke", deviceRateLimiter, (req, res) => {
        try {
            if (!requireCsrf(req, res)) return;
            const session = requireWebSession(req, res);
            if (!session) return;

            const { deviceId } = req.body || {};
            if (!deviceId || typeof deviceId !== "string" || deviceId.length > 64) {
                return createErrorResponse(res, 400, "MISSING_DEVICE_ID",
                    "deviceId is required.");
            }

            const device = db.prepare(
                "SELECT * FROM pc_cleaner_devices WHERE deviceId = ? AND ownerSessionId = ?"
            ).get(deviceId, session.sessionId);
            if (!device) {
                return createErrorResponse(res, 404, "DEVICE_NOT_FOUND",
                    "Device not found for this account.");
            }

            db.prepare("UPDATE pc_cleaner_devices SET status = 'revoked' WHERE deviceId = ?")
                .run(deviceId);
            // Cancel any pending commands for the revoked device.
            db.prepare(
                `UPDATE pc_cleaner_device_commands
                 SET status = 'cancelled', completedAt = ?
                 WHERE deviceId = ? AND status = 'pending'`
            ).run(nowIso(), deviceId);

            auditLog(db, session.sessionId, deviceId, "DEVICE_REVOKE", deviceId, "success",
                req.ip || req.connection.remoteAddress);

            res.json({ success: true, revoked: deviceId });
        } catch (error) {
            createErrorResponse(res, 500, "DEVICE_REVOKE_FAILED", error.message);
        }
    });

    // POST /api/pc-cleaner/device/command — queue a command for a device.
    router.post("/device/command", deviceRateLimiter, (req, res) => {
        try {
            if (!requireCsrf(req, res)) return;
            const session = requireWebSession(req, res);
            if (!session) return;

            const { deviceId, type, payload } = req.body || {};
            const allowedTypes = ["storage-analysis", "scan", "cleanup", "ping", "rotate-token"];

            if (!deviceId || typeof deviceId !== "string" || deviceId.length > 64) {
                return createErrorResponse(res, 400, "MISSING_DEVICE_ID",
                    "deviceId is required.");
            }
            if (!allowedTypes.includes(type)) {
                return createErrorResponse(res, 400, "INVALID_COMMAND_TYPE",
                    `type must be one of: ${allowedTypes.join(", ")}`);
            }

            const device = db.prepare(
                `SELECT * FROM pc_cleaner_devices
                 WHERE deviceId = ? AND ownerSessionId = ? AND status = 'active'`
            ).get(deviceId, session.sessionId);
            if (!device) {
                return createErrorResponse(res, 404, "DEVICE_NOT_FOUND",
                    "Active device not found for this account.");
            }

            // Destructive commands require the user's confirmed flag, which
            // the web UI sets only after an explicit confirmation dialog.
            if (type === "cleanup" && !(req.body && req.body.confirm === true)) {
                return createErrorResponse(res, 400, "CONFIRMATION_REQUIRED",
                    "Explicit confirmation is required before cleanup.", {
                    requiresConfirm: true
                });
            }

            const pendingCount = db.prepare(
                `SELECT COUNT(*) AS c FROM pc_cleaner_device_commands
                 WHERE deviceId = ? AND status = 'pending'`
            ).get(deviceId).c;
            if (pendingCount >= MAX_PENDING_COMMANDS_PER_DEVICE) {
                return createErrorResponse(res, 429, "COMMAND_QUEUE_FULL",
                    "Device command queue is full. Wait for pending commands to complete.");
            }

            const commandId = newId("PCCMD");
            db.prepare(
                `INSERT INTO pc_cleaner_device_commands
                 (commandId, deviceId, ownerSessionId, type, payload, status, createdAt)
                 VALUES (?, ?, ?, ?, ?, 'pending', ?)`
            ).run(commandId, deviceId, session.sessionId, type,
                JSON.stringify(payload || {}), nowIso());

            auditLog(db, session.sessionId, deviceId, "DEVICE_COMMAND", type, "queued",
                req.ip || req.connection.remoteAddress);

            res.json({
                success: true,
                commandId,
                deviceId,
                note: "Command queued. The device will fetch it on its next poll."
            });
        } catch (error) {
            createErrorResponse(res, 500, "DEVICE_COMMAND_FAILED", error.message);
        }
    });

    // GET /api/pc-cleaner/device/command/:commandId — poll result (web).
    router.get("/device/command/:commandId", deviceRateLimiter, (req, res) => {
        try {
            const session = requireWebSession(req, res);
            if (!session) return;

            const row = db.prepare(
                `SELECT * FROM pc_cleaner_device_commands
                 WHERE commandId = ? AND ownerSessionId = ?`
            ).get(req.params.commandId, session.sessionId);
            if (!row) {
                return createErrorResponse(res, 404, "COMMAND_NOT_FOUND",
                    "Command not found.");
            }
            let payload = {}, result = {};
            try { payload = JSON.parse(row.payload || "{}"); } catch (e) {}
            try { result = JSON.parse(row.result || "{}"); } catch (e) {}
            res.json({
                success: true,
                commandId: row.commandId,
                type: row.type,
                status: row.status,
                payload,
                result,
                createdAt: row.createdAt,
                deliveredAt: row.deliveredAt,
                completedAt: row.completedAt
            });
        } catch (error) {
            createErrorResponse(res, 500, "COMMAND_STATUS_FAILED", error.message);
        }
    });

    /* --------------------------------------------------------
     * DEVICE (token-authenticated) ENDPOINTS
     * -------------------------------------------------------- */

    // POST /api/pc-cleaner/device/register — exchange pairing code for a token.
    // Deliberately NOT behind deviceAuth: this is the bootstrap step.
    router.post("/device/register", deviceRateLimiter, async (req, res) => {
        try {
            const { code, platform, deviceName, model, osVersion, appVersion,
                    capabilities, permissions } = req.body || {};

            if (!code || typeof code !== "string" || code.length !== 8) {
                return createErrorResponse(res, 400, "INVALID_PAIRING_CODE",
                    "A valid 8-character pairing code is required.");
            }
            if (!["android", "ios", "windows"].includes(platform)) {
                return createErrorResponse(res, 400, "INVALID_PLATFORM",
                    "platform must be 'android', 'ios' or 'windows'.");
            }

            const pairing = db.prepare(
                "SELECT * FROM pc_cleaner_pairing_codes WHERE code = ?"
            ).get(String(code).toUpperCase());

            if (!pairing) {
                return createErrorResponse(res, 404, "PAIRING_CODE_INVALID",
                    "Pairing code not recognized.");
            }
            if (pairing.usedAt) {
                return createErrorResponse(res, 409, "PAIRING_CODE_USED",
                    "Pairing code already used.");
            }
            if (new Date(pairing.expiresAt).getTime() < Date.now()) {
                return createErrorResponse(res, 410, "PAIRING_CODE_EXPIRED",
                    "Pairing code has expired. Create a new one from the website.");
            }

            // Capabilities/permissions are reported by the agent but are
            // validated server-side against a strict allowlist so a
            // malicious client cannot invent OS-level powers.
            const ALLOWED_CAPS = [
                "storage-analysis", "scan-saf", "cleanup-saf",
                "duplicates-saf", "cache-inspect", "media-store",
                "app-storage-report", "user-approved-delete",
                // Windows agent (desktop) capabilities
                "scan", "cleanup", "duplicates", "startup-apps",
                "disk-health", "recycle-bin", "network-diagnostics",
                "security-status", "update-status"
            ];
            let caps = [];
            if (Array.isArray(capabilities)) {
                caps = capabilities.filter(c => ALLOWED_CAPS.includes(c)).slice(0, 16);
            }
            let perms = {};
            if (permissions && typeof permissions === "object") {
                for (const key of Object.keys(permissions).slice(0, 16)) {
                    if (/^[a-zA-Z0-9_.-]{1,64}$/.test(key)) {
                        perms[key] = permissions[key] === true;
                    }
                }
            }

            const deviceId = newId("PCDEV");
            const rawToken = crypto.randomBytes(32).toString("base64url");
            const tokenExpiresAt = new Date(
                Date.now() + DEVICE_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000
            ).toISOString();

            db.prepare(
                `INSERT INTO pc_cleaner_devices
                 (deviceId, ownerSessionId, platform, deviceName, model, osVersion,
                  appVersion, status, capabilities, permissions, tokenHash,
                  tokenExpiresAt, createdAt, lastSeenAt)
                 VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?)`
            ).run(
                deviceId, pairing.ownerSessionId, platform,
                String(deviceName || "").slice(0, 64) || null,
                String(model || "").slice(0, 64) || null,
                String(osVersion || "").slice(0, 32) || null,
                String(appVersion || "").slice(0, 32) || null,
                JSON.stringify(caps), JSON.stringify(perms),
                sha256(rawToken), tokenExpiresAt, nowIso(), nowIso()
            );

            auditLog(db, pairing.ownerSessionId, deviceId, "DEVICE_REGISTER", platform, "success",
                req.ip || req.connection.remoteAddress);

            // Mark the code as used (single-use guarantee).
            db.prepare(
                `UPDATE pc_cleaner_pairing_codes
                 SET usedAt = ?, usedByDeviceId = ? WHERE code = ?`
            ).run(nowIso(), deviceId, pairing.code);

            res.json({
                success: true,
                deviceId,
                deviceToken: rawToken,          // shown once; only hash stored
                tokenExpiresAt,
                pollIntervalMs: 15000
            });
        } catch (error) {
            createErrorResponse(res, 500, "DEVICE_REGISTER_FAILED", error.message);
        }
    });

    // POST /api/pc-cleaner/device/poll — fetch pending commands.
    router.post("/device/poll", deviceRateLimiter, deviceAuth, (req, res) => {
        try {
            const device = req.pcCleanerDevice;

            // Expire stale pending commands before delivering.
            const cutoff = new Date(Date.now() - COMMAND_TTL_MS).toISOString();
            db.prepare(
                `UPDATE pc_cleaner_device_commands
                 SET status = 'expired', completedAt = ?
                 WHERE deviceId = ? AND status = 'pending' AND createdAt < ?`
            ).run(nowIso(), device.deviceId, cutoff);

            const commands = db.prepare(
                `SELECT commandId, type, payload, createdAt
                 FROM pc_cleaner_device_commands
                 WHERE deviceId = ? AND status = 'pending'
                 ORDER BY createdAt ASC LIMIT 5`
            ).all(device.deviceId);

            const markDelivered = db.prepare(
                `UPDATE pc_cleaner_device_commands
                 SET status = 'delivered', deliveredAt = ?
                 WHERE commandId = ? AND status = 'pending'`
            );

            const out = commands.map(c => {
                markDelivered.run(nowIso(), c.commandId);
                let payload = {};
                try { payload = JSON.parse(c.payload || "{}"); } catch (e) {}
                return {
                    commandId: c.commandId,
                    type: c.type,
                    payload,
                    createdAt: c.createdAt
                };
            });

            res.json({ success: true, commands: out, serverTime: nowIso() });
        } catch (error) {
            createErrorResponse(res, 500, "DEVICE_POLL_FAILED", error.message);
        }
    });

    // POST /api/pc-cleaner/device/result — submit a command result.
    router.post("/device/result", deviceRateLimiter, deviceAuth, (req, res) => {
        try {
            const device = req.pcCleanerDevice;
            const { commandId, status, result } = req.body || {};

            if (!commandId || typeof commandId !== "string" || commandId.length > 64) {
                return createErrorResponse(res, 400, "MISSING_COMMAND_ID",
                    "commandId is required.");
            }
            if (!["completed", "failed"].includes(status)) {
                return createErrorResponse(res, 400, "INVALID_STATUS",
                    "status must be 'completed' or 'failed'.");
            }

            const serialized = JSON.stringify(result || {});
            if (serialized.length > MAX_PAYLOAD_BYTES) {
                return createErrorResponse(res, 413, "RESULT_TOO_LARGE",
                    "Result payload exceeds the maximum allowed size.");
            }

            const command = db.prepare(
                `SELECT * FROM pc_cleaner_device_commands
                 WHERE commandId = ? AND deviceId = ?`
            ).get(commandId, device.deviceId);
            if (!command) {
                return createErrorResponse(res, 404, "COMMAND_NOT_FOUND",
                    "Command not found for this device.");
            }
            if (command.status === "completed" || command.status === "failed") {
                // Idempotent: repeat submissions are acknowledged but ignored.
                return res.json({ success: true, ignored: true });
            }

            db.prepare(
                `UPDATE pc_cleaner_device_commands
                 SET status = ?, result = ?, completedAt = ?
                 WHERE commandId = ?`
            ).run(status, serialized, nowIso(), commandId);

            res.json({ success: true, recorded: true });
        } catch (error) {
            createErrorResponse(res, 500, "DEVICE_RESULT_FAILED", error.message);
        }
    });

    // POST /api/pc-cleaner/device/permissions — update permission status.
    router.post("/device/permissions", deviceRateLimiter, deviceAuth, (req, res) => {
        try {
            const device = req.pcCleanerDevice;
            const { permissions } = req.body || {};
            if (!permissions || typeof permissions !== "object") {
                return createErrorResponse(res, 400, "INVALID_PERMISSIONS",
                    "permissions object is required.");
            }
            const perms = {};
            for (const key of Object.keys(permissions).slice(0, 16)) {
                if (/^[a-zA-Z0-9_.-]{1,64}$/.test(key)) {
                    perms[key] = permissions[key] === true;
                }
            }
            db.prepare("UPDATE pc_cleaner_devices SET permissions = ? WHERE deviceId = ?")
                .run(JSON.stringify(perms), device.deviceId);
            res.json({ success: true, permissions: perms });
        } catch (error) {
            createErrorResponse(res, 500, "DEVICE_PERMS_FAILED", error.message);
        }
    });

    // POST /api/pc-cleaner/device/token/rotate — rotate device token.
    // Returns a new raw token (shown once) and updates the stored hash.
    router.post("/device/token/rotate", deviceRateLimiter, deviceAuth, (req, res) => {
        try {
            const device = req.pcCleanerDevice;
            const rawToken = crypto.randomBytes(32).toString("base64url");
            const tokenExpiresAt = new Date(
                Date.now() + DEVICE_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000
            ).toISOString();

            db.prepare(
                `UPDATE pc_cleaner_devices
                 SET tokenHash = ?, tokenExpiresAt = ?
                 WHERE deviceId = ?`
            ).run(sha256(rawToken), tokenExpiresAt, device.deviceId);

            auditLog(db, device.ownerSessionId, device.deviceId, "DEVICE_TOKEN_ROTATE", device.deviceId, "success",
                req.ip || req.connection.remoteAddress);

            res.json({
                success: true,
                deviceToken: rawToken,
                tokenExpiresAt,
                note: "Store the new token securely. The old token is invalid immediately."
            });
        } catch (error) {
            createErrorResponse(res, 500, "DEVICE_TOKEN_ROTATE_FAILED", error.message);
        }
    });

    return router;
}

module.exports = { createDeviceRouter };
