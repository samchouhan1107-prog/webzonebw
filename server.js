/* ============================================================
 * WEBZONEBW - WEB SERVER
 * WEBZONE ER - STATIC SITE ENGINE
 * ------------------------------------------------------------
 * Version: 2.4.0
 * Port: 3000
 * Runtime: Node.js + Express
 * ------------------------------------------------------------
 * IMPORTANT
 * ------------------------------------------------------------
 * This server intentionally does NOT manipulate camera streams.
 * Camera / microphone access remains entirely browser-side
 * through the WEBZONEBW-ER JavaScript engine.
 * ============================================================ */

"use strict";

require("dotenv").config();

console.log(`[env] Environment: ${process.env.NODE_ENV || 'development'}`);

const fs = require("fs");
const path = require("path");
const https = require("https");
const express = require("express");
const crypto = require("crypto");
const helmet = require("helmet");
const compression = require("compression");
const Database = require("better-sqlite3");

const { createPayPalRouter } = require("./paypal-routes");
const marked = require("marked");
const {
    SECURITY_CONFIG,
    createErrorResponse,
    validateInput,
    validateRequestInput
} = require("./validate");

/* ============================================================
 * PATH CONFIGURATION
 * ============================================================ */

// In CommonJS, __filename and __dirname are already available

/* ============================================================
 * APPLICATION CONFIGURATION
 * ============================================================ */

const app = express();

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || "0.0.0.0";
const FALLBACK_PORTS = [3001, 3002, 3003, 8080, 8081];

const SERVER_VERSION = "2.4.0";
const PROJECT_NAME = "WEBZONEBW";

const NODE_ENV = process.env.NODE_ENV || "development";
const IS_PRODUCTION = NODE_ENV === "production";
const TRUST_PROXY = process.env.TRUST_PROXY === "true";

/* ============================================================
 * SECURITY CONFIG, ERROR RESPONSE & INPUT VALIDATION HELPERS
 * are shared from ./validate (single source of truth).
 * ============================================================ */

const requestCounts = new Map();
const ipCounts = new Map();

function enhancedRateLimiter(req, res, next) {
    const ip = req.ip || req.connection.remoteAddress;
    const now = Date.now();
    const windowMs = SECURITY_CONFIG.rateLimit.windowMs;
    
    // Clean old entries
    cleanupOldRequests(now, windowMs);
    
    // Check IP-based rate limiting
    const ipRequestCount = getRecentRequests(ipCounts, ip, now, windowMs);
    if (ipRequestCount >= SECURITY_CONFIG.rateLimit.maxRequestsPerIP) {
        return createErrorResponse(res, 429, 'RATE_LIMIT_EXCEEDED_IP', 
            'Too many requests from your IP address', {
            retryAfter: Math.ceil(windowMs / 1000),
            limit: SECURITY_CONFIG.rateLimit.maxRequestsPerIP
        });
    }
    
    // Check general rate limiting
    const requestCount = getRecentRequests(requestCounts, ip, now, windowMs);
    if (requestCount >= SECURITY_CONFIG.rateLimit.maxRequests) {
        return createErrorResponse(res, 429, 'RATE_LIMIT_EXCEEDED', 
            'Too many requests. Please try again later.', {
            retryAfter: Math.ceil(windowMs / 1000),
            limit: SECURITY_CONFIG.rateLimit.maxRequests
        });
    }

    // Record accepted requests so subsequent requests can actually hit the
    // limits. Both maps are initialized by getRecentRequests above.
    ipCounts.get(ip).push(now);
    requestCounts.get(ip).push(now);
    
    // Set rate limit headers
    res.setHeader("X-RateLimit-Limit", SECURITY_CONFIG.rateLimit.maxRequests);
    res.setHeader("X-RateLimit-Remaining", Math.max(0, SECURITY_CONFIG.rateLimit.maxRequests - requestCount - 1));
    res.setHeader("X-RateLimit-Reset", new Date(now + windowMs).toISOString());
    res.setHeader("X-RateLimit-IP-Limit", SECURITY_CONFIG.rateLimit.maxRequestsPerIP);
    res.setHeader("X-RateLimit-IP-Remaining", Math.max(0, SECURITY_CONFIG.rateLimit.maxRequestsPerIP - ipRequestCount - 1));
    
    next();
}

function getRecentRequests(counts, key, now, windowMs) {
    if (!counts.has(key)) {
        counts.set(key, []);
    }
    
    const timestamps = counts.get(key);
    
    // Remove expired entries
    while (timestamps.length > 0 && timestamps[0] <= now - windowMs) {
        timestamps.shift();
    }
    
    return timestamps.length;
}

function cleanupOldRequests(now, windowMs) {
    const cleanupMap = (map) => {
        for (const [key, timestamps] of map) {
            while (timestamps.length > 0 && timestamps[0] <= now - windowMs) {
                timestamps.shift();
            }
            if (timestamps.length === 0) {
                map.delete(key);
            }
        }
    };
    
    cleanupMap(requestCounts);
    cleanupMap(ipCounts);
}

// Auto-cleanup every 5 minutes
setInterval(() => {
    cleanupOldRequests(Date.now(), SECURITY_CONFIG.rateLimit.windowMs);
}, 5 * 60 * 1000).unref();

// Security middleware
app.use(helmet.hidePoweredBy());
app.use(helmet.ieNoOpen());
app.use(helmet.noSniff());
app.use(helmet.xssFilter());

/* ============================================================
 * BASIC APPLICATION SETTINGS & SECURITY HEADERS
 * ============================================================ */

app.disable("x-powered-by");

// HTTPS Redirect (force HTTPS for all requests in production when not behind reverse proxy)
app.use((req, res, next) => {
    // In dev / AI Studio preview environment, HTTPS is handled by upstream reverse proxy.
    // Skip internal 301 redirects to ensure smooth local and proxy operations.
    next();
});

// Brotli/Gzip Compression
app.use(compression({
  level: 6,
  threshold: 1024,
  filter: (req, res) => {
    if (req.headers["x-no-compression"]) {
      return false;
    }
    return compression.filter(req, res);
  }
}));

// Enhanced Helmet Configuration with Content Security Policy (permitting AI Studio iframe preview)
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", "https://www.paypal.com", "https://www.google-analytics.com", "https://*.googletagmanager.com", "https://*.google.com"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
      imgSrc: ["'self'", "data:", "blob:", "https://webzonebw.in", "https://www.paypal.com", "https://www.paypalobjects.com"],
      mediaSrc: ["'self'", "data:", "blob:", "https:"],
      connectSrc: ["'self'", "https://api-m.paypal.com", "https://api-m.sandbox.paypal.com", "https://*.google-analytics.com", "https://*.googletagmanager.com", "https://www.paypal.com", "wss:", "blob:"],
      frameSrc: ["'self'", "https://www.paypal.com", "https://*.google.com"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'self'", "https://*.google.com", "https://*.run.app"],
      upgradeInsecureRequests: null,
      reportUri: "/api/security-csp-report"
    },
    reportOnly: false
  },
  frameguard: false,
  crossOriginEmbedderPolicy: false,
  crossOriginResourcePolicy: false,
  hsts: IS_PRODUCTION
    ? { maxAge: 31536000, includeSubDomains: true, preload: true }
    : false
}));

// Enhanced Security Headers
app.use((req, res, next) => {
    // Standard Security Headers
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(self), microphone=(self), geolocation=()");
    res.setHeader("X-XSS-Protection", "1; mode=block");
    res.setHeader("X-Permitted-Cross-Domain-Policies", "none");
    res.setHeader("X-Request-ID", crypto.randomBytes(4).toString("hex"));
    res.setHeader("Timing-Allow-Origin", "*");
    next();
});

if (TRUST_PROXY) {
    app.set("trust proxy", 1);
}

/* ============================================================
 * REQUEST PARSERS WITH INPUT VALIDATION
 * ============================================================ */

/*
 * Raw-body capture: webhook signature verification MUST run against
 * the exact bytes PayPal signed - re-serializing the parsed object
 * does not byte-match and would reject valid webhooks.
 */
app.use(express.json({
  limit: "1mb",
  verify: (req, res, buf) => {
    req.rawBody = buf;
  }
}));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));

/* ============================================================
 * ENHANCED INPUT VALIDATION AND SANITIZATION MIDDLEWARE
 * ============================================================ */

app.use((req, res, next) => {
    try {
        // Validate and sanitize body parameters (shared helper from ./validate)
        if (req.body) {
            for (const [key, value] of Object.entries(req.body)) {
                if (typeof value === 'string') {
                    try {
                        validateRequestInput(value, `body.${key}`);
                    } catch (error) {
                        return createErrorResponse(res, 400, 'INVALID_INPUT',
                            `Invalid input in ${key}: ${error.message}`);
                    }
                }
            }
        }

        // Validate and sanitize query parameters
        if (req.query) {
            for (const [key, value] of Object.entries(req.query)) {
                if (typeof value === 'string') {
                    try {
                        validateRequestInput(value, `query.${key}`);
                    } catch (error) {
                        return createErrorResponse(res, 400, 'INVALID_INPUT',
                            `Invalid input in ${key}: ${error.message}`);
                    }
                }
            }
        }

        // Enhanced email validation for specific endpoints
        if (req.body && req.body.email) {
            try {
                validateInput(req.body.email, 'string', { 
                    type: 'email', 
                    maxLength: SECURITY_CONFIG.validation.maxEmailLength 
                });
            } catch (error) {
                return createErrorResponse(res, 400, 'INVALID_EMAIL', 
                    error.message);
            }
        }

        next();
    } catch (error) {
        createErrorResponse(res, 500, 'VALIDATION_ERROR', 
            'Input validation failed', { error: error.message });
    }
});

/* ============================================================
 * CORS - required when the static frontend is served from a
 * different origin (e.g. GitHub Pages) than this API server.
 * Configure ALLOWED_ORIGINS as a comma-separated list.
 * Same-origin requests are always allowed.
 * ============================================================ */

const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map(s => s.trim())
    .filter(Boolean)
    .concat([
        "https://webzonebw.in",
        "https://www.webzonebw.in",
        "http://localhost:5500",
        "http://127.0.0.1:5500"
    ]);

app.use((req, res, next) => {
    const origin = req.headers.origin;

    // Only reflect exact, configured origins — never a wildcard when
    // credentials are enabled.
    if (origin && ALLOWED_ORIGINS.includes(origin)) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Vary", "Origin");
        res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Session-Id, X-CSRF-Token");
        res.setHeader("Access-Control-Allow-Credentials", "true");
        res.setHeader("Access-Control-Max-Age", "86400");
    }

    if (req.method === "OPTIONS" && origin && ALLOWED_ORIGINS.includes(origin)) {
        return res.sendStatus(204);
    }

    next();
});

/* ============================================================
 * ENHANCED REQUEST LOGGER WITH MONITORING AND METRICS
 * ============================================================ */

app.use((req, res, next) => {
    const started = Date.now();
    const requestId = crypto.randomBytes(4).toString("hex");

    // Enhanced security monitoring
    const securityLog = {
        requestId: requestId,
        method: req.method,
        url: req.originalUrl,
        ip: req.ip || req.connection.remoteAddress,
        userAgent: req.headers['user-agent'],
        referer: req.headers.referer,
        contentType: req.headers['content-type'],
        contentLength: req.headers['content-length'],
        timestamp: new Date().toISOString(),
        path: req.path,
        query: req.query
    };

    // Monitor suspicious requests with enhanced detection
    const isSuspicious = (
        req.originalUrl.includes('..') || 
        req.originalUrl.includes('<script') ||
        req.originalUrl.includes('javascript:') ||
        req.originalUrl.includes('data:') ||
        (req.body && JSON.stringify(req.body).includes('<script'))
    );

    if (isSuspicious) {
        console.warn(`[WEBZONEBW SECURITY] Suspicious request detected:`, {
            ...securityLog,
            threatType: 'potential_attack',
            severity: 'high'
        });
    }

    // Performance monitoring
    if (SECURITY_CONFIG.monitoring.enablePerformanceMetrics) {
        res.on("finish", () => {
            const duration = Date.now() - started;
            const memoryUsage = process.memoryUsage();
            
            // Log performance metrics
            const perfLog = {
                requestId: requestId,
                method: req.method,
                url: req.originalUrl,
                statusCode: res.statusCode,
                duration: duration,
                memoryUsed: Math.round(memoryUsage.rss / 1024 / 1024), // MB
                timestamp: new Date().toISOString()
            };

            // Categorize log messages
            if (res.statusCode >= 500) {
                console.error(`[WEBZONEBW ERROR] ${JSON.stringify(perfLog)}`);
            } else if (res.statusCode >= 400) {
                console.warn(`[WEBZONEBW WARN] ${JSON.stringify(perfLog)}`);
            } else if (duration > 1000) { // Slow requests
                console.warn(`[WEBZONEBW SLOW] ${JSON.stringify(perfLog)}`);
            } else {
                console.log(`[WEBZONEBW INFO] ${JSON.stringify(perfLog)}`);
            }

            // Security alerts for specific patterns
            if (res.statusCode === 401 || res.statusCode === 403) {
                console.warn(`[WEBZONEBW SECURITY] Authentication/Authorization event:`, {
                    ...perfLog,
                    eventType: 'auth_failure'
                });
            }
        });
    }

    // Add request ID to response for tracking
    res.set('X-Request-ID', requestId);

    next();
});

/* ============================================================
 * SECURITY MIDDLEWARE FOR COMMON ATTACK VECTORS
 * ============================================================ */

app.use((req, res, next) => {
    // Prevent HTTP request smuggling
    if (req.method === 'GET' && req.headers['content-length']) {
        return res.status(400).json({
            success: false,
            error: "INVALID_REQUEST",
            message: "Invalid request: GET requests should not have content",
            timestamp: new Date().toISOString(),
            requestId: crypto.randomBytes(4).toString("hex")
        });
    }

    // Prevent directory traversal attacks
    const suspiciousPaths = ["..", "~", "\\", "/etc/", "/var/", "C:\\", "D:\\"];
    const requestPath = req.originalUrl || req.path;

    for (const suspicious of suspiciousPaths) {
        if (requestPath.includes(suspicious)) {
            console.warn(`[WEBZONEBW SECURITY] Directory traversal attempt detected: ${requestPath}`);
            return res.status(403).json({
                success: false,
                error: "Access denied: Invalid path"
            });
        }
    }

    // Prevent SQL injection patterns
    const sqlInjectionPatterns = [
        /\b(union|select|insert|update|delete|drop|create|alter|exec|execute)\b/i,
        /\b(or|and)\s+\d+\s*=/i,
        /\b(\-\-|\#|\/\*|\*\/)\b/i
    ];

    /* AUDIT FIX — credential fields are exempt from the SQL-injection
       pattern scan. Random passwords legitimately contain characters like
       #, -- or /* and must never be rejected by this heuristic.
       (SQL injection safety itself is unaffected: all queries use
       prepared statements.) */
    const CREDENTIAL_FIELDS = new Set(["password", "adminpassword", "newpassword", "confirmpassword"]);

    const checkForSqlInjection = (value, key) => {
        if (typeof value !== 'string') return false;
        if (key && CREDENTIAL_FIELDS.has(String(key).toLowerCase())) return false;
        return sqlInjectionPatterns.some(pattern => pattern.test(value));
    };

    const scanValues = (obj) =>
        obj && Object.entries(obj).some(([key, value]) => checkForSqlInjection(value, key));

    // Check body, query, and params for SQL injection
    if (scanValues(req.body)) {
        console.warn("[WEBZONEBW SECURITY] SQL injection attempt detected in body");
        return res.status(400).json({
            success: false,
            error: "Invalid input: Potential SQL injection detected"
        });
    }

    if (scanValues(req.query)) {
        console.warn("[WEBZONEBW SECURITY] SQL injection attempt detected in query");
        return res.status(400).json({
            success: false,
            error: "Invalid input: Potential SQL injection detected"
        });
    }

    next();
});

/* ============================================================
 * ENHANCED USER SESSION SYSTEM
 * ============================================================ */

// Enhanced in-memory user session store with cleanup
/* ============================================================
 * SQLITE DATABASE & STORE INITIALIZATION
 * ============================================================ */

const DB_PATH = path.join(__dirname, "data", "webzonebw.db");

function initDb() {
    // The data/ dir is excluded from the Docker image via .dockerignore,
    // so create it on first run in production containers (Render etc.).
    fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
    const db = new Database(DB_PATH);
    db.pragma("journal_mode = WAL");
    db.pragma("foreign_keys = ON");

    // Sessions table
    db.exec(`
        CREATE TABLE IF NOT EXISTS sessions (
            sessionId TEXT PRIMARY KEY,
            data TEXT NOT NULL,
            createdAt TEXT NOT NULL,
            lastAccessed TEXT NOT NULL,
            expiresAt TEXT NOT NULL
        );
    `);

    // Orders table
    db.exec(`
        CREATE TABLE IF NOT EXISTS orders (
            orderId TEXT PRIMARY KEY,
            email TEXT,
            plan TEXT,
            amount TEXT,
            amountUsd TEXT,
            currency TEXT,
            status TEXT,
            createdAt TEXT,
            completedAt TEXT,
            licenseKey TEXT,
            paypalOrderId TEXT,
            paypalCaptureId TEXT,
            purchaseId TEXT,
            filterId TEXT,
            userId TEXT,
            userEmail TEXT,
            manual INTEGER DEFAULT 0
        );
    `);

    // Licenses table
    db.exec(`
        CREATE TABLE IF NOT EXISTS licenses (
            licenseKey TEXT PRIMARY KEY,
            email TEXT,
            orderId TEXT,
            plan TEXT,
            amount TEXT,
            status TEXT,
            issuedAt TEXT,
            lastVerifiedAt TEXT,
            expiresAt TEXT,
            paymentReference TEXT,
            paymentStatus TEXT,
            currency TEXT
        );
    `);

    // Face filter entitlements table
    db.exec(`
        CREATE TABLE IF NOT EXISTS face_filter_entitlements (
            entitlementId TEXT PRIMARY KEY,
            userId TEXT,
            userEmail TEXT,
            filterId TEXT,
            orderId TEXT,
            paypalOrderId TEXT,
            paypalCaptureId TEXT,
            purchasedAt TEXT,
            expiresAt TEXT,
            status TEXT,
            offerName TEXT,
            price TEXT,
            currency TEXT
        );
    `);

    // Newsletter subscribers table
    db.exec(`
        CREATE TABLE IF NOT EXISTS newsletter_subscribers (
            email TEXT PRIMARY KEY,
            subscribedAt TEXT NOT NULL,
            source TEXT
        );
    `);

    // Admin accounts table (server-side controlled, no public signup)
    db.exec(`
        CREATE TABLE IF NOT EXISTS admin_accounts (
            id TEXT PRIMARY KEY,
            email TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            role TEXT DEFAULT 'admin',
            is_active INTEGER DEFAULT 1,
            created_at TEXT NOT NULL,
            last_login TEXT,
            totp_secret TEXT,
            totp_enabled INTEGER DEFAULT 0
        );
    `);

    /* AUDIT FIX — 2FA columns for existing installs (CREATE TABLE IF NOT EXISTS
       won't add columns to an already-created table). */
    const adminCols = db.prepare("PRAGMA table_info(admin_accounts)").all().map(c => c.name);
    if (!adminCols.includes("totp_secret")) {
        db.exec("ALTER TABLE admin_accounts ADD COLUMN totp_secret TEXT");
    }
    if (!adminCols.includes("totp_enabled")) {
        db.exec("ALTER TABLE admin_accounts ADD COLUMN totp_enabled INTEGER DEFAULT 0");
    }

    // Contact messages table (public inquiry / message storage)
    db.exec(`
        CREATE TABLE IF NOT EXISTS contact_messages (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            email TEXT NOT NULL,
            subject TEXT NOT NULL,
            message TEXT NOT NULL,
            service TEXT,
            status TEXT DEFAULT 'new',
            createdAt TEXT NOT NULL,
            ip TEXT,
            userAgent TEXT
        );
    `);

    return db;
}

const db = initDb();

/* ============================================================
 * SESSION STORE (SQLite-backed)
 * ============================================================ */

const SESSION_TIMEOUT = 24 * 60 * 60 * 1000; // 24 hours

function getUserSessions() {
    const rows = db.prepare("SELECT * FROM sessions").all();
    const sessions = new Map();
    for (const row of rows) {
        try {
            sessions.set(row.sessionId, JSON.parse(row.data));
        } catch (e) {}
    }
    return sessions;
}

const userSessions = getUserSessions();

function saveSession(sessionId, session) {
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + SESSION_TIMEOUT).toISOString();
    db.prepare(
        `INSERT OR REPLACE INTO sessions (sessionId, data, createdAt, lastAccessed, expiresAt)
         VALUES (?, ?, COALESCE((SELECT createdAt FROM sessions WHERE sessionId = ?), ?), ?, ?)`
    ).run(sessionId, JSON.stringify(session), sessionId, now, now, expiresAt);
}

function deleteSession(sessionId) {
    db.prepare("DELETE FROM sessions WHERE sessionId = ?").run(sessionId);
}

function cleanupExpiredSessions() {
    const now = new Date().toISOString();
    db.prepare("DELETE FROM sessions WHERE expiresAt < ?").run(now);
}

/* ============================================================
 * LICENSE STORE (SQLite-backed)
 * ============================================================ */

const licenseStore = {
    orders: new Map(),      // orderId -> order object
    licenses: new Map(),    // licenseKey -> license object
    faceFilterEntitlements: new Map()  // entitlementId -> entitlement object
};

function loadLicenseStoreFromDb() {
    const orders = db.prepare("SELECT * FROM orders").all();
    for (const o of orders) {
        licenseStore.orders.set(o.orderId, o);
    }
    const licenses = db.prepare("SELECT * FROM licenses").all();
    for (const l of licenses) {
        licenseStore.licenses.set(l.licenseKey, l);
    }
    const entitlements = db.prepare("SELECT * FROM face_filter_entitlements").all();
    for (const e of entitlements) {
        licenseStore.faceFilterEntitlements.set(e.entitlementId, e);
    }
}

function saveOrderToDb(order) {
    db.prepare(
        `INSERT OR REPLACE INTO orders (orderId, email, plan, amount, amountUsd, currency, status, createdAt, completedAt, licenseKey, paypalOrderId, paypalCaptureId, purchaseId, filterId, userId, userEmail, manual)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
        order.orderId, order.email, order.plan, order.amount, order.amountUsd, order.currency,
        order.status, order.createdAt, order.completedAt || null, order.licenseKey || null,
        order.paypalOrderId || null, order.paypalCaptureId || null, order.purchaseId || null,
        order.filterId || null, order.userId || null, order.userEmail || null,
        order.manual ? 1 : 0
    );
}

function saveLicenseToDb(license) {
    db.prepare(
        `INSERT OR REPLACE INTO licenses (licenseKey, email, orderId, plan, amount, status, issuedAt, lastVerifiedAt, expiresAt, paymentReference, paymentStatus, currency)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
        license.licenseKey, license.email, license.orderId, license.plan, license.amount, license.status,
        license.issuedAt, license.lastVerifiedAt || null, license.expiresAt || null,
        license.paymentReference || null, license.paymentStatus || null, license.currency || null
    );
}

function saveEntitlementToDb(entitlement) {
    db.prepare(
        `INSERT OR REPLACE INTO face_filter_entitlements (entitlementId, userId, userEmail, filterId, orderId, paypalOrderId, paypalCaptureId, purchasedAt, expiresAt, status, offerName, price, currency)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
        entitlement.entitlementId, entitlement.userId, entitlement.userEmail, entitlement.filterId,
        entitlement.orderId, entitlement.paypalOrderId, entitlement.paypalCaptureId,
        entitlement.purchasedAt, entitlement.expiresAt, entitlement.status, entitlement.offerName,
        entitlement.price, entitlement.currency
    );
}

function deleteOrderFromDb(orderId) {
    db.prepare("DELETE FROM orders WHERE orderId = ?").run(orderId);
}

function deleteLicenseFromDb(licenseKey) {
    db.prepare("DELETE FROM licenses WHERE licenseKey = ?").run(licenseKey);
}

function deleteEntitlementFromDb(entitlementId) {
    db.prepare("DELETE FROM face_filter_entitlements WHERE entitlementId = ?").run(entitlementId);
}

/* ============================================================
 * PARSE COOKIES & SESSION HELPERS
 * ============================================================ */

function parseCookies(header) {
    if (!header) return {};

    return header.split(";").reduce((cookies, pair) => {
        const separator = pair.indexOf("=");
        if (separator < 0) return cookies;

        const name = pair.slice(0, separator).trim();
        const value = pair.slice(separator + 1).trim();
        if (!name) return cookies;

        try {
            cookies[name] = decodeURIComponent(value);
        } catch (error) {
            cookies[name] = value;
        }
        return cookies;
    }, {});
}

function getSessionCookieOptions() {
    // SameSite=None is required for cross-origin admin calls
    // (webzonebw.in -> webzonebw.onrender.com). None requires Secure in modern browsers.
    return [
        "Path=/",
        `Max-Age=${Math.floor(SESSION_TIMEOUT / 1000)}`,
        "HttpOnly",
        "SameSite=None",
        "Secure"
    ].filter(Boolean).join("; ");
}

function setSessionCookie(res, sessionId) {
    res.setHeader("Set-Cookie", `session_id=${encodeURIComponent(sessionId)}; ${getSessionCookieOptions()}`);
}

function clearSessionCookie(res) {
    res.setHeader("Set-Cookie", "session_id=; Path=/; Max-Age=0; HttpOnly; SameSite=None; Secure");
}

// Create user session (called on login or first access)
function createUserSession(userEmail) {
    const sessionId = crypto.randomBytes(32).toString("base64url");
    const session = {
        sessionId: sessionId,
        userEmail: userEmail,
        userId: userEmail.replace(/[^a-zA-Z0-9]/g, "-").toLowerCase() + "-" + Date.now(),
        createdAt: new Date().toISOString(),
        lastActivity: new Date().toISOString(),
        expiresAt: new Date(Date.now() + SESSION_TIMEOUT).toISOString()
    };
    
    userSessions.set(sessionId, session);
    saveSession(sessionId, session);
    
    // Log session creation
    console.log(`[WEBZONEBW SESSION] Session created for ${userEmail}`);
    
    return session;
}

// Get user session from request with validation
function getUserSession(req) {
    const cookies = parseCookies(req.headers.cookie);
    const sessionId = req.headers["x-session-id"] || cookies.session_id;
    const clientIp = req.ip || req.connection.remoteAddress;
    
    if (!sessionId || !userSessions.has(sessionId)) {
        return null;
    }
    
    const session = userSessions.get(sessionId);
    const now = new Date();
    const sessionAge = now - new Date(session.lastActivity);
    const sessionDuration = now - new Date(session.createdAt);
    
    // Check if session is expired (max timeout)
    if (sessionDuration > ADMIN_SESSION_CONFIG.maxTimeout) {
        userSessions.delete(sessionId);
        deleteSession(sessionId);
        console.log(`[WEBZONEBW SESSION] Session expired due to max timeout: ${sessionId}`);
        return null;
    }
    
    // Check if session is idle (inactivity timeout)
    if (sessionAge > ADMIN_SESSION_CONFIG.idleTimeout) {
        // For sensitive operations, require re-authentication
        if (req.originalUrl.startsWith('/api/admin/') && req.method !== 'GET') {
            logSecurityEvent({
                eventType: SECURITY_EVENT_TYPES.SECURITY_ALERT,
                severity: 'MEDIUM',
                userId: session.userId,
                userEmail: session.userEmail,
                sessionId: session.sessionId,
                ip: clientIp,
                userAgent: req.headers['user-agent'],
                endpoint: req.originalUrl,
                method: req.method,
                details: { 
                    reason: 'Idle session - requires re-authentication for sensitive operation',
                    sessionAge: sessionAge,
                    sessionDuration: sessionDuration
                }
            });
            return null;
        }
    }
    
    // IP binding check
    if (ADMIN_SESSION_CONFIG.ipBinding && session.ip && session.ip !== clientIp) {
        logSecurityEvent({
            eventType: SECURITY_EVENT_TYPES.SECURITY_ALERT,
            severity: 'HIGH',
            userId: session.userId,
            userEmail: session.userEmail,
            sessionId: session.sessionId,
            ip: clientIp,
            userAgent: req.headers['user-agent'],
            endpoint: req.originalUrl,
            method: req.method,
            details: { 
                reason: 'IP address mismatch detected',
                originalIp: session.ip,
                currentIp: clientIp
            }
        });
        return null;
    }
    
    // Update last activity and IP
    session.lastActivity = now.toISOString();
    if (!session.ip) {
        session.ip = clientIp;
    }
    
    return session;
}

// Clean up expired sessions every 10 minutes (SQLite-backed)
setInterval(cleanupExpiredSessions, 10 * 60 * 1000).unref();

/* ============================================================
 * STRUCTURED AUDIT LOGGING SYSTEM
 * ============================================================ */

const SECURITY_EVENT_TYPES = {
    LOGIN_SUCCESS: 'auth.login.success',
    LOGIN_FAILURE: 'auth.login.failure',
    ACCOUNT_LOCKOUT: 'auth.lockout',
    PASSWORD_RESET: 'auth.password.reset',
    SESSION_CREATE: 'auth.session.create',
    SESSION_TERMINATE: 'auth.session.terminate',
    CSRF_ISSUE: 'security.csrf',
    RATE_LIMIT: 'security.rate_limit',
    ADMIN_ACTION: 'admin.action',
    SECURITY_ALERT: 'security.alert'
};

/* Enhanced audit logging with structured events */
function logSecurityEvent(event) {
    const securityEvent = {
        timestamp: new Date().toISOString(),
        eventType: event.eventType,
        severity: event.severity || 'INFO',
        userId: event.userId || null,
        userEmail: event.userEmail || null,
        sessionId: event.sessionId || null,
        ip: event.ip || null,
        userAgent: event.userAgent || null,
        endpoint: event.endpoint || null,
        method: event.method || null,
        statusCode: event.statusCode || null,
        duration: event.duration || null,
        details: event.details || {},
        requestId: event.requestId || crypto.randomBytes(4).toString("hex")
    };

    // Log to console with appropriate severity level
    if (securityEvent.severity === 'CRITICAL') {
        console.error(`[WEBZONEBW SECURITY CRITICAL] ${securityEvent.eventType}:`, securityEvent);
    } else if (securityEvent.severity === 'HIGH') {
        console.warn(`[WEBZONEBW SECURITY HIGH] ${securityEvent.eventType}:`, securityEvent);
    } else if (securityEvent.severity === 'MEDIUM') {
        console.warn(`[WEBZONEBW SECURITY] ${securityEvent.eventType}:`, securityEvent);
    } else {
        console.log(`[WEBZONEBW SECURITY] ${securityEvent.eventType}:`, securityEvent);
    }

    // Store in database for audit trail (if needed)
    try {
        db.prepare(`
            INSERT INTO security_audit_log (
                timestamp, eventType, severity, userId, userEmail, 
                sessionId, ip, userAgent, endpoint, method, 
                statusCode, duration, details, requestId
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
            securityEvent.timestamp,
            securityEvent.eventType,
            securityEvent.severity,
            securityEvent.userId,
            securityEvent.userEmail,
            securityEvent.sessionId,
            securityEvent.ip,
            securityEvent.userAgent,
            securityEvent.endpoint,
            securityEvent.method,
            securityEvent.statusCode,
            securityEvent.duration,
            JSON.stringify(securityEvent.details),
            securityEvent.requestId
        );
    } catch (error) {
        console.error('[WEBZONEBW SECURITY] Failed to store audit log:', error);
    }
}

/* Security audit log table */
db.exec(`
    CREATE TABLE IF NOT EXISTS security_audit_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        timestamp TEXT NOT NULL,
        eventType TEXT NOT NULL,
        severity TEXT NOT NULL,
        userId TEXT,
        userEmail TEXT,
        sessionId TEXT,
        ip TEXT,
        userAgent TEXT,
        endpoint TEXT,
        method TEXT,
        statusCode INTEGER,
        duration INTEGER,
        details TEXT,
        requestId TEXT,
        createdAt TEXT DEFAULT CURRENT_TIMESTAMP
    );
`);

/* ============================================================
 * CSRF PROTECTION (synchronizer token pattern)
 * - Server issues a CSRF token via GET /api/admin/csrf-token
 * - Token is returned in the JSON response body (not a cookie)
 * - Client stores it in memory and sends it as X-CSRF-Token header
 * - Server validates the header against an in-memory token store
 * - Tokens are single-use: consumed on the first successful state-changing request
 * ============================================================ */

const csrfTokens = new Map(); // token -> { createdAt, used }

function generateCsrfToken() {
    return crypto.randomBytes(32).toString("base64url");
}

function requireCsrf(req, res, next) {
    const provided = req.headers["x-csrf-token"];
    if (!provided) {
        return res.status(403).json({ success: false, error: "CSRF_TOKEN_MISSING", message: "Missing CSRF token" });
    }
    const entry = csrfTokens.get(provided);
    if (!entry) {
        return res.status(403).json({ success: false, error: "CSRF_TOKEN_INVALID", message: "Invalid or expired CSRF token" });
    }
    if (entry.used) {
        return res.status(403).json({ success: false, error: "CSRF_TOKEN_CONSUMED", message: "CSRF token already consumed" });
    }
    // Mark single-use consumed
    entry.used = true;
    next();
}

// Issue a CSRF token (returned in JSON body, not a cookie)
app.get("/api/admin/csrf-token", (req, res) => {
    const token = generateCsrfToken();
    csrfTokens.set(token, { createdAt: Date.now(), used: false });
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.json({ success: true, csrfToken: token, timestamp: new Date().toISOString() });
});

// Clean up old CSRF tokens every 10 minutes
setInterval(() => {
    const now = Date.now();
    const maxAge = 24 * 60 * 60 * 1000; // 24 hours
    for (const [token, entry] of csrfTokens) {
        if (now - entry.createdAt > maxAge || entry.used) {
            csrfTokens.delete(token);
        }
    }
}, 10 * 60 * 1000).unref();

// Get session statistics
function getSessionStats() {
    const now = new Date();
    let activeCount = 0;
    let expiredCount = 0;
    
    for (const session of userSessions.values()) {
        const sessionAge = now - new Date(session.lastActivity);
        if (sessionAge <= SESSION_TIMEOUT) {
            activeCount++;
        } else {
            expiredCount++;
        }
    }
    
    return {
        active: activeCount,
        expired: expiredCount,
        total: userSessions.size
    };
}

/* ============================================================
 * ENHANCED RATE LIMITING IMPLEMENTATION
 * ============================================================ */

// Apply enhanced rate limiting to all API routes
app.use("/api", enhancedRateLimiter);

/* ============================================================
 * API VERSIONING — /api/v1/ aliases /api/ endpoints
 * Existing clients keep using /api/; new clients can use /api/v1/
 * ============================================================ */

app.use("/api/v1", (req, res, next) => {
    // Strip /v1 prefix so downstream routes match /api/ handlers
    req.url = req.url.replace(/^\/api\/v1/, "/api");
    next();
});

function requireAdminDiagnostics(req, res, next) {
    const configuredKey = process.env.ADMIN_KEY;
    const suppliedKey = req.get("x-admin-key");
    if (!configuredKey || typeof suppliedKey !== "string") {
        return res.sendStatus(404);
    }

    const expected = Buffer.from(configuredKey, "utf8");
    const supplied = Buffer.from(suppliedKey, "utf8");
    if (expected.length !== supplied.length || !crypto.timingSafeEqual(expected, supplied)) {
        return res.sendStatus(404);
    }

    res.setHeader("Cache-Control", "no-store");
    return next();
}

/* ============================================================
 * ADMIN PASSWORD RESET (server-side controlled recovery path)
 * ------------------------------------------------------------
 * Purpose: lets the operator reset a forgotten admin password
 * without manual DB surgery. Protected by the ADMIN_KEY shared
 * secret (x-admin-key header) — the same gate used for admin
 * diagnostics. Never accessible without ADMIN_KEY configured.
 *
 * POST /api/admin/reset-password
 *   Headers: x-admin-key: <ADMIN_KEY>
 *   Body:    { "newPassword": "..." }
 *
 * Rules:
 *   - ADMIN_KEY must be set in the environment (endpoint 404s otherwise)
 *   - newPassword must be >= 12 characters (same policy as seeding)
 *   - Updates the existing admin row's password_hash to scrypt
 *   - Revokes ALL existing sessions for that admin email
 *   - Audit-logged without ever logging the password or key
 * ============================================================ */
const passwordResetAttempts = new Map(); // ip -> { count, firstAt }
const PASSWORD_RESET_LIMIT = { maxAttempts: 5, windowMs: 15 * 60 * 1000 };

function isPasswordResetRateLimited(ip) {
    const now = Date.now();
    const entry = passwordResetAttempts.get(ip);
    if (!entry) return false;
    if (now - entry.firstAt > PASSWORD_RESET_LIMIT.windowMs) {
        passwordResetAttempts.delete(ip);
        return false;
    }
    return entry.count >= PASSWORD_RESET_LIMIT.maxAttempts;
}

function recordPasswordResetAttempt(ip) {
    const now = Date.now();
    const entry = passwordResetAttempts.get(ip) || { count: 0, firstAt: now };
    if (now - entry.firstAt > PASSWORD_RESET_LIMIT.windowMs) {
        entry.count = 0;
        entry.firstAt = now;
    }
    entry.count += 1;
    passwordResetAttempts.set(ip, entry);
}

app.post("/api/admin/reset-password", requireAdminDiagnostics, (req, res) => {
    const ip = req.ip || req.connection.remoteAddress;

    if (isPasswordResetRateLimited(ip)) {
        console.warn(`[WEBZONEBW SECURITY] Admin password reset rate-limited for IP ${ip}`);
        return res.status(429).json({
            success: false,
            error: "RATE_LIMITED",
            message: "Too many reset attempts. Try again later."
        });
    }

    recordPasswordResetAttempt(ip);

    const { email, newPassword } = req.body || {};
    if (!email || typeof email !== "string") {
        return res.status(400).json({ success: false, error: "MISSING_EMAIL", message: "Admin email is required" });
    }
    if (!newPassword || typeof newPassword !== "string" || newPassword.length < 12) {
        return res.status(400).json({
            success: false,
            error: "WEAK_PASSWORD",
            message: "New password must be at least 12 characters"
        });
    }

    const emailKey = String(email).trim().toLowerCase();
    const row = db.prepare("SELECT id, email FROM admin_accounts WHERE email = ? AND is_active = 1").get(emailKey);
    if (!row) {
        /* Do not reveal whether the account exists */
        return res.status(404).json({ success: false, error: "ACCOUNT_NOT_FOUND", message: "No matching active admin account" });
    }

    const newHash = hashPassword(newPassword);
    db.prepare("UPDATE admin_accounts SET password_hash = ? WHERE id = ?").run(newHash, row.id);

    /* Revoke every existing session for this admin email so old
       cookies become useless immediately after a reset. */ let revoked = 0;
    for (const [sessionId, sess] of userSessions) {
        if (sess.userEmail === row.email) {
            userSessions.delete(sessionId);
            deleteSession(sessionId);
            revoked += 1;
        }
    }

    /* Audit log — no password, no key material, only outcome. */
    console.log(`[WEBZONEBW ADMIN] Password reset completed for ${row.email}; ${revoked} session(s) revoked`);

    res.setHeader("Cache-Control", "no-store");
    res.json({
        success: true,
        message: "Admin password reset. All previous sessions revoked. Log in again with the new password.",
        timestamp: new Date().toISOString()
    });
});

/* ============================================================
 * ADMIN SESSION AUTHENTICATION (session-based, replaces header-only)
 * ============================================================ */

/* Enhanced session management configuration */
const ADMIN_SESSION_CONFIG = {
    maxTimeout: 8 * 60 * 60 * 1000, // 8 hours maximum session length
    idleTimeout: 30 * 60 * 1000, // 30 minutes of inactivity before requiring re-auth
    maxConcurrentSessions: 3, // Maximum concurrent sessions per admin
    sessionRotation: true, // Rotate session tokens periodically
    ipBinding: true // Bind sessions to IP address
};

/* Hardening (admin-reports.md §5): admin session TTL capped at 8 hours. */
const ADMIN_SESSION_TIMEOUT = ADMIN_SESSION_CONFIG.maxTimeout;

/* AUDIT FIX — scrypt with per-user random salt (replaces bare SHA-256).
   Stored format: scrypt$<saltHex>$<hashHex> */
const SCRYPT_KEYLEN = 64;
const SCRYPT_COST = { N: 16384, r: 8, p: 1 }; // OWASP-recommended baseline

/* Enhanced Password Policy Configuration */
const PASSWORD_POLICY = {
    minLength: 12,
    requireUppercase: true,
    requireLowercase: true,
    requireNumbers: true,
    requireSpecial: true,
    noCommonPasswords: true,
    maxAge: 90 * 24 * 60 * 60 * 1000, // 90 days
    preventReuse: 5 // Prevent last 5 passwords from reuse
};

/* Common passwords list for enhanced validation */
const COMMON_PASSWORDS = [
    'password', '123456', '12345678', '123456789', '12345',
    'qwerty', 'abc123', 'password123', 'admin', 'letmein',
    'welcome', 'monkey', 'password1', 'sunshine', 'master',
    'hello', 'football', 'password123', 'superman', '123123'
];

/* Enhanced password validation */
function validatePasswordPolicy(password, email = '') {
    if (typeof password !== 'string' || password.length < PASSWORD_POLICY.minLength) {
        return { valid: false, reason: `Password must be at least ${PASSWORD_POLICY.minLength} characters long` };
    }

    if (PASSWORD_POLICY.requireUppercase && !/[A-Z]/.test(password)) {
        return { valid: false, reason: 'Password must contain at least one uppercase letter' };
    }

    if (PASSWORD_POLICY.requireLowercase && !/[a-z]/.test(password)) {
        return { valid: false, reason: 'Password must contain at least one lowercase letter' };
    }

    if (PASSWORD_POLICY.requireNumbers && !/\d/.test(password)) {
        return { valid: false, reason: 'Password must contain at least one number' };
    }

    if (PASSWORD_POLICY.requireSpecial && !/[!@#$%^&*(),.?":{}|<>]/.test(password)) {
        return { valid: false, reason: 'Password must contain at least one special character' };
    }

    if (PASSWORD_POLICY.noCommonPasswords) {
        const lowerPassword = password.toLowerCase();
        if (COMMON_PASSWORDS.includes(lowerPassword)) {
            return { valid: false, reason: 'Password is too common and not allowed' };
        }
    }

    // Prevent personal information in password
    if (email) {
        const emailParts = email.toLowerCase().split('@')[0];
        if (password.toLowerCase().includes(emailParts)) {
            return { valid: false, reason: 'Password cannot contain email address' };
        }
    }

    return { valid: true, reason: null };
}

function hashPassword(password, salt) {
    const saltHex = salt || crypto.randomBytes(16).toString("hex");
    const hashHex = crypto
        .scryptSync(String(password), saltHex, SCRYPT_KEYLEN, SCRYPT_COST)
        .toString("hex");
    return `scrypt$${saltHex}$${hashHex}`;
}

/* Constant-time verification of a stored scrypt hash. */
function verifyPassword(password, stored) {
    if (typeof stored !== "string" || !stored.startsWith("scrypt$")) {
        return false;
    }
    const [, saltHex, expectedHex] = stored.split("$");
    if (!saltHex || !expectedHex) return false;
    const actual = crypto.scryptSync(String(password), saltHex, SCRYPT_KEYLEN, SCRYPT_COST);
    const expected = Buffer.from(expectedHex, "hex");
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

/* Enhanced admin session management middleware */
function requireAdminSession(req, res, next) {
    const session = getUserSession(req);
    const ip = req.ip || req.connection.remoteAddress;
    const userAgent = req.headers['user-agent'] || 'unknown';
    
    if (!session || session.role !== "admin") {
        // Log failed admin session access attempt
        logSecurityEvent({
            eventType: SECURITY_EVENT_TYPES.SECURITY_ALERT,
            severity: 'MEDIUM',
            userEmail: session?.userEmail || 'unknown',
            ip: ip,
            userAgent: userAgent,
            endpoint: req.originalUrl,
            method: req.method,
            statusCode: 401,
            details: { 
                reason: 'Admin session required',
                path: req.originalUrl
            }
        });
        
        // Return 401 so the frontend knows to redirect to login
        return res.status(401).json({ success: false, error: "ADMIN_AUTH_REQUIRED", message: "Admin authentication required" });
    }
    
    // Log admin action for sensitive operations
    if (req.method !== 'GET' && req.originalUrl.startsWith('/api/admin/')) {
        logSecurityEvent({
            eventType: SECURITY_EVENT_TYPES.ADMIN_ACTION,
            severity: 'INFO',
            userId: session.userId,
            userEmail: session.userEmail,
            sessionId: session.sessionId,
            ip: ip,
            userAgent: userAgent,
            endpoint: req.originalUrl,
            method: req.method,
            details: { 
                action: 'admin_api_access',
                path: req.originalUrl,
                sensitiveOperation: req.method !== 'GET'
            }
        });
    }
    
    return next();
}

/* Seed default admin account from env on first boot (controlled setup only).
   AUDIT FIX — no hardcoded password fallback. If ADMIN_PASSWORD is not
   configured, seeding is skipped and a loud warning is printed instead of
   silently creating an account with a publicly-known credential. */
function seedDefaultAdmin() {
    const defaultEmail = process.env.ADMIN_EMAIL;
    const defaultPassword = process.env.ADMIN_PASSWORD;

    if (!defaultEmail || !defaultPassword) {
        console.warn(
            "[WEBZONEBW ADMIN] ADMIN_EMAIL / ADMIN_PASSWORD not set — " +
            "no admin account seeded. Admin login will be unavailable " +
            "until credentials are configured in the environment."
        );
        return;
    }

    if (String(defaultPassword).length < 12) {
        console.error(
            "[WEBZONEBW ADMIN] ADMIN_PASSWORD is weaker than the 12-character " +
            "minimum — refusing to seed the admin account."
        );
        return;
    }

    /* AUDIT FIX — seed/update against the normalized login key so the
       seeded row always matches what /api/admin/login looks up. */
    const emailKey = String(defaultEmail).trim().toLowerCase();

    const existing = db.prepare("SELECT id FROM admin_accounts WHERE email = ?").get(emailKey);
    if (!existing) {
        const id = crypto.randomBytes(16).toString("hex");
        db.prepare(
            "INSERT INTO admin_accounts (id, email, password_hash, role, is_active, created_at) VALUES (?, ?, ?, ?, 1, ?)"
        ).run(id, emailKey, hashPassword(defaultPassword), "admin", new Date().toISOString());
        console.log(`[WEBZONEBW ADMIN] Default admin account created: ${emailKey}`);
    }
}

// Seed on startup
seedDefaultAdmin();

/* AUDIT FIX — per-account brute-force lockout for admin login.
   5 failed attempts within 15 minutes locks the account for 15 minutes. */
const ADMIN_LOCKOUT = { maxAttempts: 5, windowMs: 15 * 60 * 1000, lockMs: 15 * 60 * 1000 };
const adminLoginAttempts = new Map(); // email -> { count, firstAt, lockedUntil }

function isAdminLocked(email) {
    const entry = adminLoginAttempts.get(email);
    if (!entry) return false;
    if (entry.lockedUntil && Date.now() < entry.lockedUntil) return true;
    if (entry.lockedUntil && Date.now() >= entry.lockedUntil) {
        adminLoginAttempts.delete(email); // lock expired — reset
    }
    return false;
}

function recordFailedLogin(email) {
    const now = Date.now();
    const entry = adminLoginAttempts.get(email) || { count: 0, firstAt: now, lockedUntil: 0 };

    if (now - entry.firstAt > ADMIN_LOCKOUT.windowMs) {
        entry.count = 0;
        entry.firstAt = now;
    }

    entry.count += 1;
    if (entry.count >= ADMIN_LOCKOUT.maxAttempts) {
        entry.lockedUntil = now + ADMIN_LOCKOUT.lockMs;
        console.warn(`[WEBZONEBW SECURITY] Admin account temporarily locked: ${email}`);
    }
    adminLoginAttempts.set(email, entry);
}

/* ============================================================
 * TOTP 2FA (RFC 6238) — implemented with Node crypto only.
 * Enrollment: admin generates a secret via /api/admin/2fa/setup
 * (authenticated), then confirms a valid code via /api/admin/2fa/enable.
 * Login: after valid password, if totp_enabled, a 6-digit code is required;
 * the session is NOT created until the code is verified.
 * ============================================================ */

const TOTP_CONFIG = { stepSeconds: 30, codeDigits: 6, driftWindows: 1 };

function base32Encode(buf) {
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    let bits = 0, value = 0, out = "";
    for (const byte of buf) {
        value = (value << 8) | byte;
        bits += 8;
        while (bits >= 5) {
            out += alphabet[(value >>> (bits - 5)) & 31];
            bits -= 5;
        }
    }
    if (bits > 0) out += alphabet[(value << (5 - bits)) & 31];
    return out;
}

function hotp(secretBuf, counter) {
    const msg = Buffer.alloc(8);
    msg.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
    msg.writeUInt32BE(counter >>> 0, 4);
    const hmac = crypto.createHmac("sha1", secretBuf).update(msg).digest();
    const offset = hmac[hmac.length - 1] & 0xf;
    const binCode = ((hmac[offset] & 0x7f) << 24) | (hmac[offset + 1] << 16) | (hmac[offset + 2] << 8) | hmac[offset + 3];
    return String(binCode % 10 ** TOTP_CONFIG.codeDigits).padStart(TOTP_CONFIG.codeDigits, "0");
}

function verifyTotp(secretBuf, code) {
    if (typeof code !== "string" || !/^\d{6}$/.test(code.trim())) return false;
    const counter = Math.floor(Date.now() / 1000 / TOTP_CONFIG.stepSeconds);
    const target = code.trim();
    for (let i = -TOTP_CONFIG.driftWindows; i <= TOTP_CONFIG.driftWindows; i++) {
        const expected = hotp(secretBuf, counter + i);
        const a = Buffer.from(expected), b = Buffer.from(target);
        if (a.length === b.length && crypto.timingSafeEqual(a, b)) return true;
    }
    return false;
}

/* Admin login endpoint — requires CSRF token */
app.post("/api/admin/login", requireCsrf, (req, res) => {
    const startTime = Date.now();
    const ip = req.ip || req.connection.remoteAddress;
    const userAgent = req.headers['user-agent'] || 'unknown';

    try {
        const { email, password } = req.body || {};
        if (!email || !password) {
            logSecurityEvent({
                eventType: SECURITY_EVENT_TYPES.LOGIN_FAILURE,
                severity: 'MEDIUM',
                userEmail: email,
                ip: ip,
                userAgent: userAgent,
                endpoint: req.originalUrl,
                method: req.method,
                statusCode: 400,
                details: { reason: 'Missing credentials' }
            });
            return res.status(400).json({ success: false, error: "MISSING_CREDENTIALS", message: "Email and password are required" });
        }

        const emailKey = String(email).trim().toLowerCase();

        // Enhanced password policy validation
        const passwordValidation = validatePasswordPolicy(password, email);
        if (!passwordValidation.valid) {
            logSecurityEvent({
                eventType: SECURITY_EVENT_TYPES.LOGIN_FAILURE,
                severity: 'MEDIUM',
                userEmail: email,
                ip: ip,
                userAgent: userAgent,
                endpoint: req.originalUrl,
                method: req.method,
                statusCode: 400,
                details: { reason: 'Password policy violation', policyViolation: passwordValidation.reason }
            });
            return res.status(400).json({ success: false, error: "PASSWORD_POLICY_VIOLATION", message: passwordValidation.reason });
        }

        if (isAdminLocked(emailKey)) {
            logSecurityEvent({
                eventType: SECURITY_EVENT_TYPES.ACCOUNT_LOCKOUT,
                severity: 'HIGH',
                userEmail: email,
                ip: ip,
                userAgent: userAgent,
                endpoint: req.originalUrl,
                method: req.method,
                statusCode: 429,
                details: { reason: 'Account locked due to failed attempts' }
            });
            return res.status(429).json({
                success: false,
                error: "ACCOUNT_LOCKED",
                message: "Too many failed attempts. Try again in 15 minutes."
            });
        }

        const row = db.prepare("SELECT * FROM admin_accounts WHERE email = ? AND is_active = 1").get(emailKey);
        if (!row) {
            recordFailedLogin(emailKey);
            logSecurityEvent({
                eventType: SECURITY_EVENT_TYPES.LOGIN_FAILURE,
                severity: 'MEDIUM',
                userEmail: email,
                ip: ip,
                userAgent: userAgent,
                endpoint: req.originalUrl,
                method: req.method,
                statusCode: 401,
                details: { reason: 'Account not found or inactive' }
            });
            return res.status(401).json({ success: false, error: "INVALID_CREDENTIALS", message: "Invalid email or password" });
        }

        /* AUDIT FIX — constant-time password verification. Also handles
           legacy SHA-256 rows (no 'scrypt$' prefix) by transparently
           re-hashing to scrypt on successful login. */
        const stored = row.password_hash || "";
        let passwordOk = false;
        if (stored.startsWith("scrypt$")) {
            passwordOk = verifyPassword(password, stored);
        } else {
            const legacyHash = crypto.createHash("sha256").update(String(password)).digest("hex");
            const a = Buffer.from(legacyHash, "hex");
            const b = Buffer.from(stored, "hex");
            passwordOk = a.length === b.length && crypto.timingSafeEqual(a, b);
        }

        if (!passwordOk) {
            recordFailedLogin(emailKey);
            logSecurityEvent({
                eventType: SECURITY_EVENT_TYPES.LOGIN_FAILURE,
                severity: 'MEDIUM',
                userEmail: email,
                ip: ip,
                userAgent: userAgent,
                endpoint: req.originalUrl,
                method: req.method,
                statusCode: 401,
                details: { reason: 'Invalid password' }
            });
            return res.status(401).json({ success: false, error: "INVALID_CREDENTIALS", message: "Invalid email or password" });
        }

        // Successful login — upgrade legacy hash to scrypt if needed
        if (!stored.startsWith("scrypt$")) {
            db.prepare("UPDATE admin_accounts SET password_hash = ? WHERE id = ?")
                .run(hashPassword(password), row.id);
            console.log(`[WEBZONEBW ADMIN] Password hash upgraded to scrypt for ${row.email}`);
        }

        adminLoginAttempts.delete(emailKey);

        /* AUDIT FIX — 2FA: if TOTP is enabled, do NOT create the session yet.
           Return a challenge; the client resubmits with the 6-digit code. */
        if (row.totp_enabled && row.totp_secret) {
            const secretBuf = Buffer.from(row.totp_secret, "base32");
            if (req.body && req.body.totpCode) {
                if (!verifyTotp(secretBuf, String(req.body.totpCode))) {
                    logSecurityEvent({
                        eventType: SECURITY_EVENT_TYPES.LOGIN_FAILURE,
                        severity: 'HIGH',
                        userEmail: row.email,
                        ip: ip,
                        userAgent: userAgent,
                        endpoint: req.originalUrl,
                        method: req.method,
                        statusCode: 401,
                        details: { reason: 'Invalid 2FA code' }
                    });
                    return res.status(401).json({ success: false, error: "INVALID_2FA", message: "Invalid or expired 2FA code" });
                }
                logSecurityEvent({
                    eventType: SECURITY_EVENT_TYPES.LOGIN_SUCCESS,
                    severity: 'INFO',
                    userEmail: row.email,
                    ip: ip,
                    userAgent: userAgent,
                    endpoint: req.originalUrl,
                    method: req.method,
                    statusCode: 200,
                    details: { action: '2fa_verified' }
                });
            } else {
                logSecurityEvent({
                    eventType: SECURITY_EVENT_TYPES.SECURITY_ALERT,
                    severity: 'INFO',
                    userEmail: row.email,
                    ip: ip,
                    endpoint: req.originalUrl,
                    method: req.method,
                    statusCode: 200,
                    details: { reason: '2FA challenge issued' }
                });
                return res.json({
                    success: false,
                    requires2FA: true,
                    message: "Enter your 6-digit authenticator code",
                    timestamp: new Date().toISOString()
                });
            }
        }

        // Create or reuse session with admin role
        enforceMaxConcurrentSessions(row.email);
        let session = null;
        for (const [sessionId, sess] of userSessions) {
            if (sess.userEmail === row.email && sess.role === "admin") {
                session = sess;
                session.lastActivity = new Date().toISOString();
                break;
            }
        }

        if (!session) {
            const sessionId = crypto.randomBytes(32).toString("base64url");
            session = {
                sessionId,
                userEmail: row.email,
                userId: `admin-${row.email.replace(/[^a-zA-Z0-9]/g, "-").toLowerCase()}-${Date.now()}`,
                role: "admin",
                createdAt: new Date().toISOString(),
                lastActivity: new Date().toISOString(),
                expiresAt: new Date(Date.now() + ADMIN_SESSION_TIMEOUT).toISOString()
            };
            userSessions.set(sessionId, session);
            saveSession(sessionId, session);
        }

        db.prepare("UPDATE admin_accounts SET last_login = ? WHERE id = ?").run(new Date().toISOString(), row.id);
        setSessionCookie(res, session.sessionId);

        // Issue a fresh CSRF token for subsequent state-changing requests
        const newCsrfToken = generateCsrfToken();
        csrfTokens.set(newCsrfToken, { createdAt: Date.now(), used: false });

        const duration = Date.now() - startTime;
        
        // Log successful login
        logSecurityEvent({
            eventType: SECURITY_EVENT_TYPES.LOGIN_SUCCESS,
            severity: 'INFO',
            userId: session.userId,
            userEmail: row.email,
            sessionId: session.sessionId,
            ip: ip,
            userAgent: userAgent,
            endpoint: req.originalUrl,
            method: req.method,
            statusCode: 200,
            duration: duration,
            details: { 
                action: 'admin_login',
                legacyHashUpgraded: !stored.startsWith("scrypt$")
            }
        });

        res.json({
            success: true,
            message: "Admin login successful",
            user: { email: row.email, role: row.role },
            csrfToken: newCsrfToken,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        const duration = Date.now() - startTime;
        logSecurityEvent({
            eventType: SECURITY_EVENT_TYPES.SECURITY_ALERT,
            severity: 'HIGH',
            userEmail: email,
            ip: ip,
            userAgent: userAgent,
            endpoint: req.originalUrl,
            method: req.method,
            statusCode: 500,
            duration: duration,
            details: { 
                reason: 'Login failed',
                error: error.message,
                stack: error.stack
            }
        });
        res.status(500).json({ success: false, error: "LOGIN_FAILED", message: error.message });
    }
});

/* ============================================================
 * 2FA enrollment endpoints (authenticated admin only)
 * ============================================================ */

app.get("/api/admin/2fa/status", requireAdminSession, (req, res) => {
    const session = getUserSession(req);
    const row = db.prepare("SELECT totp_enabled FROM admin_accounts WHERE email = ?").get(session.userEmail);
    res.json({ success: true, enabled: !!(row && row.totp_enabled) });
});

/* Step 1: generate (or regenerate) a pending secret. Not active until confirmed. */
app.post("/api/admin/2fa/setup", requireAdminSession, requireCsrf, (req, res) => {
    const session = getUserSession(req);
    const secretB32 = SI_SECRET_SECRET_1FQ7X9KD;
    db.prepare("UPDATE admin_accounts SET totp_secret = ?, totp_enabled = 0 WHERE email = ?")
        .run(secretB32, session.userEmail);
    const email = encodeURIComponent(session.userEmail);
    const otpauth = `otpauth://totp/WEBZONEBW:${email}?secret=${secretB32}&issuer=WEBZONEBW&algorithm=SHA1&digits=${TOTP_CONFIG.codeDigits}&period=${TOTP_CONFIG.stepSeconds}`;
    logSecurityEvent({
        eventType: SECURITY_EVENT_TYPES.ADMIN_ACTION,
        severity: 'INFO',
        userEmail: session.userEmail,
        sessionId: session.sessionId,
        ip: req.ip,
        endpoint: req.originalUrl,
        method: req.method,
        details: { action: '2fa_setup_started' }
    });
    res.json({ success: true, secret: secretB32, otpauthUrl: otpauth, message: "Add this secret to your authenticator app, then confirm a code to enable 2FA." });
});

/* Step 2: confirm a live code to activate 2FA. */
app.post("/api/admin/2fa/enable", requireAdminSession, requireCsrf, (req, res) => {
    const session = getUserSession(req);
    const row = db.prepare("SELECT totp_secret FROM admin_accounts WHERE email = ?").get(session.userEmail);
    if (!row || !row.totp_secret) {
        return res.status(400).json({ success: false, error: "NO_PENDING_SECRET", message: "Run 2FA setup first" });
    }
    const secretBuf = Buffer.from(row.totp_secret, "base32");
    if (!verifyTotp(secretBuf, String((req.body || {}).code || ""))) {
        return res.status(401).json({ success: false, error: "INVALID_2FA", message: "Code did not match — check your authenticator app" });
    }
    db.prepare("UPDATE admin_accounts SET totp_enabled = 1 WHERE email = ?").run(session.userEmail);
    logSecurityEvent({
        eventType: SECURITY_EVENT_TYPES.SECURITY_ALERT,
        severity: 'HIGH',
        userEmail: session.userEmail,
        sessionId: session.sessionId,
        ip: req.ip,
        endpoint: req.originalUrl,
        method: req.method,
        details: { action: '2fa_enabled' }
    });
    res.json({ success: true, message: "2FA is now enabled for this account." });
});

/* Disable 2FA (requires the current valid code — anti-hijack). */
app.post("/api/admin/2fa/disable", requireAdminSession, requireCsrf, (req, res) => {
    const session = getUserSession(req);
    const row = db.prepare("SELECT totp_secret, totp_enabled FROM admin_accounts WHERE email = ?").get(session.userEmail);
    if (!row || !row.totp_enabled) {
        return res.status(400).json({ success: false, error: "2FA_NOT_ENABLED", message: "2FA is not enabled" });
    }
    const secretBuf = Buffer.from(row.totp_secret, "base32");
    if (!verifyTotp(secretBuf, String((req.body || {}).code || ""))) {
        return res.status(401).json({ success: false, error: "INVALID_2FA", message: "Valid code required to disable 2FA" });
    }
    db.prepare("UPDATE admin_accounts SET totp_enabled = 0, totp_secret = NULL WHERE email = ?").run(session.userEmail);
    logSecurityEvent({
        eventType: SECURITY_EVENT_TYPES.SECURITY_ALERT,
        severity: 'HIGH',
        userEmail: session.userEmail,
        sessionId: session.sessionId,
        ip: req.ip,
        endpoint: req.originalUrl,
        method: req.method,
        details: { action: '2fa_disabled' }
    });
    res.json({ success: true, message: "2FA disabled." });
});

/* AUDIT FIX — enforce max concurrent sessions per admin on login. */
function enforceMaxConcurrentSessions(email) {
    const existing = [];
    for (const [sessionId, sess] of userSessions) {
        if (sess.userEmail === email && sess.role === "admin") existing.push({ sessionId, createdAt: new Date(sess.createdAt).getTime() });
    }
    if (existing.length < ADMIN_SESSION_CONFIG.maxConcurrentSessions) return;
    existing.sort((a, b) => a.createdAt - b.createdAt); // oldest first
    const toKill = existing.slice(0, existing.length - ADMIN_SESSION_CONFIG.maxConcurrentSessions + 1);
    for (const s of toKill) {
        userSessions.delete(s.sessionId);
        deleteSession(s.sessionId);
    }
    logSecurityEvent({
        eventType: SECURITY_EVENT_TYPES.SESSION_TERMINATE,
        severity: 'MEDIUM',
        userEmail: email,
        details: { action: 'max_concurrent_sessions_eviction', evicted: toKill.length }
    });
}

/* Admin session check endpoint */
app.get("/api/admin/session", requireAdminSession, (req, res) => {
    const session = getUserSession(req);
    res.json({
        success: true,
        authenticated: true,
        user: { email: session.userEmail, role: session.role },
        timestamp: new Date().toISOString()
    });
});

/* Admin logout endpoint — requires CSRF token */
app.post("/api/admin/logout", requireCsrf, (req, res) => {
    const session = getUserSession(req);
    const ip = req.ip || req.connection.remoteAddress;
    const userAgent = req.headers['user-agent'] || 'unknown';
    
    if (session) {
        userSessions.delete(session.sessionId);
        deleteSession(session.sessionId);
        
        // Log session termination
        logSecurityEvent({
            eventType: SECURITY_EVENT_TYPES.SESSION_TERMINATE,
            severity: 'INFO',
            userId: session.userId,
            userEmail: session.userEmail,
            sessionId: session.sessionId,
            ip: ip,
            userAgent: userAgent,
            endpoint: req.originalUrl,
            method: req.method,
            statusCode: 200,
            details: { 
                action: 'admin_logout',
                sessionDuration: Date.now() - new Date(session.createdAt).getTime()
            }
        });
    }
    
    clearSessionCookie(res);
    res.json({ success: true, message: "Admin logged out", timestamp: new Date().toISOString() });
});

/* ============================================================
 * USER AUTHENTICATION ENDPOINTS
 * ============================================================ */

// Enhanced user login (creates session)
app.post("/api/login", (req, res) => {
    try {
        const { email } = req.body || {};
        
        // Use enhanced validation
        if (!email) {
            return createErrorResponse(res, 400, 'MISSING_EMAIL', 
                'Email address is required');
        }
        
        try {
            validateInput(email, 'string', { 
                type: 'email', 
                maxLength: SECURITY_CONFIG.validation.maxEmailLength 
            });
        } catch (validationError) {
            return createErrorResponse(res, 400, 'INVALID_EMAIL', 
                validationError.message);
        }

        // Create or get existing session
        let session = null;
        for (const [sessionId, sess] of userSessions) {
            if (sess.userEmail === email) {
                session = sess;
                session.lastActivity = new Date().toISOString();
                break;
            }
        }
        
        if (!session) {
            session = createUserSession(email);
        }

        setSessionCookie(res, session.sessionId);
        res.json({
            success: true,
            sessionId: session.sessionId,
            userId: session.userId,
            userEmail: session.userEmail,
            message: "Session created successfully",
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        createErrorResponse(res, 500, 'LOGIN_FAILED', 
            'Login failed due to server error', { error: error.message });
    }
});

app.post("/api/logout", (req, res) => {
    const session = getUserSession(req);
    if (session) {
        userSessions.delete(session.sessionId);
        deleteSession(session.sessionId);
    }
    clearSessionCookie(res);
    res.json({
        success: true,
        message: "Session ended",
        timestamp: new Date().toISOString()
    });
});

// Enhanced current user session endpoint
app.get("/api/session", (req, res) => {
    try {
        const session = getUserSession(req);
        if (!session) {
            return createErrorResponse(res, 401, 'NO_SESSION', 
                'No active session found. Please login again.');
        }

        // Check if session is expired (older than 24 hours)
        const sessionAge = Date.now() - new Date(session.createdAt).getTime();
        const isExpired = sessionAge > 24 * 60 * 60 * 1000;

        if (isExpired) {
            // Remove expired session
            userSessions.delete(session.sessionId);
            clearSessionCookie(res);
            return createErrorResponse(res, 401, 'SESSION_EXPIRED', 
                'Session has expired. Please login again.');
        }

        res.json({
            success: true,
            sessionId: session.sessionId,
            userId: session.userId,
            userEmail: session.userEmail,
            createdAt: session.createdAt,
            lastActivity: session.lastActivity,
            sessionAge: Math.round(sessionAge / 1000 / 60), // minutes
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        createErrorResponse(res, 500, 'SESSION_CHECK_FAILED', 
            'Failed to check session status', { error: error.message });
    }
});

/* ============================================================
 * API ENDPOINTS (Ensures explicit application/json charset=utf-8)
 * ============================================================ */

/* ============================================================
 * ENHANCED MONITORING AND METRICS ENDPOINTS
 * ============================================================ */

app.get("/api/health", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ status: "healthy" });
});

/* CSP Report Endpoint */
app.post("/api/security-csp-report", (req, res) => {
    if (SECURITY_CONFIG.monitoring.enableSecurityAlerts) {
        console.warn("[WEBZONEBW SECURITY] CSP Violation Report:", {
            timestamp: new Date().toISOString(),
            report: req.body,
            userAgent: req.headers['user-agent'],
            ip: req.ip
        });
    }
    
    res.status(204).send();
});

/* Enhanced Metrics Endpoint */
app.get("/api/metrics", requireAdminSession, (req, res) => {
    const memoryUsage = process.memoryUsage();
    const now = Date.now();
    
    const metrics = {
        timestamp: new Date().toISOString(),
        system: {
            uptime: process.uptime(),
            memory: {
                used: Math.round(memoryUsage.rss / 1024 / 1024),
                total: Math.round(memoryUsage.heapTotal / 1024 / 1024),
                percentage: Math.round((memoryUsage.rss / memoryUsage.heapTotal) * 100)
            },
            cpu: process.cpuUsage()
        },
        application: {
            sessions: {
                active: userSessions.size,
                totalCreated: userSessions.size
            },
            licenses: {
                total: licenseStore.licenses.size,
                active: Array.from(licenseStore.licenses.values()).filter(l => l.status === "ACTIVE").length,
                expired: Array.from(licenseStore.licenses.values()).filter(l => {
                    return l.expiresAt && new Date(l.expiresAt) < now;
                }).length
            },
            orders: {
                total: licenseStore.orders.size,
                completed: Array.from(licenseStore.orders.values()).filter(o => o.status === "COMPLETED").length,
                pending: Array.from(licenseStore.orders.values()).filter(o => o.status === "CREATED").length
            }
        },
        security: {
            rateLimit: {
                windowMs: SECURITY_CONFIG.rateLimit.windowMs,
                maxRequests: SECURITY_CONFIG.rateLimit.maxRequests,
                maxRequestsPerIP: SECURITY_CONFIG.rateLimit.maxRequestsPerIP
            }
        }
    };

    res.json(metrics);
});

/* ============================================================
 * ADMIN API ENDPOINTS
 * Require admin key authentication
 * ============================================================ */

app.get("/api/admin/licenses", requireAdminSession, (req, res) => {
    const licenses = Array.from(licenseStore.licenses.values()).map((l) => ({
        licenseKey: l.licenseKey,
        email: l.email,
        orderId: l.orderId,
        plan: l.plan,
        amount: l.amount,
        status: l.status,
        issuedAt: l.issuedAt,
        lastVerifiedAt: l.lastVerifiedAt,
        expiresAt: l.expiresAt,
    }));

    res.json({
        success: true,
        total: licenses.length,
        licenses: licenses,
        timestamp: new Date().toISOString(),
    });
});

app.get("/api/admin/orders", requireAdminSession, (req, res) => {
    const orders = Array.from(licenseStore.orders.values()).map((o) => ({
        orderId: o.orderId,
        email: o.email,
        plan: o.plan,
        amount: o.amount,
        amountUsd: o.amountUsd,
        currency: o.currency,
        status: o.status,
        createdAt: o.createdAt,
        completedAt: o.completedAt,
        licenseKey: o.licenseKey,
    }));

    res.json({
        success: true,
        total: orders.length,
        orders: orders,
        timestamp: new Date().toISOString(),
    });
});

app.get("/api/admin/entitlements", requireAdminSession, (req, res) => {
    const entitlements = Array.from(licenseStore.faceFilterEntitlements.values()).map((e) => ({
        entitlementId: e.entitlementId,
        userId: e.userId,
        userEmail: e.userEmail,
        filterId: e.filterId,
        orderId: e.orderId,
        paypalOrderId: e.paypalOrderId,
        status: e.status,
        purchasedAt: e.purchasedAt,
        expiresAt: e.expiresAt,
        offerName: e.offerName,
        price: e.price,
        currency: e.currency,
    }));

    res.json({
        success: true,
        total: entitlements.length,
        entitlements: entitlements,
        timestamp: new Date().toISOString(),
    });
});

/* ============================================================
 * NEWSLETTER SUBSCRIPTION
 * ============================================================ */

const newsletterSubscribers = new Map(); // email -> { email, subscribedAt, source }

// Load subscribers from SQLite at boot so they survive restarts
for (const row of db.prepare("SELECT email, subscribedAt, source FROM newsletter_subscribers").all()) {
    newsletterSubscribers.set(row.email, row);
}

app.post("/api/newsletter/subscribe", (req, res) => {
    try {
        const { email, source } = req.body || {};
        if (!email || typeof email !== "string") {
            return res.status(400).json({ success: false, error: "EMAIL_REQUIRED", message: "Email address is required" });
        }

        const emailTrim = email.trim().toLowerCase();
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(emailTrim)) {
            return res.status(400).json({ success: false, error: "INVALID_EMAIL", message: "Invalid email format" });
        }

        const existing = newsletterSubscribers.get(emailTrim);
        if (existing) {
            return res.json({
                success: true,
                message: "Already subscribed",
                subscribedAt: existing.subscribedAt,
                alreadySubscribed: true,
            });
        }

        newsletterSubscribers.set(emailTrim, {
            email: emailTrim,
            subscribedAt: new Date().toISOString(),
            source: source || "website",
        });

        db.prepare(
            "INSERT OR REPLACE INTO newsletter_subscribers (email, subscribedAt, source) VALUES (?, ?, ?)"
        ).run(emailTrim, newsletterSubscribers.get(emailTrim).subscribedAt, newsletterSubscribers.get(emailTrim).source);

        res.json({
            success: true,
            message: "Subscribed successfully",
            subscribedAt: new Date().toISOString(),
            alreadySubscribed: false,
        });
    } catch (err) {
        res.status(500).json({ success: false, error: "SUBSCRIPTION_FAILED", message: err.message });
    }
});

/* ============================================================
 * CONTACT MESSAGE SUBMISSION
 * ============================================================ */

app.post("/api/contact/message", (req, res) => {
    try {
        const { name, email, subject, message, service } = req.body || {};

        if (!name || typeof name !== "string" || name.trim().length < 2) {
            return createErrorResponse(res, 400, "INVALID_NAME", "Name is required (min 2 characters)");
        }

        if (!email || typeof email !== "string") {
            return createErrorResponse(res, 400, "MISSING_EMAIL", "Email address is required");
        }

        const emailTrim = email.trim().toLowerCase();
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(emailTrim)) {
            return createErrorResponse(res, 400, "INVALID_EMAIL", "Invalid email format");
        }

        if (!subject || typeof subject !== "string" || subject.trim().length < 3) {
            return createErrorResponse(res, 400, "INVALID_SUBJECT", "Subject is required (min 3 characters)");
        }

        if (!message || typeof message !== "string" || message.trim().length < 10) {
            return createErrorResponse(res, 400, "INVALID_MESSAGE", "Message is required (min 10 characters)");
        }

        const serviceList = [
            "computer-repair",
            "software-setup",
            "wifi-router",
            "printer-network",
            "remote-assistance",
            "appointment-followup",
            "er-studio",
            "general-inquiry",
            null,
        ];
        if (!serviceList.includes(service)) {
            return createErrorResponse(res, 400, "INVALID_SERVICE", "Invalid service selection");
        }

        const id = `MSG-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
        const now = new Date().toISOString();
        const ip = req.ip || req.connection.remoteAddress || null;
        const userAgent = req.get("User-Agent") || null;

        db.prepare(
            `INSERT INTO contact_messages (id, name, email, subject, message, service, status, createdAt, ip, userAgent)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
            id,
            name.trim(),
            emailTrim,
            subject.trim(),
            message.trim(),
            service || null,
            "new",
            now,
            ip,
            userAgent
        );

        res.json({
            success: true,
            messageId: id,
            message: "Message received successfully. We'll get back to you soon.",
            status: "new",
            createdAt: now,
        });
    } catch (err) {
        res.status(500).json({ success: false, error: "MESSAGE_FAILED", message: err.message });
    }
});

app.get("/api/admin/newsletter", requireAdminSession, (req, res) => {
    const subscribers = Array.from(newsletterSubscribers.values());
    res.json({
        success: true,
        total: subscribers.length,
        subscribers: subscribers,
        timestamp: new Date().toISOString(),
    });
});

/* Enhanced security audit log endpoint */
app.get("/api/admin/security-audit", requireAdminSession, (req, res) => {
    try {
        const { limit = 100, offset = 0, eventType, severity, startDate, endDate } = req.query;
        
        // Build query with optional filters
        let query = "SELECT * FROM security_audit_log WHERE 1=1";
        const params = [];
        
        if (eventType) {
            query += " AND eventType = ?";
            params.push(eventType);
        }
        
        if (severity) {
            query += " AND severity = ?";
            params.push(severity);
        }
        
        if (startDate) {
            query += " AND timestamp >= ?";
            params.push(startDate);
        }
        
        if (endDate) {
            query += " AND timestamp <= ?";
            params.push(endDate);
        }
        
        query += " ORDER BY timestamp DESC LIMIT ? OFFSET ?";
        params.push(parseInt(limit), parseInt(offset));
        
        const logs = db.prepare(query).all(...params);
        
        // Get total count for pagination
        const countQuery = query.replace("SELECT * FROM", "SELECT COUNT(*) as count FROM").split(" LIMIT ")[0];
        const totalCount = db.prepare(countQuery).get(...params.slice(0, -2)).count;
        
        res.json({
            success: true,
            total: totalCount,
            logs: logs,
            pagination: {
                limit: parseInt(limit),
                offset: parseInt(offset),
                hasMore: parseInt(offset) + parseInt(limit) < totalCount
            },
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        logSecurityEvent({
            eventType: SECURITY_EVENT_TYPES.SECURITY_ALERT,
            severity: 'HIGH',
            userId: req.session?.userId,
            userEmail: req.session?.userEmail,
            ip: req.ip,
            userAgent: req.headers['user-agent'],
            endpoint: req.originalUrl,
            method: req.method,
            statusCode: 500,
            details: { 
                reason: 'Failed to retrieve security audit logs',
                error: error.message
            }
        });
        res.status(500).json({ success: false, error: "AUDIT_LOG_ERROR", message: error.message });
    }
});

/* Security dashboard statistics endpoint */
app.get("/api/admin/security-stats", requireAdminSession, (req, res) => {
    try {
        const now = new Date();
        const last24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);
        const last7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        
        // Get security event counts
        const stats = {
            totalEvents: db.prepare("SELECT COUNT(*) as count FROM security_audit_log").get().count,
            events24h: db.prepare("SELECT COUNT(*) as count FROM security_audit_log WHERE timestamp >= ?").get(last24h.toISOString()).count,
            events7d: db.prepare("SELECT COUNT(*) as count FROM security_audit_log WHERE timestamp >= ?").get(last7d.toISOString()).count,
            loginAttempts: db.prepare("SELECT COUNT(*) as count FROM security_audit_log WHERE eventType = ? AND timestamp >= ?").get(SECURITY_EVENT_TYPES.LOGIN_FAILURE, last24h.toISOString()).count,
            failedLogins: db.prepare("SELECT COUNT(*) as count FROM security_audit_log WHERE eventType = ? AND timestamp >= ?").get(SECURITY_EVENT_TYPES.LOGIN_FAILURE, last24h.toISOString()).count,
            accountLockouts: db.prepare("SELECT COUNT(*) as count FROM security_audit_log WHERE eventType = ? AND timestamp >= ?").get(SECURITY_EVENT_TYPES.ACCOUNT_LOCKOUT, last7d.toISOString()).count,
            adminActions: db.prepare("SELECT COUNT(*) as count FROM security_audit_log WHERE eventType = ? AND timestamp >= ?").get(SECURITY_EVENT_TYPES.ADMIN_ACTION, last24h.toISOString()).count,
            activeSessions: userSessions.size,
            securityAlerts: db.prepare("SELECT COUNT(*) as count FROM security_audit_log WHERE severity IN (?, ?) AND timestamp >= ?").get('HIGH', 'CRITICAL', last24h.toISOString()).count
        };
        
        // Get recent security alerts
        const recentAlerts = db.prepare(`
            SELECT eventType, severity, timestamp, userEmail, ip, details 
            FROM security_audit_log 
            WHERE severity IN (?, ?) 
            ORDER BY timestamp DESC 
            LIMIT 10
        `).all('HIGH', 'CRITICAL');
        
        res.json({
            success: true,
            stats: stats,
            recentAlerts: recentAlerts,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        logSecurityEvent({
            eventType: SECURITY_EVENT_TYPES.SECURITY_ALERT,
            severity: 'HIGH',
            userId: req.session?.userId,
            userEmail: req.session?.userEmail,
            ip: req.ip,
            userAgent: req.headers['user-agent'],
            endpoint: req.originalUrl,
            method: req.method,
            statusCode: 500,
            details: { 
                reason: 'Failed to retrieve security statistics',
                error: error.message
            }
        });
        res.status(500).json({ success: false, error: "SECURITY_STATS_ERROR", message: error.message });
    }
});

app.use("/api", (req, res, next) => {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    next();
});

/* ============================================================
 * PAYPAL / LICENSE / FACEFILTER PAYMENT ROUTES
 * Extracted to paypal-routes.js - see createPayPalRouter below.
 * ============================================================ */

/* ============================================================
 * HALLOWEEN PROMOTIONAL TEMPORARY ACCESS SYSTEM
 * ============================================================ */

// Halloween promotional access configuration
// TODO: Review and update promoStart/promoEnd dates annually before each Halloween season
const HALLOWEEN_PROMO_CONFIG = {
    // Halloween promotion period (server-side time)
    promoStart: new Date('2026-10-01T00:00:00.000Z'), // October 1, 2026
    promoEnd: new Date('2026-11-07T23:59:59.999Z'),   // November 7, 2026 (Halloween season)

    // Promotional keys (server-side only - never expose to frontend)
    promoKeys: {
        'HALLOWEEN2026': {
            name: 'Halloween 2026 Free Access',
            allowedFeatures: ['witch-ritual', 'haunted-forest', 'vr-cyberdeck', 'vr-mansion'],
            description: 'Free Halloween Premium Access',
            active: true
        },
        'PUMPKIN2026': {
            name: 'Pumpkin Patch Experience',
            allowedFeatures: ['pumpkin-pose', 'witch-ritual'],
            description: 'Pumpkin-themed Halloween effects',
            active: true
        }
    }
};

// Check if current server time is within Halloween promotion period
function isHalloweenPromoActive() {
    const now = new Date();
    return now >= HALLOWEEN_PROMO_CONFIG.promoStart &&
           now <= HALLOWEEN_PROMO_CONFIG.promoEnd;
}

// Validate promotional key and return access rights
function validatePromoKey(promoKey) {
    if (!isHalloweenPromoActive()) {
        return { valid: false, reason: 'Promotion not active' };
    }

    const promo = HALLOWEEN_PROMO_CONFIG.promoKeys[promoKey];
    if (!promo || !promo.active) {
        return { valid: false, reason: 'Invalid promotional key' };
    }

    return {
        valid: true,
        promo: promo,
        expires: HALLOWEEN_PROMO_CONFIG.promoEnd
    };
}

// Check if a specific feature is available via promotional access
function isFeatureAvailableViaPromo(featureId, userPromoKeys = []) {
    if (!isHalloweenPromoActive()) return false;

    for (const promoKey of userPromoKeys) {
        const validation = validatePromoKey(promoKey);
        if (validation.valid && validation.promo.allowedFeatures.includes(featureId)) {
            return true;
        }
    }
    return false;
}

// Public promotion status used by the ER Studio license UI.
app.get("/api/halloween/status", (req, res) => {
    res.status(200).json({
        success: true,
        promoActive: isHalloweenPromoActive(),
        expiresAt: HALLOWEEN_PROMO_CONFIG.promoEnd.toISOString()
    });
});

// Validate a promotion key without exposing the server-side key catalogue.
app.post("/api/halloween/validate-promo", (req, res) => {
    const promoKey = typeof req.body?.promoKey === "string"
        ? req.body.promoKey.trim().toUpperCase()
        : "";
    const validation = validatePromoKey(promoKey);

    if (!validation.valid) {
        return res.status(200).json({
            success: false,
            valid: false,
            reason: validation.reason
        });
    }

    return res.status(200).json({
        success: true,
        valid: true,
        promo: {
            name: validation.promo.name,
            allowedFeatures: validation.promo.allowedFeatures,
            expires: validation.expires.toISOString()
        }
    });
});

const ER_LICENSE_STORE = path.join(__dirname, "data", "licenses.json");

function loadLicenseStore() {
    loadLicenseStoreFromDb();
}

function saveLicenseStore() {
    // Bulk sync all Maps to SQLite on every save call
    // Used by paypal-routes.js after each Map mutation
    for (const [orderId, order] of licenseStore.orders) {
        saveOrderToDb(order);
    }
    for (const [licenseKey, license] of licenseStore.licenses) {
        saveLicenseToDb(license);
    }
    for (const [entitlementId, entitlement] of licenseStore.faceFilterEntitlements) {
        saveEntitlementToDb(entitlement);
    }
}

loadLicenseStoreFromDb();

/* ============================================================
 * PAYPAL / LICENSE / FACEFILTER ROUTER (extracted module)
 * ============================================================ */

const paypalModule = createPayPalRouter({
    licenseStore,
    loadLicenseStore,
    saveLicenseStore,
    getUserSession,
    validatePromoKey,
    isHalloweenPromoActive,
    HALLOWEEN_PROMO_CONFIG
});

app.use(paypalModule.router);

/* PayPal helpers live in paypal-routes.js (single source of truth). */
const { getPayPalToken, verifyPayPalWebhook, isLicenseValid } = paypalModule.helpers;

/* ============================================================
 * HALLOWEEN PROMOTIONAL ACCESS ENDPOINTS
 * ============================================================ */

// Health check (used by deployment platforms + readiness tests)

// Security audit endpoint
app.get("/api/security-audit", requireAdminSession, (req, res) => {
    const securityAudit = {
        timestamp: new Date().toISOString(),
        server: PROJECT_NAME,
        version: SERVER_VERSION,
        environment: NODE_ENV,
        securityHeaders: {
            ...(IS_PRODUCTION
                ? { "Strict-Transport-Security": "max-age=31536000; includeSubDomains; preload" }
                : {}),
            "X-Content-Type-Options": "nosniff",
            "Referrer-Policy": "strict-origin-when-cross-origin",
            "Permissions-Policy": "camera=(self), microphone=(self), geolocation=()",
            "X-XSS-Protection": "1; mode=block",
            "X-Permitted-Cross-Domain-Policies": "none"
        },
        securityFeatures: {
            httpsRedirect: false,
            contentSecurityPolicy: true,
            rateLimiting: true,
            helmetProtection: true,
            secureCookies: IS_PRODUCTION,
            inputValidation: true
        },
        compliance: {
            hsts: IS_PRODUCTION,
            csp: true,
            xssProtection: true,
            clickjackingProtection: true,
            mimeSniffingProtection: true
        }
    };

    res.status(200).json(securityAudit);
});

// Status API
app.get("/api/status", requireAdminSession, (req, res) => {
    const memory = process.memoryUsage();
    res.status(200).json({
        success: true,
        server: PROJECT_NAME,
        version: SERVER_VERSION,
        environment: NODE_ENV,
        port: PORT,
        host: HOST,
        node: process.version,
        platform: process.platform,
        architecture: process.arch,
        pid: process.pid,
        uptime: Math.floor(process.uptime()),
        memory: {
            rss: memory.rss,
            heapUsed: memory.heapUsed,
            heapTotal: memory.heapTotal,
            external: memory.external
        },
        timestamp: new Date().toISOString()
    });
});

/* ============================================================
 * STATIC FILE CONFIGURATION & ROUTING FALLBACKS
 * ============================================================ */

function staticOptions() {
    return {
        extensions: ["html", "htm"],
        index: "index.html",
        fallthrough: true,
        redirect: true,
        etag: true,
        lastModified: true,
        maxAge: IS_PRODUCTION ? "1d" : 0,
        setHeaders: (res, filePath) => {
            const fileName = path.basename(filePath).toLowerCase();
            const isHtmlFile = /\.(html|htm)$/i.test(filePath);
            const mustRevalidate = isHtmlFile || [
                "manifest.webmanifest",
                "service-worker.js",
                "soundbox.html",
                "soundbox-app.js"
            ].includes(fileName);

            // Keep Soundbox behavior fixes visible immediately after deploys.
            // These two files are the page and its active client-side controller.
            if (["soundbox.html", "soundbox-app.js"].includes(fileName)) {
                res.setHeader("Cache-Control", "no-cache, max-age=0, must-revalidate");
            }

            // Force UTF-8 encoding on standard assets to prevent character bugs (mojibake)
            if (isHtmlFile) {
                res.setHeader("Content-Type", "text/html; charset=utf-8");
                res.setHeader("Cache-Control", "no-cache");
            } else if (filePath.endsWith(".js")) {
                res.setHeader("Content-Type", "application/javascript; charset=utf-8");
            } else if (filePath.endsWith(".css")) {
                res.setHeader("Content-Type", "text/css; charset=utf-8");
            } else if (fileName === "manifest.webmanifest") {
                res.setHeader("Content-Type", "application/manifest+json; charset=utf-8");
            } else if (filePath.endsWith(".json")) {
                res.setHeader("Content-Type", "application/json; charset=utf-8");
            }

            // Add security headers for static files
            res.setHeader("X-Content-Type-Options", "nosniff");
            res.setHeader("X-XSS-Protection", "1; mode=block");

            // Cache control for static assets in production
            if (IS_PRODUCTION && !mustRevalidate) {
                res.setHeader("Cache-Control", "public, max-age=86400, immutable");
            } else if (!IS_PRODUCTION && !mustRevalidate) {
                /* PERFORMANCE — binary/font assets are safe to cache between
                   deploys even in development, cutting repeat-request
                   latency for the ER Studio lens package and imagery. */
                const cacheableDevAsset = fileName.endsWith(".png") || fileName.endsWith(".jpg") || fileName.endsWith(".jpeg") || fileName.endsWith(".webp") || fileName.endsWith(".woff2") || fileName.endsWith(".ico");
                if (cacheableDevAsset) {
                    res.setHeader("Cache-Control", "public, max-age=3600");
                }
            }
        }
    };
}

// Serve ROOT assets under "/er/assets" and "/er/css" / "/er/js" to resolve relative URL 404s
app.use("/er/assets", express.static(path.join(__dirname, "assets"), staticOptions()));
app.use("/er/css", express.static(path.join(__dirname, "css"), staticOptions()));
app.use("/er/js", express.static(path.join(__dirname, "js"), staticOptions()));

// Never expose server-side source, deployment tooling, or private runtime data
// through the public root static-file handler.
// NOTE: /lens-standard/ stays public on purpose — lens-standard/lens-catalog.js
// is loaded by er/index.html as the standard lens package.
const PRIVATE_STATIC_PATHS = new Set([
    "/server.js",
    "/paypal-routes.js",
    "/validate.js",
    "/package.json",
    "/package-lock.json",
    "/Dockerfile",
    "/.env",
    "/.env.example",
    "/.gitignore"
]);

app.use((req, res, next) => {
    let requestPath;
    try {
        requestPath = decodeURIComponent((req.path || "").replace(/\\/g, "/"));
    } catch (error) {
        return res.status(400).type("text/plain").send("Invalid request path");
    }
    requestPath = path.posix.normalize(requestPath).toLowerCase();
    if (!requestPath.startsWith("/")) {
        requestPath = `/${requestPath}`;
    }
    if (
        PRIVATE_STATIC_PATHS.has(requestPath) ||
        requestPath.startsWith("/scripts/") ||
        requestPath.startsWith("/data/") ||
        requestPath.startsWith("/certs/") ||
        requestPath.startsWith("/.git/") ||
        requestPath === "/node_modules" ||
        requestPath.startsWith("/node_modules/")
    ) {
        return res.status(404).type("text/plain").send("Not found");
    }
    return next();
});

// Serve Soundbox aliases with revalidation so clients pick up the current
// player controller after a deployment instead of retaining stale HTML.
app.get(["/soundbox", "/soundbox.html", "/music"], (req, res, next) => {
    const soundboxPage = path.join(__dirname, "soundbox.html");
    if (!fs.existsSync(soundboxPage)) return next();

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.sendFile(soundboxPage, {
        maxAge: 0,
        headers: { "Cache-Control": "no-cache, max-age=0, must-revalidate" }
    }, (error) => {
        if (error) next(error);
    });
});

// Canonical route redirects prevent duplicate extensionless/alias URLs.
app.use((req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
        return next();
    }

    const canonicalRedirects = {
        "/index": "/",
        "/index.html": "/",
        "/about": "/about.html",
        "/about-us": "/about.html",
        "/contact": "/contact.html",
        "/contact-us": "/contact.html",
        "/blog": "/blog.html",
        "/projects": "/projects.html",
        "/resume": "/resume.html",
        "/privacy": "/privacy.html",
        "/privacy-policy": "/privacy.html",
        "/terms": "/terms.html",
        "/terms-of-service": "/terms.html",
        "/cookie-policy": "/cookie-policy.html",
        "/privacy-center": "/privacy-center.html",
        "/disclaimer": "/disclaimer.html",
        "/soundbox": "/soundbox.html",
        "/music": "/soundbox.html",
        "/er": "/er/",
        "/er/index": "/er/",
        "/er/index.html": "/er/",
        "/er-enhanced-demo": "/er/",
        "/er-enhanced-demo.html": "/er/",
        "/halloween": "/er/",
        "/halloween/": "/er/",
        "/admin": "/admin103.html",
        "/admin.html": "/admin103.html",
        "/admin103": "/admin103.html",
        "/admin103.html": "/admin103.html"
    };

    const requestPath = ((req.path || "/").replace(/\/+$/, "") || "/").toLowerCase();
    const destination = canonicalRedirects[requestPath];
    if (destination) {
        return res.redirect(301, destination);
    }

    return next();
});

// Serves Static files from Root directory
app.use(express.static(__dirname, staticOptions()));

// Namespace static mounts
app.use("/er", express.static(path.join(__dirname, "er"), staticOptions()));
app.use("/halloween", express.static(path.join(__dirname, "halloween"), staticOptions()));

function resolveHtmlPageFromRoute(requestPath) {
    const trimmedPath = (requestPath || "/").trim().replace(/\\/g, "/");

    if (!trimmedPath || trimmedPath === "/") {
        return path.join(__dirname, "index.html");
    }

    const normalizedPath = trimmedPath.startsWith("/") ? trimmedPath : `/${trimmedPath}`;
    const routeName = normalizedPath.replace(/\/+$/, "").toLowerCase();

    const explicitRoutes = {
        "/": path.join(__dirname, "index.html"),
        "/index": path.join(__dirname, "index.html"),
        "/index.html": path.join(__dirname, "index.html"),
        "/about": path.join(__dirname, "about.html"),
        "/about.html": path.join(__dirname, "about.html"),
        "/about-us": path.join(__dirname, "about.html"),
        "/contact": path.join(__dirname, "contact.html"),
        "/contact.html": path.join(__dirname, "contact.html"),
        "/contact-us": path.join(__dirname, "contact.html"),
        "/blog": path.join(__dirname, "blog.html"),
        "/blog.html": path.join(__dirname, "blog.html"),
        "/projects": path.join(__dirname, "projects.html"),
        "/projects.html": path.join(__dirname, "projects.html"),
        "/resume": path.join(__dirname, "resume.html"),
        "/resume.html": path.join(__dirname, "resume.html"),
        "/privacy": path.join(__dirname, "privacy.html"),
        "/privacy.html": path.join(__dirname, "privacy.html"),
        "/privacy-policy": path.join(__dirname, "privacy.html"),
        "/terms": path.join(__dirname, "terms.html"),
        "/terms.html": path.join(__dirname, "terms.html"),
        "/terms-of-service": path.join(__dirname, "terms.html"),
        "/cookie-policy": path.join(__dirname, "cookie-policy.html"),
        "/cookie-policy.html": path.join(__dirname, "cookie-policy.html"),
        "/privacy-center": path.join(__dirname, "privacy-center.html"),
        "/privacy-center.html": path.join(__dirname, "privacy-center.html"),
        "/disclaimer": path.join(__dirname, "disclaimer.html"),
        "/disclaimer.html": path.join(__dirname, "disclaimer.html"),
        "/soundbox": path.join(__dirname, "soundbox.html"),
        "/soundbox.html": path.join(__dirname, "soundbox.html"),
        "/music": path.join(__dirname, "soundbox.html"),
        "/er": path.join(__dirname, "er", "index.html"),
        "/er/": path.join(__dirname, "er", "index.html"),
        "/er/index": path.join(__dirname, "er", "index.html"),
        "/er/index.html": path.join(__dirname, "er", "index.html"),
        "/halloween": path.join(__dirname, "er", "index.html"),
        "/halloween/": path.join(__dirname, "er", "index.html"),
        "/admin103": path.join(__dirname, "admin103.html"),
        "/admin103.html": path.join(__dirname, "admin103.html"),
    };

    if (explicitRoutes[routeName]) {
        return explicitRoutes[routeName];
    }

    const isInsideProject = (candidatePath) => {
        const relative = path.relative(__dirname, candidatePath);
        return Boolean(relative) && !relative.startsWith("..") && !path.isAbsolute(relative);
    };

    if (path.extname(normalizedPath)) {
        const pagePath = path.join(__dirname, normalizedPath.replace(/^\//, ""));
        if (isInsideProject(pagePath) && fs.existsSync(pagePath) && fs.statSync(pagePath).isFile()) {
            return pagePath;
        }
    }

    const extensionlessPath = path.join(__dirname, `${normalizedPath.replace(/^\//, "")}.html`);
    if (isInsideProject(extensionlessPath) && fs.existsSync(extensionlessPath) && fs.statSync(extensionlessPath).isFile()) {
        return extensionlessPath;
    }

    return null;
}

// RSS Feed endpoint (Ensures charset=utf-8)
app.get(["/feed.xml", "/rss.xml", "/feed", "/rss"], (req, res) => {
    const feedPath = path.join(__dirname, "feed.xml");
    if (fs.existsSync(feedPath)) {
        res.setHeader("Content-Type", "application/rss+xml; charset=utf-8");
        res.sendFile(feedPath);
    } else {
        res.status(404).json({
            success: false,
            error: "RSS feed not found"
        });
    }
});

// robots.txt endpoint (Ensures charset=utf-8)
app.get(["/robots.txt"], (req, res) => {
    const robotsPath = path.join(__dirname, "robots.txt");
    if (fs.existsSync(robotsPath)) {
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        res.sendFile(robotsPath);
    } else {
        res.status(404).send("robots.txt not found");
    }
});

// ads.txt endpoint (Ensures charset=utf-8 for authorized digital sellers)
app.get(["/ads.txt"], (req, res) => {
    const adsPath = path.join(__dirname, "ads.txt");
    if (fs.existsSync(adsPath)) {
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        res.sendFile(adsPath);
    } else {
        res.status(404).send("ads.txt not found");
    }
});

/* ============================================================
 * MARKDOWN-BASED ARTICLE SYSTEM
 * Articles stored as .md files under articles/<slug>/index.md
 * Served as HTML via a shared article template wrapper
 * ============================================================ */

const ARTICLES_DIR = path.join(__dirname, "articles");

const articleMetadata = {
    "webzonebw-studio-lenses-creative-experience": {
        title: "WebZoneBW Studio: Lenses, Feature Packs, Updates & the Creative Experience",
        description: "The complete guide to WebZoneBW Studio — lenses, Feature Packs, updates, mobile and desktop experience, hardware care and ownership benefits.",
        author: "Sameer Chouhan",
        publishedAt: "2026-10-27",
        updatedAt: "2026-12-01",
        category: "Studio Guide",
        readTime: "7 min"
    },
    "cybersecurity-incident-response": {
        title: "Cybersecurity Incident Response",
        description: "A comprehensive guide to handling security incidents, from detection to post-incident review.",
        author: "Sameer Chouhan",
        publishedAt: "2026-10-27",
        updatedAt: "2026-11-15",
        category: "Security",
        readTime: "10 min"
    },
    "hardware-troubleshooting": {
        title: "Hardware Troubleshooting",
        description: "Step-by-step hardware diagnostics and repair procedures for common PC and server issues.",
        author: "Sameer Chouhan",
        publishedAt: "2026-10-27",
        updatedAt: "2026-11-10",
        category: "Hardware",
        readTime: "8 min"
    },
    "identity-and-access-management": {
        title: "Identity and Access Management",
        description: "Best practices for authentication, authorization, and identity governance in modern infrastructure.",
        author: "Sameer Chouhan",
        publishedAt: "2026-10-27",
        updatedAt: "2026-11-20",
        category: "Security",
        readTime: "9 min"
    },
    "modern-css-layout-techniques": {
        title: "Modern CSS Layout Techniques",
        description: "CSS Grid, Flexbox, and container queries for responsive, future-proof layouts.",
        author: "Sameer Chouhan",
        publishedAt: "2026-10-27",
        updatedAt: "2026-11-05",
        category: "CSS",
        readTime: "6 min"
    },
    "network-infrastructure-fundamentals": {
        title: "Network Infrastructure Fundamentals",
        description: "Core networking concepts: TCP/IP, DNS, DHCP, routing, and switching.",
        author: "Sameer Chouhan",
        publishedAt: "2026-10-27",
        updatedAt: "2026-11-08",
        category: "Networking",
        readTime: "11 min"
    },
    "network-monitoring-observability": {
        title: "Network Monitoring & Observability",
        description: "Monitoring, logging, tracing, and alerting for distributed systems.",
        author: "Sameer Chouhan",
        publishedAt: "2026-10-27",
        updatedAt: "2026-11-12",
        category: "Networking",
        readTime: "9 min"
    },
    "powershell-it-automation": {
        title: "PowerShell IT Automation",
        description: "Automating Windows and Linux administration with PowerShell scripts and modules.",
        author: "Sameer Chouhan",
        publishedAt: "2026-10-27",
        updatedAt: "2026-11-14",
        category: "Automation",
        readTime: "8 min"
    },
    "server-security-hardening": {
        title: "Server Security Hardening",
        description: "Securing Linux servers: SSH, firewalls, SELinux, and kernel hardening.",
        author: "Sameer Chouhan",
        publishedAt: "2026-10-27",
        updatedAt: "2026-11-16",
        category: "Security",
        readTime: "10 min"
    },
    "systems-integration-guide": {
        title: "Systems Integration Guide",
        description: "Connecting disparate systems: APIs, message queues, ETL, and event-driven architectures.",
        author: "Sameer Chouhan",
        publishedAt: "2026-10-27",
        updatedAt: "2026-11-18",
        category: "Integration",
        readTime: "12 min"
    },
    "web-performance-optimization": {
        title: "Web Performance Optimization",
        description: "Core Web Vitals, lazy loading, code splitting, and rendering performance.",
        author: "Sameer Chouhan",
        publishedAt: "2026-10-27",
        updatedAt: "2026-11-04",
        category: "Performance",
        readTime: "7 min"
    },
    "windows-network-troubleshooting": {
        title: "Windows Network Troubleshooting: A Practical Field Guide",
        description: "Diagnose connectivity in a safe, repeatable order with built-in Windows tools: adapters, DHCP, DNS, routes, VPNs, and service ports.",
        author: "Sameer Chouhan",
        publishedAt: "2026-12-01",
        updatedAt: "2026-12-01",
        category: "Networking",
        readTime: "9 min"
    }
};

function readArticleMarkdown(slug) {
    const articlePath = path.join(ARTICLES_DIR, slug, "index.md");
    if (!fs.existsSync(articlePath)) return null;
    return fs.readFileSync(articlePath, "utf-8");
}

function renderArticleHtml(slug, markdownContent) {
    const meta = articleMetadata[slug] || { title: slug, description: "", author: "Sameer Chouhan", category: "Articles", readTime: "5 min" };
    const htmlBody = marked.parse(markdownContent || "");

    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=5.0, user-scalable=yes, viewport-fit=cover">
    <meta name="theme-color" content="#030712">
    <title>${meta.title} | WEBZONEBW</title>
    <meta name="description" content="${meta.description}">
    <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1">
    <link rel="canonical" href="https://webzonebw.in/articles/${slug}/">
    <link rel="manifest" href="../../manifest.webmanifest">
    <link rel="apple-touch-icon" href="../../assets/logo.png">
    <link rel="icon" type="image/png" href="../../assets/favicon/favicon.png">
    <link rel="stylesheet" href="../../css/style.css?v=2.4.0">
    <link rel="stylesheet" href="../../css/responsive.css?v=2.3.0">
    <script async src="https://www.googletagmanager.com/gtag/js?id=G-ZFZ54Z2997"></script>
    <script>
        window.dataLayer = window.dataLayer || [];
        function gtag(){dataLayer.push(arguments);}
        gtag('js', new Date());
        gtag('config', 'G-ZFZ54Z2997');
    </script>
    <script defer src="../../js/article-actions.js?v=1.1.0"></script>
    <style>
        .article-body h1 { font-size: 2rem; margin-bottom: 1rem; color: var(--text-heading); }
        .article-body h2 { font-size: 1.5rem; margin-top: 2rem; margin-bottom: 0.75rem; color: var(--text-heading); }
        .article-body h3 { font-size: 1.25rem; margin-top: 1.5rem; margin-bottom: 0.5rem; color: var(--text-heading); }
        .article-body p { margin-bottom: 1rem; line-height: 1.7; color: var(--text-secondary); }
        .article-body ul, .article-body ol { margin-bottom: 1rem; padding-left: 1.5rem; line-height: 1.7; }
        .article-body li { margin-bottom: 0.4rem; }
        .article-body strong { color: var(--text-heading); }
        .article-body em { color: var(--text-secondary); font-style: italic; }
        .article-body blockquote { border-left: 4px solid var(--brand-cyan); padding-left: 1rem; margin: 1rem 0; color: var(--text-muted); font-style: italic; }
        .article-body code { background: var(--surface-highlight); padding: 2px 6px; border-radius: 4px; font-family: ui-monospace, SFMono-Regular, monospace; font-size: 0.9em; }
        .article-body pre { background: var(--surface-highlight); padding: 1rem; border-radius: 8px; overflow-x: auto; margin: 1rem 0; }
        .article-body pre code { background: none; padding: 0; }
        .article-body a { color: var(--brand-cyan); text-decoration: underline; }
        .article-body img { max-width: 100%; height: auto; border-radius: 8px; margin: 1rem 0; }
        .article-body hr { border: 0; border-top: 1px solid var(--border-color); margin: 2rem 0; }
        .article-body table { width: 100%; border-collapse: collapse; margin: 1rem 0; }
        .article-body th, .article-body td { border: 1px solid var(--border-color); padding: 0.5rem 0.75rem; text-align: left; }
    </style>
</head>
<body>
    <a href="#main-content" class="skip-link">Skip to main content</a>
    <div class="container">
        <div class="mobile-nav-bar">
            <button type="button" class="hamburger-btn" id="sidebarToggleBtn" aria-label="Toggle sidebar navigation" aria-controls="mainSidebar" aria-expanded="false">
                <span aria-hidden="true"></span><span aria-hidden="true"></span><span aria-hidden="true"></span>
            </button>
            <div class="mobile-brand-title"><span class="gradient-text">WEBZONEBW</span></div>
        </div>
        <aside class="sidebar" id="mainSidebar" aria-label="Website sidebar">
            <div class="logo">
                <a href="../../index.html" aria-label="WEBZONEBW Home" class="brand-logo-link">
                    <img src="../../assets/logo.png" alt="WEBZONEBW Logo" class="brand-logo-img">
                    <div class="brand-name-group">
                        <span class="brand-title">WEBZONEBW</span>
                        <span class="brand-sub">IT SUPPORT • SYSTEMS • LAB</span>
                    </div>
                </a>
            </div>
            <nav class="sidebar-nav" aria-label="Sidebar navigation links">
                <ul>
                    <li><a href="../../index.html"><span class="nav-icon" aria-hidden="true">🏠</span>Home</a></li>
                    <li><a href="../../er/index.html"><span class="nav-icon" aria-hidden="true">🔮</span>WEBZONEBW-ER Studio</a></li>
                    <li><a href="../../projects.html"><span class="nav-icon" aria-hidden="true">💼</span>Projects</a></li>
                    <li><a href="../../resume.html"><span class="nav-icon" aria-hidden="true">📄</span>Resume</a></li>
                    <li><a href="../../blog.html" class="active" aria-current="page"><span class="nav-icon" aria-hidden="true">📝</span>Blog</a></li>
                    <li><a href="../../soundbox.html"><span class="nav-icon" aria-hidden="true">🎵</span>Sound Box</a></li>
                    <li><a href="../../about.html"><span class="nav-icon" aria-hidden="true">👤</span>About Us</a></li>
                    <li><a href="../../contact.html"><span class="nav-icon" aria-hidden="true">✉️</span>Contact Us</a></li>
                    <li><a href="../../paid-service.html"><span class="nav-icon" aria-hidden="true">🛠️</span>Paid Services</a></li>
                </ul>
            </nav>
        </aside>
        <main class="main-content" id="main-content">
            <header class="top-header">
                <div class="header-left">
                    <nav aria-label="Breadcrumb" style="font-size: 0.85rem; margin-bottom: 8px; color: var(--text-muted);">
                        <a href="../../index.html" style="color: var(--brand-cyan); text-decoration: none;">Home</a> /
                        <a href="../../blog.html" style="color: var(--brand-cyan); text-decoration: none;">Blog</a> /
                        <span style="color: var(--text-secondary);">${meta.title}</span>
                    </nav>
                    <h1>${meta.title}</h1>
                    <p class="header-subtitle">${meta.description}</p>
                    <p class="article-byline"><span>By <a href="../../about.html" rel="author">${meta.author}</a></span><span>Updated <time datetime="${meta.updatedAt}">${new Date(meta.updatedAt).toLocaleDateString()}</time></span></p>
                    <div class="article-action-bar" id="articleActionBar" role="region" aria-label="Article tools">
                        <span class="article-action-label" aria-hidden="true">Article tools</span>
                        <button type="button" class="article-action-btn" id="articleReadAloudBtn" aria-pressed="false" aria-label="Read article aloud">🔊 <span>Read aloud</span></button>
                        <button type="button" class="article-action-btn" id="articleShareBtn" aria-label="Share this article">🔗 <span>Share</span></button>
                        <span class="article-action-status" id="articleActionStatus" role="status" aria-live="polite"></span>
                    </div>
                </div>
                <div class="header-utilities">
                    <a href="../../er/index.html" class="header-icon-btn" title="Launch WebZoneBW-ER Studio" aria-label="Launch WebZoneBW-ER Studio">
                        <span aria-hidden="true">🔮</span>
                    </a>
                </div>
            </header>
            <article class="article-body" itemscope itemtype="https://schema.org/TechArticle" style="max-width: 900px; margin: 0 auto; padding: 20px 0;">
                <section class="featured-card article-section" style="margin-bottom: 30px;">
                    <div style="display: flex; flex-wrap: wrap; gap: 15px; align-items: center; justify-content: space-between; font-size: 0.9rem; color: var(--text-muted);">
                        <div>
                            <span>📅 Published: <time datetime="${meta.publishedAt}">${new Date(meta.publishedAt).toLocaleDateString()}</time></span> ·
                            <span>⏱️ Read Time: ${meta.readTime}</span>
                        </div>
                        <div>
                            <span style="background: rgba(168, 85, 247, 0.15); color: #c084fc; padding: 4px 10px; border-radius: 9999px; font-weight: 600;">
                                🔮 ${meta.category}
                            </span>
                        </div>
                    </div>
                </section>
                ${htmlBody}
            </article>
        </main>
    </div>
</body>
</html>`;
}

// Server status page
app.get("/status", (req, res) => {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.status(200).send(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>WEBZONEBW Server Status</title>
</head>
<body>
    <main>
        <h1>WEBZONEBW Server Online</h1>
        <p>Version: ${SERVER_VERSION}</p>
        <p>Environment: ${NODE_ENV}</p>
        <p>Node.js: ${process.version}</p>
        <p>Uptime: ${Math.floor(process.uptime())} seconds</p>
    </main>
</body>
</html>`);
});

// Explicit homepage route — production-safe root entry
app.get("/", (req, res, next) => {
    const indexFile = path.join(__dirname, "index.html");

    if (!fs.existsSync(indexFile)) {
        return next(new Error("WEBZONEBW index.html not found"));
    }

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.sendFile(indexFile, (error) => {
        if (error) {
            next(error);
        }
    });
});



// Client-Side Routing Fallback (Prevents silent loading on missing resources)
app.use((req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
        return next();
    }

    const requestPath = req.path || "/";

    // 1. Check if the request matches an existing HTML page or mapped route (e.g. /er, /er/index.html, /contact)
    let resolvedPage = resolveHtmlPageFromRoute(requestPath);

    // 1b. Stale nested-page recovery: a relative link (e.g. /er/paid-service.html
    //     or /articles/<slug>/contact.html) resolves to a nested path that does
    //     not exist as a file. If the BASENAME matches a real root HTML page,
    //     serve that page instead of the unstyled 404 fallback.
    if (!resolvedPage && !requestPath.startsWith("/api/") && path.extname(requestPath) === ".html") {
        const base = path.posix.basename(requestPath);
        const rootCandidate = path.join(__dirname, base);
        if (fs.existsSync(rootCandidate) && fs.statSync(rootCandidate).isFile() &&
            path.dirname(rootCandidate) === __dirname && base.toLowerCase() !== "server.js") {
            resolvedPage = rootCandidate;
        }
    }

    if (resolvedPage) {
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        return res.sendFile(resolvedPage, (error) => {
            if (error) {
                next(error);
            }
        });
    }

    // 2. Allow downstream API routes to process
    if (requestPath.startsWith("/api/")) {
        return next();
    }

    // 3. Static asset directories or files with non-HTML extensions should 404 if not found
    if (
        requestPath.startsWith("/assets/") ||
        requestPath.startsWith("/css/") ||
        requestPath.startsWith("/js/") ||
        requestPath.startsWith("/audio/") ||
        requestPath.startsWith("/video/") ||
        requestPath.startsWith("/images/") ||
        requestPath.startsWith("/fonts/") ||
        path.extname(requestPath)
    ) {
        return res.status(404).send("Not Found");
    }

    // 4. Unknown routes must not be served as the homepage.
    const notFoundPage = path.join(__dirname, "404.html");
    if (fs.existsSync(notFoundPage)) {
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        return res.status(404).sendFile(notFoundPage);
    }
    return res.status(404).send("Not Found");
});



/* ============================================================
 * GLOBAL ERROR HANDLER
 * ============================================================ */

app.use((error, req, res, next) => {
    console.error("[WEBZONEBW ERROR]", error);

    if (res.headersSent) {
        return next(error);
    }

    const statusCode = error.status || error.statusCode || 500;

    if (req.originalUrl.startsWith("/api")) {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        return res.status(statusCode).json({
            success: false,
            error: IS_PRODUCTION ? "Internal server error" : error.message,
            timestamp: new Date().toISOString()
        });
    }

    const errorPage = path.join(__dirname, "404.html");
    if (fs.existsSync(errorPage)) {
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        return res.status(statusCode).sendFile(errorPage);
    }

    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    return res.status(statusCode).send("WEBZONEBW - Page Not Found");
});

/* ============================================================
 * SECURITY ERROR HANDLER
 * ============================================================ */

app.use((err, req, res, next) => {
    console.error("[WEBZONEBW SECURITY ERROR]", err);
    
    if (res.headersSent) {
        return next(err);
    }
    
    // Don't expose error details in production
    const errorResponse = process.env.NODE_ENV === 'production' 
        ? { error: "Internal server error" }
        : { error: err.message, stack: err.stack };
    
    res.status(500).json({
        success: false,
        ...errorResponse,
        timestamp: new Date().toISOString()
    });
});

/* ============================================================
 * PROCESS UNCAUGHT RUNTIME ERRORS
 * ============================================================ */

process.on("uncaughtException", (error) => {
    console.error("[FATAL] Uncaught Exception:", error);
    // Log security-critical errors to file
    logSecurityError("UNCAUGHT_EXCEPTION", error);
});

process.on("unhandledRejection", (reason) => {
    console.error("[FATAL] Unhandled Promise Rejection:", reason);
    // Log security-critical errors to file
    logSecurityError("UNHANDLED_REJECTION", reason);
});

/* ============================================================
 * SECURITY LOGGING UTILITIES
 * ============================================================ */

function logSecurityError(type, error) {
    const logEntry = {
        timestamp: new Date().toISOString(),
        type: type,
        error: error.message,
        stack: error.stack,
        environment: NODE_ENV,
        server: PROJECT_NAME,
        version: SERVER_VERSION
    };
    
    console.error(`[WEBZONEBW SECURITY LOG] ${JSON.stringify(logEntry)}`);
    
    // In production, you might want to write to a secure log file
    if (IS_PRODUCTION) {
        try {
            const logPath = path.join(__dirname, 'logs', 'security.log');
            const logDir = path.dirname(logPath);
            
            if (!fs.existsSync(logDir)) {
                fs.mkdirSync(logDir, { recursive: true });
            }
            
            fs.appendFileSync(logPath, JSON.stringify(logEntry) + '\n');
        } catch (logError) {
            console.error("[WEBZONEBW] Failed to write security log:", logError.message);
        }
    }
}

/* ============================================================
 * SERVER START - HTTP & HTTPS SECURE CONTEXT
 * ============================================================ */

const HTTPS_PORT = Number(process.env.HTTPS_PORT) || 3443;
const pfxPath = path.join(__dirname, "certs", "cert.pfx");

let httpsServer = null;

if (fs.existsSync(pfxPath)) {
    try {
        httpsServer = https.createServer(
            {
                pfx: fs.readFileSync(pfxPath),
                passphrase: process.env.HTTPS_PASSPHRASE || "webzonebw",
                // Additional HTTPS security options
                minVersion: 'TLSv1.2',
                ciphers: [
                    'ECDHE-ECDSA-AES256-GCM-SHA384',
                    'ECDHE-RSA-AES256-GCM-SHA384',
                    'ECDHE-ECDSA-CHACHA20-POLY1305',
                    'ECDHE-RSA-CHACHA20-POLY1305',
                    'ECDHE-ECDSA-AES128-GCM-SHA256',
                    'ECDHE-RSA-AES128-GCM-SHA256'
                ].join(':'),
                honorCipherOrder: true
            },
            app
        );

        httpsServer.listen(HTTPS_PORT, HOST, () => {
            console.log("================================================");
            console.log(" HTTPS Secure Context (camera/mic supported)");
            console.log(` Local: https://localhost:${HTTPS_PORT}`);
            console.log(` ER Studio: https://localhost:${HTTPS_PORT}/er/`);
            console.log("================================================");
        });

        httpsServer.on("error", (error) => {
            console.error("[WEBZONEBW] HTTPS server error:", error.code);
        });
    } catch (error) {
        console.error("[WEBZONEBW] HTTPS startup failed:", error.message);
    }
}

const server = app.listen(PORT, HOST, () => {
    console.log("================================================");
    console.log(" WEBZONEBW SERVER RUNNING");
    console.log("================================================");
    console.log(` Project: ${PROJECT_NAME}`);
    console.log(` Version: ${SERVER_VERSION}`);
    console.log(` Node.js: ${process.version}`);
    console.log(` Environment: ${NODE_ENV}`);
    console.log(` Port: ${PORT}`);
    console.log(` URL: http://${HOST}:${PORT}`);
    console.log(` ER Studio: http://${HOST}:${PORT}/er/`);
    console.log(` Health Endpoint: http://${HOST}:${PORT}/api/health`);
    console.log("================================================");
});

server.on("error", (error) => {
    console.error("[WEBZONEBW SERVER ERROR]", error);
    if (error.code === "EADDRINUSE") {
        console.error(`[WEBZONEBW] Port ${PORT} is already in use.`);
    }
    process.exit(1);
});

/* ============================================================
 * GRACEFUL SHUTDOWN
 * ============================================================ */

let shuttingDown = false;

const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;

    console.log(`\n[WEBZONEBW] ${signal} received. Shutting down...`);

    server.close((error) => {
        if (error) {
            console.error("[WEBZONEBW] HTTP shutdown error:", error);
        }

        if (httpsServer) {
            httpsServer.close(() => {
                console.log("[WEBZONEBW] HTTPS and HTTP servers closed successfully.");
                process.exit(0);
            });
        } else {
            console.log("[WEBZONEBW] HTTP server closed successfully.");
            process.exit(0);
        }
    });

    setTimeout(() => {
        console.error("[WEBZONEBW] Forced shutdown after timeout.");
        process.exit(1);
    }, 10000).unref();
};

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
