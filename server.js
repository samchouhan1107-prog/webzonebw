/* ============================================================
 * WEBZONEBW - WEB SERVER
 * WEBZONE ER - STATIC SITE ENGINE
 * ------------------------------------------------------------
 * Version: 2.5.0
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
        res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Session-Id");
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

    /* Keep password-like fields exempt from the SQL-injection
       pattern scan since legitimate passwords may contain #, -- or /*.
       (All SQL queries use prepared statements.) */
    const CREDENTIAL_FIELDS = new Set(["password", "newpassword", "confirmpassword"]);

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
    db.pragma("busy_timeout = 5000");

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

    // Weekly recurring subscription records (ER Studio Premium weekly)
    db.exec(`
        CREATE TABLE IF NOT EXISTS subscriptions (
            subscriptionId TEXT PRIMARY KEY,
            email TEXT,
            plan TEXT,
            amount TEXT,
            currency TEXT,
            status TEXT,
            createdAt TEXT,
            paypalSubscriptionId TEXT,
            lastPaidThrough TEXT,
            licenseKey TEXT,
            updatedAt TEXT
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

    // PC Cleaner - scan records
    db.exec(`
        CREATE TABLE IF NOT EXISTS pc_cleaner_scans (
            scanId TEXT PRIMARY KEY,
            platform TEXT NOT NULL,
            deviceType TEXT,
            agentConnected INTEGER DEFAULT 0,
            scanType TEXT NOT NULL,
            status TEXT NOT NULL,
            filesFound INTEGER DEFAULT 0,
            spaceRecoverableBytes INTEGER DEFAULT 0,
            categories TEXT,
            startedAt TEXT NOT NULL,
            completedAt TEXT,
            errorMessage TEXT
        );
    `);

    // PC Cleaner - cleanup operation records
    db.exec(`
        CREATE TABLE IF NOT EXISTS pc_cleaner_cleanups (
            cleanupId TEXT PRIMARY KEY,
            scanId TEXT,
            operationType TEXT NOT NULL,
            status TEXT NOT NULL,
            filesDeleted INTEGER DEFAULT 0,
            spaceFreedBytes INTEGER DEFAULT 0,
            errors TEXT,
            startedAt TEXT NOT NULL,
            completedAt TEXT,
            userConfirmed INTEGER DEFAULT 0,
            FOREIGN KEY (scanId) REFERENCES pc_cleaner_scans(scanId)
        );
    `);

    // PC Cleaner - local agent connection settings
    db.exec(`
        CREATE TABLE IF NOT EXISTS pc_cleaner_settings (
            settingKey TEXT PRIMARY KEY,
            settingValue TEXT NOT NULL,
            updatedAt TEXT NOT NULL
        );
    `);

    // PC Cleaner - add deviceId/commandId columns to scans (agent-initiated polling)
    try {
        db.exec(`ALTER TABLE pc_cleaner_scans ADD COLUMN deviceId TEXT`);
    } catch (e) { /* column may already exist */ }
    try {
        db.exec(`ALTER TABLE pc_cleaner_scans ADD COLUMN commandId TEXT`);
    } catch (e) { /* column may already exist */ }

    // PC Cleaner - add commandId column to cleanups (agent-initiated polling)
    try {
        db.exec(`ALTER TABLE pc_cleaner_cleanups ADD COLUMN commandId TEXT`);
    } catch (e) { /* column may already exist */ }

    // PC Cleaner - bind scan and cleanup history rows to owning session
    try {
        db.exec(`ALTER TABLE pc_cleaner_scans ADD COLUMN ownerSessionId TEXT`);
    } catch (e) { /* column may already exist */ }
    try {
        db.exec(`ALTER TABLE pc_cleaner_cleanups ADD COLUMN ownerSessionId TEXT`);
    } catch (e) { /* column may already exist */ }

    // PC Cleaner - duplicate file records
    db.exec(`
        CREATE TABLE IF NOT EXISTS pc_cleaner_duplicates (
            duplicateId TEXT PRIMARY KEY,
            scanId TEXT NOT NULL,
            fileHash TEXT NOT NULL,
            fileSize INTEGER NOT NULL,
            fileCount INTEGER NOT NULL,
            totalSize INTEGER NOT NULL,
            filePaths TEXT NOT NULL,
            status TEXT DEFAULT 'pending',
            FOREIGN KEY (scanId) REFERENCES pc_cleaner_scans(scanId)
        );
    `);

    // ============================================================
    // LIVE CUSTOMER SUPPORT CHAT TABLES
    // ============================================================

    // Support visitors - anonymous visitor identification
    db.exec(`
        CREATE TABLE IF NOT EXISTS support_visitors (
            visitorId TEXT PRIMARY KEY,
            name TEXT,
            email TEXT,
            createdAt TEXT NOT NULL,
            lastSeenAt TEXT NOT NULL,
            isActive INTEGER DEFAULT 1
        );
    `);

    // Support conversations - conversation metadata
    db.exec(`
        CREATE TABLE IF NOT EXISTS support_conversations (
            conversationId TEXT PRIMARY KEY,
            visitorId TEXT NOT NULL,
            status TEXT DEFAULT 'open',
            mode TEXT DEFAULT 'ai',
            assignedAdminId TEXT,
            createdAt TEXT NOT NULL,
            updatedAt TEXT NOT NULL,
            lastMessageAt TEXT NOT NULL,
            FOREIGN KEY (visitorId) REFERENCES support_visitors(visitorId)
        );
    `);

    // Support messages - individual messages
    db.exec(`
        CREATE TABLE IF NOT EXISTS support_messages (
            messageId TEXT PRIMARY KEY,
            conversationId TEXT NOT NULL,
            senderType TEXT NOT NULL,
            senderId TEXT NOT NULL,
            content TEXT NOT NULL,
            messageType TEXT DEFAULT 'text',
            timestamp TEXT NOT NULL,
            status TEXT DEFAULT 'sent',
            readAt TEXT,
            mode TEXT DEFAULT 'ai',
            FOREIGN KEY (conversationId) REFERENCES support_conversations(conversationId)
        );
    `);

    // Support admins - admin accounts
    db.exec(`
        CREATE TABLE IF NOT EXISTS support_admins (
            adminId TEXT PRIMARY KEY,
            username TEXT UNIQUE NOT NULL,
            passwordHash TEXT NOT NULL,
            email TEXT,
            role TEXT DEFAULT 'support',
            createdAt TEXT NOT NULL,
            isActive INTEGER DEFAULT 1,
            lastLogin TEXT
        );
    `);

    // Support message read status - delivery/read receipts
    db.exec(`
        CREATE TABLE IF NOT EXISTS support_message_read (
            messageId TEXT NOT NULL,
            readerType TEXT NOT NULL,
            readerId TEXT NOT NULL,
            readAt TEXT NOT NULL,
            PRIMARY KEY (messageId, readerType, readerId),
            FOREIGN KEY (messageId) REFERENCES support_messages(messageId)
        );
    `);

    // Create default admin account if none exists (first-run setup)
    const existingAdmins = db.prepare("SELECT COUNT(*) AS cnt FROM support_admins").get();
    if (existingAdmins.cnt === 0) {
        const adminId = crypto.randomBytes(16).toString("hex");
        const passwordHash = crypto.createHash("sha256").update("admin123").digest("hex");
        db.prepare(
            `INSERT INTO support_admins (adminId, username, passwordHash, role, createdAt, isActive)
             VALUES (?, ?, ?, 'support', ?, 1)`
        ).run(adminId, "admin", passwordHash, new Date().toISOString());
        console.log("[SUPPORT] Default admin created: username=admin, password=admin123 (CHANGE ON FIRST LOGIN)");
    }

    // ============================================================
    // SOURCE-AWARE STUDY CHAT TABLES
    // ============================================================

    // Sources - uploaded files per conversation
    db.exec(`
        CREATE TABLE IF NOT EXISTS study_sources (
            sourceId TEXT PRIMARY KEY,
            conversationId TEXT NOT NULL,
            visitorId TEXT NOT NULL,
            fileName TEXT NOT NULL,
            fileType TEXT NOT NULL,
            fileSize INTEGER NOT NULL,
            status TEXT DEFAULT 'processing',
            extractedText TEXT,
            chunkCount INTEGER DEFAULT 0,
            errorMsg TEXT,
            createdAt TEXT NOT NULL,
            FOREIGN KEY (conversationId) REFERENCES support_conversations(conversationId),
            FOREIGN KEY (visitorId) REFERENCES support_visitors(visitorId)
        );
    `);

    // Chunks - segmented text for retrieval
    db.exec(`
        CREATE TABLE IF NOT EXISTS study_chunks (
            chunkId TEXT PRIMARY KEY,
            sourceId TEXT NOT NULL,
            chunkIndex INTEGER NOT NULL,
            content TEXT NOT NULL,
            charStart INTEGER NOT NULL,
            charEnd INTEGER NOT NULL,
            FOREIGN KEY (sourceId) REFERENCES study_sources(sourceId)
        );
    `);

    // Study materials - generated notes, quizzes, etc.
    db.exec(`
        CREATE TABLE IF NOT EXISTS study_materials (
            materialId TEXT PRIMARY KEY,
            conversationId TEXT NOT NULL,
            visitorId TEXT NOT NULL,
            type TEXT NOT NULL,
            content TEXT NOT NULL,
            sourceIds TEXT,
            createdAt TEXT NOT NULL,
            FOREIGN KEY (conversationId) REFERENCES support_conversations(conversationId),
            FOREIGN KEY (visitorId) REFERENCES support_visitors(visitorId)
        );
    `);

    // Quiz answers - tracked attempts
    db.exec(`
        CREATE TABLE IF NOT EXISTS quiz_attempts (
            attemptId TEXT PRIMARY KEY,
            materialId TEXT NOT NULL,
            visitorId TEXT NOT NULL,
            score INTEGER NOT NULL,
            total INTEGER NOT NULL,
            answers TEXT NOT NULL,
            completedAt TEXT NOT NULL,
            FOREIGN KEY (materialId) REFERENCES study_materials(materialId),
            FOREIGN KEY (visitorId) REFERENCES support_visitors(visitorId)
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

/* ============================================================
 * PC CLEANER — SECURE DEVICE PAIRING (Phase 4)
 * Mounted after session helpers are defined (see require below
 * the function declarations) to avoid circular dependency.
 * ============================================================ */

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
    faceFilterEntitlements: new Map(),  // entitlementId -> entitlement object
    subscriptions: new Map() // subscriptionId -> weekly subscription record
};

function saveSubscriptionToDb(sub) {
    db.prepare(
        `INSERT OR REPLACE INTO subscriptions (subscriptionId, email, plan, amount, currency, status, createdAt, paypalSubscriptionId, lastPaidThrough, licenseKey, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
        sub.subscriptionId, sub.email, sub.plan, sub.amount, sub.currency,
        sub.status, sub.createdAt, sub.paypalSubscriptionId || null,
        sub.lastPaidThrough || null, sub.licenseKey || null,
        sub.updatedAt || new Date().toISOString()
    );
}

function deleteSubscriptionFromDb(subscriptionId) {
    db.prepare("DELETE FROM subscriptions WHERE subscriptionId = ?").run(subscriptionId);
}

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
    const subscriptions = db.prepare("SELECT * FROM subscriptions").all();
    for (const s of subscriptions) {
        licenseStore.subscriptions.set(s.subscriptionId, s);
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
    return [
        "Path=/",
        `Max-Age=${Math.floor(SESSION_TIMEOUT / 1000)}`,
        "HttpOnly",
        "SameSite=Lax",
        IS_PRODUCTION ? "Secure" : ""
    ].filter(Boolean).join("; ");
}

function setSessionCookie(res, sessionId) {
    res.setHeader("Set-Cookie", `session_id=${encodeURIComponent(sessionId)}; ${getSessionCookieOptions()}`);
}

function clearSessionCookie(res) {
    res.setHeader("Set-Cookie", `session_id=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${IS_PRODUCTION ? "; Secure" : ""}`);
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
    
    if (!sessionId || !userSessions.has(sessionId)) {
        return null;
    }
    
    const session = userSessions.get(sessionId);
    const now = new Date();
    const sessionDuration = now - new Date(session.createdAt);
    
    // Check if session is expired
    if (sessionDuration > SESSION_TIMEOUT) {
        userSessions.delete(sessionId);
        deleteSession(sessionId);
        return null;
    }
    
    session.lastActivity = now.toISOString();
    return session;
}

// Clean up expired sessions every 10 minutes (SQLite-backed)
setInterval(cleanupExpiredSessions, 10 * 60 * 1000).unref();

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

/* ============================================================
 * USER AUTHENTICATION ENDPOINTS (used by ER Studio / PayPal)
 * Admin dashboard (admin103.html) and /api/admin/* were retired.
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

/* ============================================================
 * CONVERSATIONAL INTELLIGENCE — Chatbot API
 * ============================================================ */

const CHAT_SERVICE_MAP = {
    "computer": "Computer/Laptop Repair — hardware and software diagnostics, repairs, and optimization.",
    "laptop": "Computer/Laptop Repair — hardware and software diagnostics, repairs, and optimization.",
    "repair": "Windows & Network Repair Toolkit — practical Windows system maintenance and network troubleshooting. Repair areas: Windows Component Repair (DISM /Online /Cleanup-Image /RestoreHealth), System File Integrity (sfc /scannow), DNS Troubleshooting (ipconfig /flushdns), Network Stack Recovery (netsh winsock reset), Disk File-System Diagnostics (chkdsk C: /scan). Service approach: Diagnose → Repair → Verify → Report.",
    "dism": "Windows & Network Repair Toolkit — practical Windows system maintenance and network troubleshooting. Repair areas: Windows Component Repair (DISM /Online /Cleanup-Image /RestoreHealth), System File Integrity (sfc /scannow), DNS Troubleshooting (ipconfig /flushdns), Network Stack Recovery (netsh winsock reset), Disk File-System Diagnostics (chkdsk C: /scan). Service approach: Diagnose → Repair → Verify → Report.",
    "sfc": "Windows & Network Repair Toolkit — practical Windows system maintenance and network troubleshooting. Repair areas: Windows Component Repair (DISM /Online /Cleanup-Image /RestoreHealth), System File Integrity (sfc /scannow), DNS Troubleshooting (ipconfig /flushdns), Network Stack Recovery (netsh winsock reset), Disk File-System Diagnostics (chkdsk C: /scan). Service approach: Diagnose → Repair → Verify → Report.",
    "window": "Windows/Software Setup — installation, configuration, and setup of Windows and applications.",
    "software": "Windows/Software Setup — installation, configuration, and setup of Windows and applications.",
    "wifi": "Wi-Fi / Router Support — network connectivity, router configuration, and wireless signal issues.",
    "wi-fi": "Wi-Fi / Router Support — network connectivity, router configuration, and wireless signal issues.",
    "router": "Router / Switch Troubleshooting — professional network troubleshooting and configuration support for home and business environments.",
    "switch": "Router / Switch Troubleshooting — professional network troubleshooting and configuration support for home and business environments.",
    "printer": "Printer / Network Setup — printer installation, network sharing, and peripheral setup.",
    "network": "Printer / Network Setup — printer installation, network sharing, and peripheral setup.",
    "remote": "Remote Technical Assistance — remote desktop support and guided technical help.",
    "appointment": "Appointment / Follow-Up — scheduled service appointments and post-service follow-up.",
    "dhcp": "Router / Switch Troubleshooting — professional network troubleshooting and configuration support for home and business environments.",
    "dns": "Router / Switch Troubleshooting — professional network troubleshooting and configuration support for home and business environments.",
    "lan": "Router / Switch Troubleshooting — professional network troubleshooting and configuration support for home and business environments.",
    "ip conflict": "Router / Switch Troubleshooting — professional network troubleshooting and configuration support for home and business environments.",
    "er studio": "ER Studio Premium — lifetime license for $5.99 USD (one-time) via PayPal. Unlocks all VR scenes, 3D body pose tracking, and premium lenses.",
    "premium": "ER Studio Premium — lifetime license for $5.99 USD (one-time) via PayPal. Unlocks all VR scenes, 3D body pose tracking, and premium lenses.",
    "paypal": "ER Studio Premium — lifetime license for $5.99 USD (one-time) via PayPal. Unlocks all VR scenes, 3D body pose tracking, and premium lenses."
};

function matchChatService(text) {
    const t = String(text || "").toLowerCase();
    for (const [key, info] of Object.entries(CHAT_SERVICE_MAP)) {
        if (t.includes(key)) return info;
    }
    return null;
}

app.post("/api/chat", (req, res) => {
    try {
        const { message, history, source } = req.body || {};
        if (!message || typeof message !== "string" || message.trim().length < 1) {
            return createErrorResponse(res, 400, "INVALID_MESSAGE", "Message is required");
        }

        const m = message.trim().toLowerCase();
        const serviceInfo = matchChatService(m);

        let reply;

        // Greetings
        if (/^(hi|hello|hey|greetings|good (morning|afternoon|evening))$/.test(m)) {
            reply = "Hi there! Thanks for reaching out to WebZoneBW support. I'm here to help you with our paid tech services, pricing, or anything about getting a quote. What can I do for you today?";
        }
        // Service-specific
        else if (serviceInfo) {
            reply = `${serviceInfo} This is a paid access service. For a quote, visit the Paid Services page or submit a request via the Contact page.`;
        }
        // Pricing
        else if (/\b(price|pricing|cost|how much|fee|charge|quote|estimate)\b/.test(m)) {
            reply = "WebZoneBW paid services are quote-based. Pricing depends on your specific request. After you submit a request through the Contact page, we recommend the right service and provide a quote for your approval before any paid work begins. No fixed prices are published.";
        }
        // Contact / request
        else if (/\b(request|contact|quote|how to|order|buy|purchase|get started|start)\b/.test(m)) {
            reply = "To request a paid service, go to the Contact page and submit a request describing what you need. We'll recommend the right service and send a quote for your approval. No paid work begins before you approve the quote.";
        }
        // Subscription
        else if (/\b(subscription|recurring|monthly|annual|membership|renew)\b/.test(m)) {
            reply = "WebZoneBW paid access services are request-based (one-time quotes), not subscriptions. Each service is quoted individually before work begins.";
        }
        // Free vs paid
        else if (/\b(free|unlock|locked|access|premium access)\b/.test(m)) {
            reply = "WebZoneBW distinguishes free services, paid services and premium access. Paid access services are request-based and quoted before work. ER Studio Premium ($5.99 USD one-time) unlocks premium features. Nothing is shown as unlocked without server-side payment verification.";
        }
        // Fallback conversational response
        else {
            reply = "I'm here to help with WebZoneBW Paid Access Services. You can ask about specific services (computer repair, Windows setup, Windows & Network Repair Toolkit with DISM/SFC/DNS/Winsock/CHKDSK commands, Wi-Fi/router, printer/network, remote assistance, router/switch troubleshooting), pricing, or how to request a quote. What would you like to know?";
        }

        res.setHeader("Cache-Control", "no-store");
        res.json({ reply });
    } catch (err) {
        console.error("[/api/chat] error:", err.message);
        return createErrorResponse(res, 500, "INTERNAL_ERROR", "Failed to process chat message");
    }
});

/* ============================================================
 * SOURCE-AWARE STUDY CHAT — Upload, Management & Retrieval
 * ============================================================ */

// Multer for file uploads (memory storage, 10MB limit)
let upload;
try {
    const multer = require("multer");
    upload = multer({
        storage: multer.memoryStorage(),
        limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
        fileFilter: (req, file, cb) => {
            const allowed = [
                "application/pdf",
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                "application/vnd.openxmlformats-officedocument.presentationml.presentation",
                "text/plain",
                "text/csv",
                "image/jpeg", "image/png", "image/gif", "image/webp",
                "audio/mpeg", "audio/wav", "audio/ogg", "audio/mp3", "audio/webm"
            ];
            if (allowed.includes(file.mimetype)) {
                cb(null, true);
            } else {
                cb(new Error("Unsupported file type: " + file.mimetype));
            }
        }
    });
} catch (e) {
    console.warn("[STUDY] multer not installed — file uploads disabled. Run: npm install multer pdf-parse mammoth pptx-parser csv-parse tesseract.js openai");
    upload = null;
}

// Extract text from uploaded file based on MIME type
async function extractTextFromFile(file) {
    const { mimetype, buffer } = file;

    // Plain text
    if (mimetype === "text/plain") {
        return buffer.toString("utf-8");
    }

    // CSV
    if (mimetype === "text/csv") {
        return buffer.toString("utf-8");
    }

    // PDF
    if (mimetype === "application/pdf") {
        try {
            const pdfParse = require("pdf-parse");
            const data = await pdfParse(buffer);
            return data.text;
        } catch (e) {
            throw new Error("PDF text extraction failed: " + e.message + ". Ensure pdf-parse is installed.");
        }
    }

    // DOCX
    if (mimetype === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
        try {
            const mammoth = require("mammoth");
            const result = await mammoth.extractRawText({ buffer });
            return result.value;
        } catch (e) {
            throw new Error("DOCX text extraction failed: " + e.message + ". Ensure mammoth is installed.");
        }
    }

    // PPTX
    if (mimetype === "application/vnd.openxmlformats-officedocument.presentationml.presentation") {
        try {
            const pptxParser = require("pptx-parser");
            const slides = await pptxParser(buffer);
            return slides.map((s, i) => `--- Slide ${i + 1} ---\n` + (s.text || "")).join("\n");
        } catch (e) {
            throw new Error("PPTX text extraction failed: " + e.message + ". Ensure pptx-parser is installed.");
        }
    }

    // Images (OCR)
    if (mimetype.startsWith("image/")) {
        try {
            const Tesseract = require("tesseract.js");
            const result = await Tesseract.recognize(buffer, "eng");
            return result.data.text;
        } catch (e) {
            throw new Error("OCR failed: " + e.message + ". Ensure tesseract.js is installed.");
        }
    }

    // Audio (transcription)
    if (mimetype.startsWith("audio/")) {
        // Check for transcription provider
        const openaiKey = process.env.OPENAI_API_KEY;
        if (!openaiKey) {
            throw new Error("Audio transcription requires OPENAI_API_KEY environment variable. Configure it to enable transcription.");
        }
        try {
            const OpenAI = require("openai");
            const openai = new OpenAI({ apiKey: openaiKey });
            const audioFile = new File([buffer], "audio.mp3", { type: mimetype });
            const transcription = await openai.audio.transcriptions.create({
                file: audioFile,
                model: "whisper-1"
            });
            return transcription.text;
        } catch (e) {
            throw new Error("Audio transcription failed: " + e.message);
        }
    }

    throw new Error("Unsupported file type: " + mimetype);
}

// Chunk text into segments for retrieval
function chunkText(text, chunkSize = 500, overlap = 50) {
    const chunks = [];
    let start = 0;
    while (start < text.length) {
        const end = Math.min(start + chunkSize, text.length);
        chunks.push({
            content: text.slice(start, end),
            charStart: start,
            charEnd: end
        });
        start = end - overlap;
        if (start >= text.length) break;
        if (start < 0) start = 0;
    }
    return chunks;
}

// Search relevant chunks from sources
function searchSources(conversationId, query, topK = 5) {
    const sources = db.prepare("SELECT * FROM study_sources WHERE conversationId = ? AND status = 'ready'").all(conversationId);
    const chunks = [];
    for (const src of sources) {
        const srcChunks = db.prepare("SELECT * FROM study_chunks WHERE sourceId = ?").all(src.sourceId);
        for (const chunk of srcChunks) {
            // Simple keyword relevance scoring
            const queryWords = query.toLowerCase().split(/\s+/).filter(w => w.length > 2);
            const chunkLower = chunk.content.toLowerCase();
            let score = 0;
            for (const word of queryWords) {
                const regex = new RegExp(word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), "gi");
                const matches = chunkLower.match(regex);
                if (matches) score += matches.length;
            }
            if (score > 0) {
                chunks.push({ ...chunk, source: src, score });
            }
        }
    }
    // Sort by score descending
    chunks.sort((a, b) => b.score - a.score);
    return chunks.slice(0, topK);
}

// Build context from relevant chunks
function buildSourceContext(chunks) {
    if (!chunks || chunks.length === 0) return null;
    let context = "Relevant source content:\n\n";
    for (const c of chunks) {
        context += `--- Source: ${c.source.fileName} ---\n${c.content}\n\n`;
    }
    return context;
}

// Upload source endpoint
app.post("/api/study/upload", (req, res) => {
    if (!upload) {
        return createErrorResponse(res, 503, "UPLOAD_UNAVAILABLE", "File upload requires multer. Run: npm install multer pdf-parse mammoth pptx-parser csv-parse tesseract.js");
    }
    upload.single("file")(req, res, async (err) => {
        if (err) {
            return createErrorResponse(res, 400, "UPLOAD_ERROR", err.message);
        }
        try {
            const { conversationId, visitorId } = req.body || {};
            if (!conversationId || !visitorId || !req.file) {
                return createErrorResponse(res, 400, "INVALID_REQUEST", "conversationId, visitorId, and file are required");
            }

            const conv = db.prepare("SELECT * FROM support_conversations WHERE conversationId = ?").get(conversationId);
            if (!conv || conv.visitorId !== visitorId) {
                return createErrorResponse(res, 403, "FORBIDDEN", "Access denied to this conversation");
            }

            const sourceId = crypto.randomBytes(16).toString("hex");
            db.prepare(
                `INSERT INTO study_sources (sourceId, conversationId, visitorId, fileName, fileType, fileSize, status, createdAt)
                 VALUES (?, ?, ?, ?, ?, ?, 'processing', ?)`
            ).run(sourceId, conversationId, visitorId, req.file.originalname, req.file.mimetype, req.file.size, new Date().toISOString());

            // Extract text asynchronously
            try {
                const text = await extractTextFromFile(req.file);
                const chunks = chunkText(text);
                for (let i = 0; i < chunks.length; i++) {
                    const chunkId = crypto.randomBytes(16).toString("hex");
                    db.prepare(
                        `INSERT INTO study_chunks (chunkId, sourceId, chunkIndex, content, charStart, charEnd)
                         VALUES (?, ?, ?, ?, ?, ?)`
                    ).run(chunkId, sourceId, i, chunks[i].content, chunks[i].charStart, chunks[i].charEnd);
                }
                db.prepare(
                    "UPDATE study_sources SET status = 'ready', extractedText = ?, chunkCount = ? WHERE sourceId = ?"
                ).run(text.slice(0, 50000), chunks.length, sourceId);
            } catch (extractErr) {
                db.prepare(
                    "UPDATE study_sources SET status = 'error', errorMsg = ? WHERE sourceId = ?"
                ).run(extractErr.message, sourceId);
            }

            const source = db.prepare("SELECT * FROM study_sources WHERE sourceId = ?").get(sourceId);
            res.json({ success: true, source });
        } catch (e) {
            console.error("[/api/study/upload] error:", e.message);
            return createErrorResponse(res, 500, "INTERNAL_ERROR", "Failed to process upload");
        }
    });
});

// List sources for a conversation
app.get("/api/study/sources", (req, res) => {
    try {
        const { conversationId, visitorId } = req.query;
        if (!conversationId || !visitorId) {
            return createErrorResponse(res, 400, "INVALID_REQUEST", "conversationId and visitorId are required");
        }
        const conv = db.prepare("SELECT * FROM support_conversations WHERE conversationId = ?").get(conversationId);
        if (!conv || conv.visitorId !== visitorId) {
            return createErrorResponse(res, 403, "FORBIDDEN", "Access denied");
        }
        const sources = db.prepare("SELECT sourceId, fileName, fileType, fileSize, status, chunkCount, errorMsg, createdAt FROM study_sources WHERE conversationId = ? ORDER BY createdAt DESC").all(conversationId);
        res.json({ success: true, sources });
    } catch (e) {
        console.error("[/api/study/sources] error:", e.message);
        return createErrorResponse(res, 500, "INTERNAL_ERROR", "Failed to list sources");
    }
});

// Delete a source
app.delete("/api/study/sources/:sourceId", (req, res) => {
    try {
        const { sourceId } = req.params;
        const { visitorId } = req.body || {};
        const source = db.prepare("SELECT * FROM study_sources WHERE sourceId = ?").get(sourceId);
        if (!source) {
            return createErrorResponse(res, 404, "NOT_FOUND", "Source not found");
        }
        if (source.visitorId !== visitorId) {
            return createErrorResponse(res, 403, "FORBIDDEN", "Access denied");
        }
        // Delete chunks first
        db.prepare("DELETE FROM study_chunks WHERE sourceId = ?").run(sourceId);
        // Delete source
        db.prepare("DELETE FROM study_sources WHERE sourceId = ?").run(sourceId);
        res.json({ success: true });
    } catch (e) {
        console.error("[/api/study/sources/:id] DELETE error:", e.message);
        return createErrorResponse(res, 500, "INTERNAL_ERROR", "Failed to delete source");
    }
});

// Source-aware chat endpoint
app.post("/api/study/chat", async (req, res) => {
    try {
        const { conversationId, visitorId, message, mode = "ai" } = req.body || {};
        if (!conversationId || !visitorId || !message) {
            return createErrorResponse(res, 400, "INVALID_REQUEST", "conversationId, visitorId, and message are required");
        }
        const conv = db.prepare("SELECT * FROM support_conversations WHERE conversationId = ?").get(conversationId);
        if (!conv || conv.visitorId !== visitorId) {
            return createErrorResponse(res, 403, "FORBIDDEN", "Access denied");
        }

        // Search sources for relevant content
        const relevantChunks = searchSources(conversationId, message, 5);
        const sourceContext = buildSourceContext(relevantChunks);

        // Track which sources were used
        const usedSources = [...new Set(relevantChunks.map(c => c.source.fileName))];

        // Generate response
        let reply;
        if (sourceContext) {
            // Source-based response
            reply = `Based on your uploaded sources, here's what I found:\n\n${sourceContext}\n\nUsed sources: ${usedSources.join(", ")}\n\nNote: This answer is based on the content of your uploaded files. If you need broader information, please ask about general topics.`;
        } else {
            // Fall back to general AI response
            reply = await callConversationalAI(message, []);
        }

        // Save message
        const saved = saveMessage(conversationId, "visitor", visitorId, message, mode);

        // Save AI response
        if (mode === "ai" || mode === "hybrid") {
            const aiSaved = saveMessage(conversationId, "system", "ai-assistant", reply, "ai");
            sendSseToVisitor(visitorId, "new_message", {
                conversationId,
                messageId: aiSaved.messageId,
                senderType: "system",
                senderId: "ai-assistant",
                content: reply,
                timestamp: aiSaved.timestamp,
                mode: "ai",
                usedSources
            });
        }

        // Notify admins
        broadcastToAdmins("new_message", {
            conversationId,
            visitorId,
            messageId: saved.messageId,
            senderType: "visitor",
            content: message,
            timestamp: saved.timestamp
        });

        res.json({ success: true, reply, usedSources, sourceContext: !!sourceContext });
    } catch (e) {
        console.error("[/api/study/chat] error:", e.message);
        return createErrorResponse(res, 500, "INTERNAL_ERROR", "Failed to process study chat");
    }
});

// Generate quiz from sources
app.post("/api/study/quiz", (req, res) => {
    try {
        const { conversationId, visitorId, sourceIds, topic, difficulty = "intermediate", count = 5 } = req.body || {};
        if (!conversationId || !visitorId) {
            return createErrorResponse(res, 400, "INVALID_REQUEST", "conversationId and visitorId are required");
        }
        const conv = db.prepare("SELECT * FROM support_conversations WHERE conversationId = ?").get(conversationId);
        if (!conv || conv.visitorId !== visitorId) {
            return createErrorResponse(res, 403, "FORBIDDEN", "Access denied");
        }

        // Gather source text
        let sourceText = "";
        let usedSourceNames = [];
        if (sourceIds && sourceIds.length > 0) {
            for (const sid of sourceIds) {
                const src = db.prepare("SELECT * FROM study_sources WHERE sourceId = ? AND conversationId = ?").get(sid, conversationId);
                if (src && src.extractedText) {
                    sourceText += src.extractedText + "\n";
                    usedSourceNames.push(src.fileName);
                }
            }
        }

        if (!sourceText && !topic) {
            return res.json({
                success: false,
                message: "I couldn't find suitable study material in the available sources. Please upload the relevant content or provide a topic.",
                questions: []
            });
        }

        // Generate quiz questions from text (rule-based)
        const questions = generateQuizQuestions(sourceText || topic, difficulty, Math.min(count, 20));

        // Save as study material
        const materialId = crypto.randomBytes(16).toString("hex");
        db.prepare(
            `INSERT INTO study_materials (materialId, conversationId, visitorId, type, content, sourceIds, createdAt)
             VALUES (?, ?, ?, 'quiz', ?, ?, ?)`
        ).run(materialId, conversationId, visitorId, JSON.stringify(questions), sourceIds ? JSON.stringify(sourceIds) : null, new Date().toISOString());

        res.json({
            success: true,
            materialId,
            questions,
            usedSources: usedSourceNames,
            message: usedSourceNames.length > 0
                ? `Generated ${questions.length} quiz questions from: ${usedSourceNames.join(", ")}`
                : `Generated ${questions.length} quiz questions on the topic: ${topic}`
        });
    } catch (e) {
        console.error("[/api/study/quiz] error:", e.message);
        return createErrorResponse(res, 500, "INTERNAL_ERROR", "Failed to generate quiz");
    }
});

// Rule-based quiz question generator
function generateQuizQuestions(text, difficulty, count) {
    const questions = [];
    const sentences = text.split(/[.!?]+/).filter(s => s.trim().length > 20);
    const words = text.split(/\s+/).filter(w => w.length > 3);

    // Extract key terms (nouns-like words, capitalized words, or frequent words)
    const wordFreq = {};
    for (const w of words) {
        const clean = w.replace(/[^a-zA-Z]/g, "").toLowerCase();
        if (clean.length > 3) {
            wordFreq[clean] = (wordFreq[clean] || 0) + 1;
        }
    }
    const keyTerms = Object.entries(wordFreq)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 20)
        .map(([word]) => word);

    const distractors = ["network", "system", "process", "data", "service", "application", "configuration", "protocol"];

    for (let i = 0; i < Math.min(count, sentences.length, 20); i++) {
        const sentence = sentences[i % sentences.length].trim();
        if (sentence.length < 10) continue;

        // Find a key term in the sentence
        const sentenceWords = sentence.split(/\s+/);
        let answerWord = null;
        for (const sw of sentenceWords) {
            const clean = sw.replace(/[^a-zA-Z]/g, "").toLowerCase();
            if (keyTerms.includes(clean) && clean.length > 3) {
                answerWord = clean;
                break;
            }
        }

        if (!answerWord) {
            answerWord = keyTerms[i % keyTerms.length] || "concept";
        }

        // Create question
        const question = `According to the material, which term is associated with: "${sentence.slice(0, 80)}..."?`;
        const options = [answerWord, ...distractors.slice(0, 3)].sort(() => Math.random() - 0.5);
        const correctIndex = options.indexOf(answerWord);

        questions.push({
            id: i + 1,
            question,
            options,
            correctIndex,
            explanation: `The correct answer is "${answerWord}" because it appears in the source context: "${sentence.slice(0, 120)}..."`,
            difficulty
        });
    }

    if (questions.length === 0) {
        return [{ id: 1, question: "No sufficient content found to generate questions. Please upload more material.", options: ["OK"], correctIndex: 0, explanation: "Upload more detailed content for better quiz generation.", difficulty }];
    }

    return questions;
}

// Save quiz attempt
app.post("/api/study/quiz/attempt", (req, res) => {
    try {
        const { materialId, visitorId, score, total, answers } = req.body || {};
        if (!materialId || !visitorId || score === undefined || total === undefined) {
            return createErrorResponse(res, 400, "INVALID_REQUEST", "materialId, visitorId, score, and total are required");
        }
        const attemptId = crypto.randomBytes(16).toString("hex");
        db.prepare(
            `INSERT INTO quiz_attempts (attemptId, materialId, visitorId, score, total, answers, completedAt)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(attemptId, materialId, visitorId, score, total, JSON.stringify(answers), new Date().toISOString());
        res.json({ success: true, attemptId });
    } catch (e) {
        console.error("[/api/study/quiz/attempt] error:", e.message);
        return createErrorResponse(res, 500, "INTERNAL_ERROR", "Failed to save quiz attempt");
    }
});

// Generate study notes
app.post("/api/study/notes", (req, res) => {
    try {
        const { conversationId, visitorId, sourceIds, topic, type = "summary" } = req.body || {};
        if (!conversationId || !visitorId) {
            return createErrorResponse(res, 400, "INVALID_REQUEST", "conversationId and visitorId are required");
        }
        const conv = db.prepare("SELECT * FROM support_conversations WHERE conversationId = ?").get(conversationId);
        if (!conv || conv.visitorId !== visitorId) {
            return createErrorResponse(res, 403, "FORBIDDEN", "Access denied");
        }

        let sourceText = "";
        let usedSourceNames = [];
        if (sourceIds && sourceIds.length > 0) {
            for (const sid of sourceIds) {
                const src = db.prepare("SELECT * FROM study_sources WHERE sourceId = ? AND conversationId = ?").get(sid, conversationId);
                if (src && src.extractedText) {
                    sourceText += src.extractedText + "\n";
                    usedSourceNames.push(src.fileName);
                }
            }
        }

        if (!sourceText && !topic) {
            return res.json({
                success: false,
                message: "I couldn't find suitable study material in the available sources. Please upload the relevant content or provide a topic.",
                notes: ""
            });
        }

        const text = sourceText || topic;
        const sentences = text.split(/[.!?]+/).filter(s => s.trim().length > 10);
        const words = text.split(/\s+/).filter(w => w.length > 3);

        // Count word frequency
        const wordFreq = {};
        for (const w of words) {
            const clean = w.replace(/[^a-zA-Z]/g, "").toLowerCase();
            if (clean.length > 3) {
                wordFreq[clean] = (wordFreq[clean] || 0) + 1;
            }
        }
        const keyTerms = Object.entries(wordFreq)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 15)
            .map(([word]) => word);

        let notes = `## Study Notes\n\n`;
        notes += `**Key Terms:** ${keyTerms.join(", ")}\n\n`;
        notes += `**Summary:**\n`;
        notes += sentences.slice(0, 10).map(s => "- " + s.trim()).join("\n") + "\n\n";
        notes += `**Important Points:**\n`;
        notes += sentences.slice(10, 20).map(s => "- " + s.trim()).join("\n") + "\n\n";
        if (usedSourceNames.length > 0) {
            notes += `**Sources:** ${usedSourceNames.join(", ")}\n`;
        }

        const materialId = crypto.randomBytes(16).toString("hex");
        db.prepare(
            `INSERT INTO study_materials (materialId, conversationId, visitorId, type, content, sourceIds, createdAt)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(materialId, conversationId, visitorId, type, notes, sourceIds ? JSON.stringify(sourceIds) : null, new Date().toISOString());

        res.json({ success: true, materialId, notes, usedSources: usedSourceNames });
    } catch (e) {
        console.error("[/api/study/notes] error:", e.message);
        return createErrorResponse(res, 500, "INTERNAL_ERROR", "Failed to generate notes");
    }
});

/* ============================================================
 * CONVERSATIONAL AI — called by support system for AI responses
 * ============================================================ */
async function callConversationalAI(message, history) {
    // Use the same logic as /api/chat endpoint for consistency
    const m = String(message || "").trim().toLowerCase();
    if (!m) return null;

    // Greetings
    if (/^(hi|hello|hey|greetings|good (morning|afternoon|evening))$/.test(m)) {
        return "Hi there! Thanks for reaching out to WebZoneBW support. I can help you with our paid tech services, pricing, or how to request a quote. What would you like to know?";
    }

    // Service-specific
    const serviceInfo = matchChatService(m);
    if (serviceInfo) {
        return `${serviceInfo} This is a paid access service. For a quote, visit the Paid Services page or submit a request via the Contact page.`;
    }

    // Pricing
    if (/\b(price|pricing|cost|how much|fee|charge|quote|estimate)\b/.test(m)) {
        return "WebZoneBW paid services are quote-based. Pricing depends on your specific request. After you submit a request through the Contact page, we recommend the right service and provide a quote for your approval before any paid work begins. No fixed prices are published.";
    }

    // Contact / request
    if (/\b(request|contact|quote|how to|order|buy|purchase|get started|start)\b/.test(m)) {
        return "To request a paid service, go to the Contact page and submit a request describing what you need. We'll recommend the right service and send a quote for your approval. No paid work begins before you approve the quote.";
    }

    // Subscription
    if (/\b(subscription|recurring|monthly|annual|membership|renew)\b/.test(m)) {
        return "WebZoneBW paid access services are request-based (one-time quotes), not subscriptions. Each service is quoted individually before work begins.";
    }

    // Free vs paid
    if (/\b(free|unlock|locked|access|premium access)\b/.test(m)) {
        return "WebZoneBW distinguishes free services, paid services and premium access. Paid access services are request-based and quoted before work. ER Studio Premium ($5.99 USD one-time) unlocks premium features. Nothing is shown as unlocked without server-side payment verification.";
    }

    // Fallback
    return "I'm here to help with WebZoneBW Paid Access Services. You can ask about specific services (computer repair, Windows setup, Windows & Network Repair Toolkit, Wi-Fi/router, printer/network, remote assistance, router/switch troubleshooting), pricing, or how to request a quote. What would you like to know?";
}

/* ============================================================
 * LIVE CUSTOMER SUPPORT CHAT SYSTEM
 * Real-time visitor-to-admin messaging with AI + human support
 * ============================================================ */

// In-memory SSE connection stores (visitorId => response, adminId => response)
const visitorSseConnections = new Map(); // visitorId => res
const adminSseConnections = new Map(); // adminId => res
const adminTypingMap = new Map(); // adminId => true
const visitorTypingMap = new Map(); // visitorId => true

// Generate unique ID (fallback only)
function generateId() {
    return crypto.randomBytes(16).toString("hex");
}

// Current timestamp ISO
function nowIso() {
    return new Date().toISOString();
}

// Get or create visitor
function getOrCreateVisitor(visitorId, name, email) {
    let visitor = db.prepare("SELECT * FROM support_visitors WHERE visitorId = ?").get(visitorId);
    if (!visitor) {
        db.prepare(
            `INSERT INTO support_visitors (visitorId, name, email, createdAt, lastSeenAt, isActive)
             VALUES (?, ?, ?, ?, ?, 1)`
        ).run(visitorId, name || null, email || null, nowIso(), nowIso());
        visitor = { visitorId, name, email, createdAt: nowIso(), lastSeenAt: nowIso(), isActive: 1 };
    } else {
        db.prepare("UPDATE support_visitors SET lastSeenAt = ?, isActive = 1 WHERE visitorId = ?")
            .run(nowIso(), visitorId);
        visitor = { ...visitor, lastSeenAt: nowIso(), isActive: 1 };
    }
    return visitor;
}

// Get or create conversation for visitor
function getOrCreateConversation(visitorId) {
    let conv = db.prepare(
        "SELECT * FROM support_conversations WHERE visitorId = ? AND status IN ('open', 'pending') ORDER BY updatedAt DESC LIMIT 1"
    ).get(visitorId);

    if (!conv) {
        const conversationId = generateId();
        db.prepare(
            `INSERT INTO support_conversations (conversationId, visitorId, status, mode, createdAt, updatedAt, lastMessageAt)
             VALUES (?, ?, 'open', 'ai', ?, ?, ?)`
        ).run(conversationId, visitorId, nowIso(), nowIso(), nowIso());
        conv = {
            conversationId,
            visitorId,
            status: "open",
            mode: "ai",
            createdAt: nowIso(),
            updatedAt: nowIso(),
            lastMessageAt: nowIso()
        };
    }
    return conv;
}

// Send SSE event to a visitor
function sendSseToVisitor(visitorId, event, data) {
    const res = visitorSseConnections.get(visitorId);
    if (res && !res.writableEnded) {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    }
}

// Send SSE event to an admin
function sendSseToAdmin(adminId, event, data) {
    const res = adminSseConnections.get(adminId);
    if (res && !res.writableEnded) {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    }
}

// Broadcast new message to all admins
function broadcastToAdmins(event, data, excludeAdminId = null) {
    for (const [adminId, res] of adminSseConnections) {
        if (excludeAdminId && adminId === excludeAdminId) continue;
        if (res && !res.writableEnded) {
            res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        }
    }
}

// Save a message
function saveMessage(conversationId, senderType, senderId, content, mode = "ai") {
    const messageId = generateId();
    const timestamp = nowIso();
    db.prepare(
        `INSERT INTO support_messages (messageId, conversationId, senderType, senderId, content, messageType, timestamp, status, mode)
         VALUES (?, ?, ?, ?, ?, 'text', ?, 'sent', ?)`
    ).run(messageId, conversationId, senderType, senderId, content, timestamp, mode);

    // Update conversation lastMessageAt and updatedAt
    db.prepare(
        "UPDATE support_conversations SET lastMessageAt = ?, updatedAt = ? WHERE conversationId = ?"
    ).run(timestamp, timestamp, conversationId);

    return { messageId, timestamp };
}

// Mark messages as read
function markMessagesRead(conversationId, readerType, readerId) {
    const unread = db.prepare(
        "SELECT messageId FROM support_messages WHERE conversationId = ? AND senderType != ? AND status != 'read'"
    ).all(conversationId, readerType);
    const now = nowIso();
    for (const m of unread) {
        db.prepare(
            `INSERT OR REPLACE INTO support_message_read (messageId, readerType, readerId, readAt)
             VALUES (?, ?, ?, ?)`
        ).run(m.messageId, readerType, readerId, now);
        db.prepare("UPDATE support_messages SET status = 'read', readAt = ? WHERE messageId = ?")
            .run(now, m.messageId);
    }
    return unread.length;
}

// Get conversation messages
function getConversationMessages(conversationId, limit = 100) {
    return db.prepare(
        `SELECT * FROM support_messages WHERE conversationId = ? ORDER BY timestamp ASC LIMIT ?`
    ).all(conversationId, limit);
}

// Get all conversations with visitor info
function getAllConversations() {
    return db.prepare(`
        SELECT c.*, v.name, v.email, v.lastSeenAt,
               (SELECT COUNT(*) FROM support_messages m WHERE m.conversationId = c.conversationId AND m.senderType = 'visitor' AND m.status != 'read') AS unreadCount,
               (SELECT m.content FROM support_messages m WHERE m.conversationId = c.conversationId ORDER BY m.timestamp DESC LIMIT 1) AS lastMessagePreview
        FROM support_conversations c
        LEFT JOIN support_visitors v ON c.visitorId = v.visitorId
        ORDER BY c.lastMessageAt DESC
    `).all();
}

// ============================================================
// VISITOR API ENDPOINTS
// ============================================================

// Create or get visitor session
app.post("/api/support/visitor", (req, res) => {
    try {
        const { visitorId, name, email } = req.body || {};
        if (!visitorId || typeof visitorId !== "string") {
            return createErrorResponse(res, 400, "INVALID_VISITOR", "Visitor ID is required");
        }
        const visitor = getOrCreateVisitor(visitorId, name, email);
        const conversation = getOrCreateConversation(visitorId);
        res.json({
            success: true,
            visitor,
            conversation,
            timestamp: nowIso()
        });
    } catch (err) {
        console.error("[/api/support/visitor] error:", err.message);
        return createErrorResponse(res, 500, "INTERNAL_ERROR", "Failed to create visitor");
    }
});

// Get messages for a conversation
app.get("/api/support/conversations/:conversationId/messages", (req, res) => {
    try {
        const { conversationId } = req.params;
        const { visitorId } = req.query;
        const conv = db.prepare("SELECT * FROM support_conversations WHERE conversationId = ?").get(conversationId);
        if (!conv) {
            return createErrorResponse(res, 404, "NOT_FOUND", "Conversation not found");
        }
        if (visitorId && conv.visitorId !== visitorId) {
            return createErrorResponse(res, 403, "FORBIDDEN", "Access denied to this conversation");
        }
        const messages = getConversationMessages(conversationId);
        // Mark as read by visitor
        if (visitorId) {
            markMessagesRead(conversationId, "visitor", visitorId);
        }
        res.json({ success: true, conversation: conv, messages });
    } catch (err) {
        console.error("[/api/support/conversations/:id/messages] error:", err.message);
        return createErrorResponse(res, 500, "INTERNAL_ERROR", "Failed to get messages");
    }
});

// Send a message (visitor)
app.post("/api/support/messages", async (req, res) => {
    try {
        const { conversationId, visitorId, content, mode = "ai" } = req.body || {};
        if (!conversationId || !visitorId || !content) {
            return createErrorResponse(res, 400, "INVALID_REQUEST", "conversationId, visitorId, and content are required");
        }
        const conv = db.prepare("SELECT * FROM support_conversations WHERE conversationId = ?").get(conversationId);
        if (!conv) {
            return createErrorResponse(res, 404, "NOT_FOUND", "Conversation not found");
        }
        if (conv.visitorId !== visitorId) {
            return createErrorResponse(res, 403, "FORBIDDEN", "Access denied to this conversation");
        }

        const saved = saveMessage(conversationId, "visitor", visitorId, content, mode);

        // If AI mode, generate AI response and push to visitor via SSE
        if (mode === "ai" || mode === "hybrid") {
            try {
                const aiReply = await callConversationalAI(content, []);
                if (aiReply) {
                    const aiSaved = saveMessage(conversationId, "system", "ai-assistant", aiReply, "ai");
                    // Push AI response to visitor via SSE
                    sendSseToVisitor(visitorId, "new_message", {
                        conversationId,
                        messageId: aiSaved.messageId,
                        senderType: "system",
                        senderId: "ai-assistant",
                        content: aiReply,
                        timestamp: aiSaved.timestamp,
                        mode: "ai"
                    });
                }
            } catch (e) {
                console.error("[AI] AI response failed:", e.message);
            }
        }

        // Notify all admins via SSE
        broadcastToAdmins("new_message", {
            conversationId,
            visitorId,
            messageId: saved.messageId,
            senderType: "visitor",
            content,
            timestamp: saved.timestamp
        });

        // Notify the visitor's own SSE (echo for delivery confirmation)
        sendSseToVisitor(visitorId, "message_sent", {
            messageId: saved.messageId,
            status: "sent",
            timestamp: saved.timestamp
        });

        res.json({ success: true, messageId: saved.messageId, timestamp: saved.timestamp });
    } catch (err) {
        console.error("[/api/support/messages] error:", err.message);
        return createErrorResponse(res, 500, "INTERNAL_ERROR", "Failed to send message");
    }
});

// SSE stream for visitor (receive real-time messages)
app.get("/api/support/stream", (req, res) => {
    const { visitorId } = req.query;
    if (!visitorId) {
        return createErrorResponse(res, 400, "INVALID_REQUEST", "visitorId is required");
    }

    res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        "Connection": "keep-alive",
        "X-Accel-Buffering": "no"
    });

    // Send initial connection event
    res.write(`event: connected\ndata: ${JSON.stringify({ visitorId, timestamp: nowIso() })}\n\n`);

    // Store connection
    visitorSseConnections.set(visitorId, res);

    // Send any unread messages
    const conv = db.prepare("SELECT * FROM support_conversations WHERE visitorId = ? AND status = 'open' ORDER BY updatedAt DESC LIMIT 1").get(visitorId);
    if (conv) {
        const messages = getConversationMessages(conv.conversationId, 50);
        res.write(`event: history\ndata: ${JSON.stringify({ conversationId: conv.conversationId, messages, mode: conv.mode })}\n\n`);
    }

    req.on("close", () => {
        visitorSseConnections.delete(visitorId);
        res.end();
    });
    req.on("error", () => {
        visitorSseConnections.delete(visitorId);
        res.end();
    });
});

// ============================================================
// ADMIN API ENDPOINTS
// ============================================================

// Admin login
app.post("/api/admin/login", (req, res) => {
    try {
        const { username, password } = req.body || {};
        if (!username || !password) {
            return createErrorResponse(res, 400, "INVALID_CREDENTIALS", "Username and password are required");
        }
        const admin = db.prepare("SELECT * FROM support_admins WHERE username = ? AND isActive = 1").get(username);
        if (!admin) {
            return createErrorResponse(res, 401, "INVALID_CREDENTIALS", "Invalid username or password");
        }
        const passwordHash = crypto.createHash("sha256").update(password).digest("hex");
        if (admin.passwordHash !== passwordHash) {
            return createErrorResponse(res, 401, "INVALID_CREDENTIALS", "Invalid username or password");
        }
        const adminSessionId = generateId();
        db.prepare("UPDATE support_admins SET lastLogin = ? WHERE adminId = ?").run(nowIso(), admin.adminId);
        res.json({
            success: true,
            adminId: admin.adminId,
            username: admin.username,
            role: admin.role,
            sessionId: adminSessionId,
            timestamp: nowIso()
        });
    } catch (err) {
        console.error("[/api/admin/login] error:", err.message);
        return createErrorResponse(res, 500, "INTERNAL_ERROR", "Admin login failed");
    }
});

// Admin logout
app.post("/api/admin/logout", (req, res) => {
    const { adminId } = req.body || {};
    if (adminId) {
        adminSseConnections.delete(adminId);
        adminTypingMap.delete(adminId);
    }
    res.json({ success: true });
});

// Get admin session
app.get("/api/admin/session", (req, res) => {
    const { adminId } = req.query;
    if (!adminId) {
        return createErrorResponse(res, 401, "NO_ADMIN_SESSION", "Admin ID required");
    }
    const admin = db.prepare("SELECT adminId, username, role, isActive, lastLogin FROM support_admins WHERE adminId = ? AND isActive = 1").get(adminId);
    if (!admin) {
        return createErrorResponse(res, 401, "INVALID_ADMIN", "Invalid admin session");
    }
    res.json({ success: true, admin });
});

// List all conversations (admin)
app.get("/api/admin/conversations", (req, res) => {
    try {
        const { status, mode, search } = req.query;
        let conversations = getAllConversations();
        if (status) {
            conversations = conversations.filter(c => c.status === status);
        }
        if (mode) {
            conversations = conversations.filter(c => c.mode === mode);
        }
        if (search) {
            const s = search.toLowerCase();
            conversations = conversations.filter(c =>
                (c.visitorId && c.visitorId.toLowerCase().includes(s)) ||
                (c.name && c.name.toLowerCase().includes(s)) ||
                (c.email && c.email.toLowerCase().includes(s)) ||
                (c.conversationId && c.conversationId.toLowerCase().includes(s))
            );
        }
        res.json({ success: true, conversations });
    } catch (err) {
        console.error("[/api/admin/conversations] error:", err.message);
        return createErrorResponse(res, 500, "INTERNAL_ERROR", "Failed to get conversations");
    }
});

// Get conversation messages (admin)
app.get("/api/admin/conversations/:conversationId/messages", (req, res) => {
    try {
        const { conversationId } = req.params;
        const { adminId } = req.query;
        const conv = db.prepare("SELECT * FROM support_conversations WHERE conversationId = ?").get(conversationId);
        if (!conv) {
            return createErrorResponse(res, 404, "NOT_FOUND", "Conversation not found");
        }
        const messages = getConversationMessages(conversationId);
        if (adminId) {
            markMessagesRead(conversationId, "admin", adminId);
        }
        res.json({ success: true, conversation: conv, messages });
    } catch (err) {
        console.error("[/api/admin/conversations/:id/messages] error:", err.message);
        return createErrorResponse(res, 500, "INTERNAL_ERROR", "Failed to get messages");
    }
});

// Send admin reply
app.post("/api/admin/messages", (req, res) => {
    try {
        const { conversationId, adminId, content } = req.body || {};
        if (!conversationId || !adminId || !content) {
            return createErrorResponse(res, 400, "INVALID_REQUEST", "conversationId, adminId, and content are required");
        }
        const conv = db.prepare("SELECT * FROM support_conversations WHERE conversationId = ?").get(conversationId);
        if (!conv) {
            return createErrorResponse(res, 404, "NOT_FOUND", "Conversation not found");
        }

        const saved = saveMessage(conversationId, "admin", adminId, content, conv.mode);

        // Notify visitor via SSE
        sendSseToVisitor(conv.visitorId, "new_message", {
            conversationId,
            messageId: saved.messageId,
            senderType: "admin",
            senderId: adminId,
            content,
            timestamp: saved.timestamp
        });

        // Echo back to admin
        sendSseToAdmin(adminId, "message_sent", {
            messageId: saved.messageId,
            status: "sent",
            timestamp: saved.timestamp
        });

        res.json({ success: true, messageId: saved.messageId, timestamp: saved.timestamp });
    } catch (err) {
        console.error("[/api/admin/messages] error:", err.message);
        return createErrorResponse(res, 500, "INTERNAL_ERROR", "Failed to send message");
    }
});

// Update conversation status (admin)
app.put("/api/admin/conversations/:conversationId/status", (req, res) => {
    try {
        const { conversationId } = req.params;
        const { status, mode, assignedAdminId } = req.body || {};
        const conv = db.prepare("SELECT * FROM support_conversations WHERE conversationId = ?").get(conversationId);
        if (!conv) {
            return createErrorResponse(res, 404, "NOT_FOUND", "Conversation not found");
        }
        const updates = [];
        const values = [];
        if (status) { updates.push("status = ?"); values.push(status); }
        if (mode) { updates.push("mode = ?"); values.push(mode); }
        if (assignedAdminId !== undefined) { updates.push("assignedAdminId = ?"); values.push(assignedAdminId); }
        updates.push("updatedAt = ?");
        values.push(nowIso());
        values.push(conversationId);
        db.prepare(`UPDATE support_conversations SET ${updates.join(", ")} WHERE conversationId = ?`).run(...values);
        res.json({ success: true, conversationId, updated: { status, mode, assignedAdminId } });
    } catch (err) {
        console.error("[/api/admin/conversations/:id/status] error:", err.message);
        return createErrorResponse(res, 500, "INTERNAL_ERROR", "Failed to update conversation");
    }
});

// Get unread count (admin)
app.get("/api/admin/unread-count", (req, res) => {
    try {
        const { adminId } = req.query;
        const count = db.prepare(
            `SELECT COUNT(*) AS cnt FROM support_messages m
             JOIN support_conversations c ON m.conversationId = c.conversationId
             WHERE m.senderType = 'visitor' AND m.status != 'read'`
        ).get().cnt;
        res.json({ success: true, unreadCount: count });
    } catch (err) {
        console.error("[/api/admin/unread-count] error:", err.message);
        return createErrorResponse(res, 500, "INTERNAL_ERROR", "Failed to get unread count");
    }
});

// SSE stream for admin (receive real-time visitor messages)
app.get("/api/admin/stream", (req, res) => {
    const { adminId } = req.query;
    if (!adminId) {
        return createErrorResponse(res, 400, "INVALID_REQUEST", "adminId is required");
    }

    res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        "Connection": "keep-alive",
        "X-Accel-Buffering": "no"
    });

    // Send initial connection event
    res.write(`event: connected\ndata: ${JSON.stringify({ adminId, timestamp: nowIso() })}\n\n`);

    // Send unread count
    const count = db.prepare(
        `SELECT COUNT(*) AS cnt FROM support_messages m
         JOIN support_conversations c ON m.conversationId = c.conversationId
         WHERE m.senderType = 'visitor' AND m.status != 'read'`
    ).get().cnt;
    res.write(`event: unread_count\ndata: ${JSON.stringify({ count })}\n\n`);

    // Store connection
    adminSseConnections.set(adminId, res);

    req.on("close", () => {
        adminSseConnections.delete(adminId);
        adminTypingMap.delete(adminId);
        res.end();
    });
    req.on("error", () => {
        adminSseConnections.delete(adminId);
        adminTypingMap.delete(adminId);
        res.end();
    });
});

// Typing indicator (visitor)
app.post("/api/support/typing", (req, res) => {
    try {
        const { visitorId, isTyping } = req.body || {};
        if (!visitorId) {
            return createErrorResponse(res, 400, "INVALID_REQUEST", "visitorId is required");
        }
        if (isTyping) {
            visitorTypingMap.set(visitorId, true);
            setTimeout(() => visitorTypingMap.delete(visitorId), 3000);
        } else {
            visitorTypingMap.delete(visitorId);
        }
        broadcastToAdmins("typing", { visitorId, isTyping: !!isTyping });
        res.json({ success: true });
    } catch (err) {
        return createErrorResponse(res, 500, "INTERNAL_ERROR", "Typing indicator failed");
    }
});

// Typing indicator (admin)
app.post("/api/admin/typing", (req, res) => {
    try {
        const { adminId, conversationId, isTyping } = req.body || {};
        if (!adminId || !conversationId) {
            return createErrorResponse(res, 400, "INVALID_REQUEST", "adminId and conversationId are required");
        }
        if (isTyping) {
            adminTypingMap.set(adminId, true);
            setTimeout(() => adminTypingMap.delete(adminId), 3000);
        } else {
            adminTypingMap.delete(adminId);
        }
        sendSseToVisitor(
            db.prepare("SELECT visitorId FROM support_conversations WHERE conversationId = ?").get(conversationId).visitorId,
            "admin_typing",
            { conversationId, adminId, isTyping: !!isTyping }
        );
        res.json({ success: true });
    } catch (err) {
        return createErrorResponse(res, 500, "INTERNAL_ERROR", "Typing indicator failed");
    }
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

/* ============================================================
 * PC CLEANER API — DEVICE COMMAND ROUTE & WEB CLEANER
 * ============================================================
 * All PC Cleaner routes require an active session.
 * Windows mode uses agent-initiated device polling: commands are
 * queued via /api/pc-cleaner/device/command and picked up by the
 * native agent over HTTPS. The server never connects to a visitor's
 * 127.0.0.1. Mobile mode performs browser/site-data cleanup only.
 * ============================================================ */

// In-memory tracking of active scan/cleanup operations with ownership
const pcCleanerOperations = new Map(); // operationId => { sessionId, operationType, startedAt, deviceId? }

// Cancellation set for agent-initiated polling operations (Windows/agent mode).
// The Windows agent checks this set on its next poll and honours cancellation.
const CANCELLED_OPERATIONS = new Set();

// Dedicated rate limiting for PC Cleaner scan/cleanup endpoints (stricter than the
// general /api limiter) to mitigate repeated cleanup requests and abuse.
const pcCleanerRequestCounts = new Map(); // ip => [timestamps]
const PC_CLEANER_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const PC_CLEANER_MAX_REQUESTS = 30;          // per IP per window
const PC_CLEANER_MAX_REQUESTS_PER_IP = 30;

function pcCleanerRateLimiter(req, res, next) {
    const ip = req.ip || req.connection.remoteAddress || "unknown";
    const now = Date.now();

    if (!pcCleanerRequestCounts.has(ip)) {
        pcCleanerRequestCounts.set(ip, []);
    }
    const timestamps = pcCleanerRequestCounts.get(ip);

    // Evict expired entries
    while (timestamps.length > 0 && timestamps[0] <= now - PC_CLEANER_WINDOW_MS) {
        timestamps.shift();
    }

    if (timestamps.length >= PC_CLEANER_MAX_REQUESTS_PER_IP) {
        return createErrorResponse(res, 429, 'PC_CLEANER_RATE_LIMIT_EXCEEDED',
            'Too many PC Cleaner requests from your IP. Please try again later.', {
                retryAfter: Math.ceil(PC_CLEANER_WINDOW_MS / 1000),
                limit: PC_CLEANER_MAX_REQUESTS_PER_IP
            });
    }

    timestamps.push(now);
    res.setHeader("X-RateLimit-Limit", PC_CLEANER_MAX_REQUESTS_PER_IP);
    res.setHeader("X-RateLimit-Remaining", Math.max(0, PC_CLEANER_MAX_REQUESTS_PER_IP - timestamps.length));
    res.setHeader("X-RateLimit-Reset", new Date(now + PC_CLEANER_WINDOW_MS).toISOString());

    next();
}

// Auto-cleanup stale rate-limit entries every 5 minutes
setInterval(() => {
    const now = Date.now();
    for (const [ip, timestamps] of pcCleanerRequestCounts.entries()) {
        while (timestamps.length > 0 && timestamps[0] <= now - PC_CLEANER_WINDOW_MS) {
            timestamps.shift();
        }
        if (timestamps.length === 0) {
            pcCleanerRequestCounts.delete(ip);
        }
    }
}, 5 * 60 * 1000).unref();

function requirePcCleanerSession(req, res) {
    const session = getUserSession(req);
    if (!session) {
        return createErrorResponse(res, 401, 'NO_SESSION', 'Active session required for PC Cleaner operations.');
    }
    return session;
}

// CSRF double-submit token validation for destructive PC Cleaner operations.
// Tokens are session-bound and reusable within a 1-hour window. They are rotated
// (a new token issued) after every successful mutating operation so the
// exposure window of any single token is limited.
const pcCleanerCsrfTokens = new Map(); // token => { sessionId, createdAt }

function generatePcCleanerCsrfToken(sessionId) {
    const token = crypto.randomBytes(32).toString("hex");
    pcCleanerCsrfTokens.set(token, {
        sessionId,
        createdAt: Date.now(),
    });
    // Cleanup old tokens (older than 1 hour)
    const cutoff = Date.now() - 3600000;
    for (const [t, info] of pcCleanerCsrfTokens.entries()) {
        if (info.createdAt < cutoff) {
            pcCleanerCsrfTokens.delete(t);
        }
    }
    return token;
}

function rotatePcCleanerCsrfToken(sessionId) {
    // Issue a fresh token for the session and return it.
    return generatePcCleanerCsrfToken(sessionId);
}

function validatePcCleanerCsrfToken(req) {
    const headerToken = req.headers["x-pc-cleaner-csrf"];
    const bodyToken = req.body && req.body.csrfToken;
    const token = headerToken || bodyToken;
    if (!token) return false;
    const info = pcCleanerCsrfTokens.get(token);
    if (!info) return false;
    // Bind token to the session that created it
    const session = getUserSession(req);
    if (!session || info.sessionId !== session.sessionId) return false;
    return true;
}

function validatePcCleanerPath(filePath) {
    // Allowlist of safe cleanup directories on Windows (temp/cache only).
    // LOCALAPPDATA itself is NOT allowed — only its Temp and cache subdirectories.
    const tempRoot = process.env.TEMP || "C:\\Windows\\Temp";
    const tmpRoot = process.env.TMP || "C:\\Windows\\Temp";
    const localAppData = process.env.LOCALAPPDATA || "";
    const allowedRoots = [
        tempRoot,
        tmpRoot,
        localAppData ? path.win32.join(localAppData, "Temp") : "",
        localAppData ? path.win32.join(localAppData, "Microsoft", "Windows", "INetCache") : "",
        localAppData ? path.win32.join(localAppData, "Microsoft", "Windows", "WebCache") : "",
        localAppData ? path.win32.join(localAppData, "Microsoft", "Windows", "Explorer") : "",
    ].filter(Boolean);

    if (typeof filePath !== "string" || !filePath.trim()) return false;

    // Reject null bytes and raw traversal sequences up front
    const raw = filePath;
    if (raw.includes("\0")) return false;

    // Resolve symlinks, junctions and reparse points server-side when the
    // path exists locally; otherwise rely on lexical Windows normalization.
    let real = "";
    try {
        real = fs.realpathSync(raw).replace(/\//g, "\\").toLowerCase();
    } catch (e) {
        real = "";
    }

    const normalized = path.win32.normalize(raw.replace(/\//g, "\\")).toLowerCase();

    // Reject any path that still contains traversal after normalization
    const parts = normalized.split("\\");
    if (parts.includes("..")) return false;

    // Function to test a candidate path against blocked/allowed prefixes
    const checkCandidate = (candidate) => {
        const blockedRoots = [
            "c:\\windows\\system32", "c:\\windows\\syswow64",
            "c:\\windows\\winsxs", "c:\\windows\\boot", "c:\\windows\\winre",
            "c:\\windows\\tasks"
        ];
        for (const blocked of blockedRoots) {
            if (candidate === blocked || candidate.startsWith(blocked + "\\")) return { blocked: true };
        }
        const personalFolders = ["\\documents\\", "\\desktop\\", "\\pictures\\", "\\downloads\\", "\\documents and settings\\"];
        for (const personal of personalFolders) {
            if (candidate.includes(personal)) return { blocked: true };
        }
        return { blocked: false };
    };

    for (const candidate of [normalized, real].filter(Boolean)) {
        if (checkCandidate(candidate).blocked) return false;
    }

    const allowedNormalized = allowedRoots.map(r =>
        path.win32.normalize(String(r || "").replace(/\//g, "\\")).replace(/\\+$/, "").toLowerCase()
    );
    for (const root of allowedNormalized) {
        if ((normalized.startsWith(root + "\\") || normalized === root) ||
            (real && (real.startsWith(root + "\\") || real === root))) {
            return true;
        }
    }
    return false;
}

// Public read-only status of the three PC Cleaner platform downloads.
// Checks strictly allowlisted paths on disk and never fabricates missing builds.
const PC_CLEANER_DOWNLOAD_TARGETS = {
    windows: {
        version: "1.0.7",
        channel: "candidate-portable",
        relativePath: "pc-cleaner/downloads/WEBZONEBW-PC-Cleaner-Windows-1.0.7.exe",
        downloadUrl: "/pc-cleaner/downloads/WEBZONEBW-PC-Cleaner-Windows-1.0.7.exe",
        filename: "WEBZONEBW-PC-Cleaner-Windows-1.0.7.exe",
        expectedSha256: "c62a19cfb5e6d1d5437db79f0bd093c8902a66fc102746dab1f121f56296e4d6",
        statusUrl: "/pc-cleaner/downloads/windows/BUILD_STATUS.txt",
        supportedOs: "Windows 10 / Windows 11 (x64)",
        cleanupEnabled: false,
        sourceRelativePath: "pc-cleaner/downloads/windows/WEBZONEBW-PC-Cleaner-Windows-Source-1.0.7.zip",
        sourceFilename: "WEBZONEBW-PC-Cleaner-Windows-Source-1.0.7.zip",
        sourceDownloadUrl: "/api/pc-cleaner/download-source/windows",
    },
    android: {
        version: null,
        channel: "source-only",
        relativePath: "pc-cleaner/downloads/android/WEBZONEBW-PC-Cleaner-Android.apk",
        downloadUrl: null,
        filename: null,
        expectedSha256: null,
        statusUrl: "/pc-cleaner/downloads/android/BUILD_STATUS.txt",
        supportedOs: "Android 8.0 (API 26) or higher",
        cleanupEnabled: false,
        sourceRelativePath: "pc-cleaner/downloads/android/WEBZONEBW-PC-Cleaner-Android-Source-1.0.0.zip",
        sourceFilename: "WEBZONEBW-PC-Cleaner-Android-Source-1.0.0.zip",
        sourceDownloadUrl: "/api/pc-cleaner/download-source/android",
    },
    ios: {
        version: null,
        channel: "source-only",
        relativePath: "pc-cleaner/downloads/ios/WEBZONEBW-PC-Cleaner-iOS.ipa",
        downloadUrl: null,
        filename: null,
        expectedSha256: null,
        statusUrl: "/pc-cleaner/downloads/ios/BUILD_STATUS.txt",
        supportedOs: "iOS 16 / iPadOS 16 or later",
        cleanupEnabled: false,
        sourceRelativePath: "pc-cleaner/downloads/ios/WEBZONEBW-PC-Cleaner-iOS-Source-1.0.0.zip",
        sourceFilename: "WEBZONEBW-PC-Cleaner-iOS-Source-1.0.0.zip",
        sourceDownloadUrl: "/api/pc-cleaner/download-source/ios",
    },
};

function inspectFileStats(relativePath) {
    if (!relativePath) return { exists: false, sizeBytes: null, sha256: null };
    const absPath = path.join(__dirname, relativePath);
    try {
        const stat = fs.statSync(absPath);
        if (stat.isFile() && stat.size > 0) {
            const hash = crypto.createHash("sha256");
            hash.update(fs.readFileSync(absPath));
            return { exists: true, sizeBytes: stat.size, sha256: hash.digest("hex") };
        }
    } catch (e) {
        // File not present
    }
    return { exists: false, sizeBytes: null, sha256: null };
}

function inspectDownloadArtifact(spec) {
    const bin = inspectFileStats(spec.relativePath);
    const src = inspectFileStats(spec.sourceRelativePath);
    return {
        exists: bin.exists,
        version: spec.version,
        channel: spec.channel,
        filename: spec.filename,
        downloadUrl: bin.exists && spec.downloadUrl ? spec.downloadUrl : null,
        statusUrl: spec.statusUrl,
        supportedOs: spec.supportedOs,
        sizeBytes: bin.sizeBytes,
        sha256: bin.sha256,
        expectedSha256: spec.expectedSha256,
        hashMatchesExpected: Boolean(bin.exists && bin.sha256 && spec.expectedSha256 && bin.sha256 === spec.expectedSha256),
        cleanupEnabled: spec.cleanupEnabled,
        sourceBundle: {
            exists: src.exists,
            filename: spec.sourceFilename || null,
            downloadUrl: src.exists ? spec.sourceDownloadUrl : null,
            sizeBytes: src.sizeBytes,
            sha256: src.sha256,
        },
    };
}

app.get("/api/pc-cleaner/downloads-status", (req, res) => {
    try {
        res.setHeader("Cache-Control", "no-store");
        res.json({
            success: true,
            checkedAt: new Date().toISOString(),
            platforms: {
                windows: inspectDownloadArtifact(PC_CLEANER_DOWNLOAD_TARGETS.windows),
                android: inspectDownloadArtifact(PC_CLEANER_DOWNLOAD_TARGETS.android),
                ios: inspectDownloadArtifact(PC_CLEANER_DOWNLOAD_TARGETS.ios),
            },
        });
    } catch (error) {
        createErrorResponse(res, 500, "DOWNLOADS_STATUS_FAILED", error.message);
    }
});

// Strictly allowlisted download endpoint for real platform source & launcher ZIP bundles.
app.get("/api/pc-cleaner/download-source/:platform", (req, res) => {
    const key = String(req.params.platform || "").toLowerCase();
    const spec = Object.prototype.hasOwnProperty.call(PC_CLEANER_DOWNLOAD_TARGETS, key)
        ? PC_CLEANER_DOWNLOAD_TARGETS[key]
        : null;
    if (!spec || !spec.sourceRelativePath || !spec.sourceFilename) {
        return createErrorResponse(res, 404, "SOURCE_BUNDLE_NOT_FOUND", "Unknown platform source bundle.");
    }
    const downloadsRoot = path.resolve(__dirname, "pc-cleaner", "downloads");
    const resolved = path.resolve(__dirname, spec.sourceRelativePath);
    if (!resolved.startsWith(downloadsRoot + path.sep)) {
        return createErrorResponse(res, 403, "FORBIDDEN_PATH", "Invalid download target.");
    }
    let stat;
    try {
        stat = fs.statSync(resolved);
    } catch (e) {
        return createErrorResponse(res, 404, "SOURCE_BUNDLE_MISSING", "Source bundle has not been generated yet.");
    }
    if (!stat.isFile() || stat.size <= 0) {
        return createErrorResponse(res, 404, "SOURCE_BUNDLE_MISSING", "Source bundle is unavailable.");
    }
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", `attachment; filename="${spec.sourceFilename}"`);
    res.setHeader("Content-Length", String(stat.size));
    const stream = fs.createReadStream(resolved);
    stream.on("error", () => {
        if (!res.headersSent) createErrorResponse(res, 500, "DOWNLOAD_STREAM_ERROR", "Unable to read source bundle.");
    });
    stream.pipe(res);
});

// PC_CLEANER_AGENT_URL / PC_CLEANER_AGENT_TOKEN are no longer required.
// Windows agents register via /api/pc-cleaner/device/register and poll
// /api/pc-cleaner/device/poll over HTTPS. No localhost proxy is used.

// GET /api/pc-cleaner/status — agent connection status + platform info.
// Unauthenticated visitors receive a read-only browser-preview response
// (no CSRF token, no device records) so opening /pc-cleaner/ never logs
// a noisy 401 NO_SESSION error. All mutating and private routes remain
// strictly protected by requirePcCleanerSession.
app.get("/api/pc-cleaner/status", pcCleanerRateLimiter, async (req, res) => {
    try {
        const ua = req.headers["user-agent"] || "";
        const platform = ua.includes("Windows") ? "windows"
            : ua.includes("Android") ? "android"
            : ua.includes("iPhone") || ua.includes("iPad") ? "ios"
            : "unknown";

        const webOnlyCaps = ["web-storage-clear", "service-worker-clear", "site-cache-clear"];
        const session = getUserSession(req);
        if (!session) {
            return res.json({
                success: true,
                authenticated: false,
                mode: "browser-preview",
                platform,
                deviceId: null,
                agentConnected: false,
                agentType: "none",
                csrfToken: null,
                capabilities: webOnlyCaps,
                pairingRequired: false,
                sessionRequiredForPairing: true,
            });
        }

        const csrfToken = generatePcCleanerCsrfToken(session.sessionId);

        // Determine agent connectivity via device pairing state.
        // Windows agents register via /api/pc-cleaner/device/register and poll
        // over HTTPS — the server never connects to a visitor's 127.0.0.1.
        let agentConnected = false;
        let agentType = "none";
        let deviceId = null;

        try {
            // Check for an active paired device owned by this session.
            const deviceRow = db.prepare(
                `SELECT deviceId, platform, status, lastSeenAt
                 FROM pc_cleaner_devices
                 WHERE ownerSessionId = ? AND status = 'active'
                 ORDER BY lastSeenAt DESC LIMIT 1`
            ).get(session.sessionId);

            if (deviceRow) {
                deviceId = deviceRow.deviceId;
                const online = deviceRow.lastSeenAt &&
                    (Date.now() - new Date(deviceRow.lastSeenAt).getTime()) < 5 * 60 * 1000;
                if (online) {
                    agentConnected = true;
                    agentType = deviceRow.platform === "android" ? "android-native"
                        : deviceRow.platform === "ios" ? "ios-native"
                        : "windows-native";
                }
            }
        } catch (e) {
            // Table may not exist yet if device routes not initialised; fail open to web mode.
        }

        // Capability sets are declared conservatively — never claim unsupported
        // OS-level cleaning on platforms that cannot deliver it.
        const fullCaps = ["scan-temp", "duplicates", "startup-apps",
                         "disk-health", "browser-cache", "installed-apps", "ram-cpu",
                         "network-diagnostics", "security-status", "update-status"];

        res.json({
            success: true,
            authenticated: true,
            platform,
            deviceId,
            agentConnected,
            agentType,
            csrfToken,
            capabilities: agentConnected ? fullCaps : webOnlyCaps,
            pairingRequired: platform === "windows" && !agentConnected
        });
    } catch (error) {
        createErrorResponse(res, 500, 'PC_CLEANER_STATUS_FAILED', error.message);
    }
});

// POST /api/pc-cleaner/scan — start a read-only scan
app.post("/api/pc-cleaner/scan", pcCleanerRateLimiter, async (req, res) => {
    try {
        const session = requirePcCleanerSession(req, res);
        if (!session) return;

        if (!validatePcCleanerCsrfToken(req)) {
            return createErrorResponse(res, 403, 'CSRF_TOKEN_INVALID', 'CSRF token missing or invalid.');
        }

        const { scanType = "quick", platform = "web" } = req.body || {};
        if (!["quick", "full"].includes(scanType)) {
            return createErrorResponse(res, 400, 'INVALID_SCAN_TYPE', "scanType must be 'quick' or 'full'.");
        }
        if (!["web", "windows", "android", "ios", "unknown"].includes(platform)) {
            return createErrorResponse(res, 400, 'INVALID_PLATFORM', "Unsupported platform value.");
        }

        const scanId = `PCSCAN-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
        const now = new Date().toISOString();
        pcCleanerOperations.set(scanId, {
            sessionId: session.sessionId,
            operationType: "scan",
            startedAt: Date.now(),
        });

        // Record scan initiation
        db.prepare(
            `INSERT INTO pc_cleaner_scans (scanId, platform, deviceType, agentConnected, scanType, status, startedAt, ownerSessionId)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
            scanId, platform, req.headers["user-agent"] ? "desktop" : "mobile",
            platform === "windows" ? 1 : 0,
            scanType, "running", now, session.sessionId
        );

        let result;

        // Windows: queue a scan command via the device command queue
        // (agent-initiated polling). The server never connects to the visitor's
        // localhost. Web/mobile mode remains synchronous client-side scan.
        const deviceRow = platform === "windows" && session
            ? db.prepare(
                `SELECT deviceId FROM pc_cleaner_devices
                 WHERE ownerSessionId = ? AND status = 'active'
                 ORDER BY lastSeenAt DESC LIMIT 1`
            ).get(session.sessionId)
            : null;

        if (platform === "windows" && deviceRow) {
            // Async: queue device command, return commandId for frontend polling.
            const commandId = `PCCMD-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
            db.prepare(
                `INSERT INTO pc_cleaner_device_commands
                 (commandId, deviceId, ownerSessionId, type, payload, status, createdAt)
                 VALUES (?, ?, ?, 'scan', ?, 'pending', ?)`
            ).run(commandId, deviceRow.deviceId, session.sessionId, JSON.stringify({ scanType, scanId }), now);

            db.prepare(
                `UPDATE pc_cleaner_scans SET status = 'queued', deviceId = ?, commandId = ? WHERE scanId = ?`
            ).run(deviceRow.deviceId, commandId, scanId);

            result = { status: "queued", commandId };
        } else if (platform === "windows") {
            // Windows but no paired device — instruct user to pair first.
            db.prepare(`UPDATE pc_cleaner_scans SET status = 'error', errorMessage = ?, completedAt = ? WHERE scanId = ?`)
                .run("No paired Windows agent. Install and pair the WebZoneBW PC Cleaner Agent.", new Date().toISOString(), scanId);
            return createErrorResponse(res, 409, 'AGENT_NOT_PAIRED',
                'Windows agent not paired. Pair the device from the WebZoneBW dashboard first.', { scanId });
        } else {
            // Mobile/web cleaner mode — read-only site storage info
            result = {
                scanId,
                platform,
                scanType,
                status: "completed",
                filesFound: 0,
                spaceRecoverableBytes: 0,
                categories: {
                    siteCache: { count: 0, bytes: 0 },
                    localStorage: { count: 0, bytes: 0 },
                    indexedDB: { count: 0, bytes: 0 },
                    serviceWorker: { count: 0, bytes: 0 }
                },
                message: "Mobile web cleaner mode — scan performed client-side in browser.",
                completedAt: new Date().toISOString()
            };
        }

        // Update scan record (only stamp completedAt when not queued)
        const completedAtValue = result.status === "queued" ? null : (result.completedAt || new Date().toISOString());
        db.prepare(
            `UPDATE pc_cleaner_scans SET status = ?, filesFound = ?, spaceRecoverableBytes = ?, categories = ?, completedAt = ? WHERE scanId = ?`
        ).run(
            result.status || "completed",
            result.filesFound || 0,
            result.spaceRecoverableBytes || 0,
            JSON.stringify(result.categories || {}),
            completedAtValue,
            scanId
        );

        const newCsrfToken = session ? rotatePcCleanerCsrfToken(session.sessionId) : null;
        res.json({ success: true, scanId, csrfToken: newCsrfToken, ...result });
    } catch (error) {
        createErrorResponse(res, 500, 'PC_CLEANER_SCAN_FAILED', error.message);
    }
});

// POST /api/pc-cleaner/cleanup — execute cleanup (requires explicit confirmation)
app.post("/api/pc-cleaner/cleanup", pcCleanerRateLimiter, async (req, res) => {
    try {
        const session = requirePcCleanerSession(req, res);
        if (!session) return;

        if (!validatePcCleanerCsrfToken(req)) {
            return createErrorResponse(res, 403, 'CSRF_TOKEN_INVALID', 'CSRF token missing or invalid.');
        }

        const { scanId, operationType, confirm = false, targetPaths = [] } = req.body || {};

        if (!confirm) {
            return createErrorResponse(res, 400, 'CONFIRMATION_REQUIRED',
                'Explicit confirmation is required before cleanup.', { requiresConfirm: true });
        }

        if (!scanId || !operationType) {
            return createErrorResponse(res, 400, 'MISSING_FIELDS', 'scanId and operationType are required.');
        }

        if (!Array.isArray(targetPaths)) {
            return createErrorResponse(res, 400, 'INVALID_TARGET_PATHS', 'targetPaths must be an array.');
        }

        const scan = db.prepare("SELECT * FROM pc_cleaner_scans WHERE scanId = ?").get(scanId);
        if (!scan) {
            return createErrorResponse(res, 404, 'SCAN_NOT_FOUND', 'Scan record not found.');
        }
        if (scan.ownerSessionId && scan.ownerSessionId !== session.sessionId) {
            return createErrorResponse(res, 403, 'SCAN_NOT_OWNED', 'You do not own this scan record.');
        }

        const cleanupId = `PCCLEAN-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
        const now = new Date().toISOString();
        pcCleanerOperations.set(cleanupId, {
            sessionId: session.sessionId,
            operationType: "cleanup",
            startedAt: Date.now(),
        });

        // Validate target paths against allowlist
        for (const p of targetPaths) {
            if (!validatePcCleanerPath(p)) {
                return createErrorResponse(res, 400, 'PATH_NOT_ALLOWED',
                    `Path not in allowlist: ${p}`);
            }
        }

        // Record cleanup initiation
        db.prepare(
            `INSERT INTO pc_cleaner_cleanups (cleanupId, scanId, operationType, status, startedAt, userConfirmed, ownerSessionId)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(cleanupId, scanId, operationType, "running", now, 1, session.sessionId);

        let result;

        // Windows: queue a cleanup command via the device command queue
        // (agent-initiated polling). The server never connects to the visitor's
        // localhost. Web/mobile mode remains synchronous client-side cleanup.
        const cleanupDeviceRow = scan.platform === "windows" && session
            ? db.prepare(
                `SELECT deviceId FROM pc_cleaner_devices
                 WHERE ownerSessionId = ? AND status = 'active'
                 ORDER BY lastSeenAt DESC LIMIT 1`
            ).get(session.sessionId)
            : null;

        if (scan.platform === "windows" && cleanupDeviceRow) {
            // Async: queue device command, return commandId for frontend polling.
            const commandId = `PCCMD-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
            db.prepare(
                `INSERT INTO pc_cleaner_device_commands
                 (commandId, deviceId, ownerSessionId, type, payload, status, createdAt)
                 VALUES (?, ?, ?, 'cleanup', ?, 'pending', ?)`
            ).run(commandId, cleanupDeviceRow.deviceId, session.sessionId, JSON.stringify({
                cleanupId, operationType, targetPaths, scanId
            }), now);

            db.prepare(
                `UPDATE pc_cleaner_cleanups SET status = 'queued', commandId = ? WHERE cleanupId = ?`
            ).run(commandId, cleanupId);

            result = { status: "queued", commandId };
        } else if (scan.platform === "windows") {
            // Windows but no paired device
            db.prepare(`UPDATE pc_cleaner_cleanups SET status = 'error', errors = ?, completedAt = ? WHERE cleanupId = ?`)
                .run(JSON.stringify(["No paired Windows agent"]), new Date().toISOString(), cleanupId);
            return createErrorResponse(res, 409, 'AGENT_NOT_PAIRED',
                'Windows agent not paired. Pair the device from the WebZoneBW dashboard first.', { cleanupId });
        } else {
            // Mobile/web cleaner — client-side only, server acknowledges
            result = {
                cleanupId,
                operationType,
                status: "completed",
                filesDeleted: 0,
                spaceFreedBytes: 0,
                message: "Web cleaner cleanup performed client-side. See browser for results."
            };
        }

        // Update cleanup record (only stamp completedAt when not queued)
        const completedAtValue = result.status === "queued" ? null : (result.completedAt || new Date().toISOString());
        db.prepare(
            `UPDATE pc_cleaner_cleanups SET status = ?, filesDeleted = ?, spaceFreedBytes = ?, completedAt = ? WHERE cleanupId = ?`
        ).run(
            result.status || "completed",
            result.filesDeleted || 0,
            result.spaceFreedBytes || 0,
            completedAtValue,
            cleanupId
        );

        const newCsrfToken = session ? rotatePcCleanerCsrfToken(session.sessionId) : null;
        res.json({ success: true, cleanupId, csrfToken: newCsrfToken, ...result });
    } catch (error) {
        createErrorResponse(res, 500, 'PC_CLEANER_CLEANUP_FAILED', error.message);
    }
});

// GET /api/pc-cleaner/history — scan and cleanup history scoped to this session
app.get("/api/pc-cleaner/history", (req, res) => {
    try {
        const session = requirePcCleanerSession(req, res);
        if (!session) return;

        const scans = db.prepare(
            "SELECT * FROM pc_cleaner_scans WHERE ownerSessionId = ? ORDER BY startedAt DESC LIMIT 50"
        ).all(session.sessionId);
        const cleanups = db.prepare(
            "SELECT * FROM pc_cleaner_cleanups WHERE ownerSessionId = ? ORDER BY startedAt DESC LIMIT 50"
        ).all(session.sessionId);

        res.json({ success: true, scans, cleanups });
    } catch (error) {
        createErrorResponse(res, 500, 'PC_CLEANER_HISTORY_FAILED', error.message);
    }
});

// POST /api/pc-cleaner/cancel — cancel an ongoing operation
app.post("/api/pc-cleaner/cancel", (req, res) => {
    try {
        const session = requirePcCleanerSession(req, res);
        if (!session) return;

        if (!validatePcCleanerCsrfToken(req)) {
            return createErrorResponse(res, 403, 'CSRF_TOKEN_INVALID', 'CSRF token missing or invalid.');
        }

        const { operationId, operationType = "scan" } = req.body || {};
        if (typeof operationId !== "string" || !operationId.trim() || operationId.length > 100) {
            return createErrorResponse(res, 400, 'INVALID_OPERATION_ID', 'A valid operationId is required.');
        }

        // Enforce operation ownership: only the session that started the
        // operation may cancel it.
        const op = pcCleanerOperations.get(operationId);
        if (op && op.sessionId !== session.sessionId) {
            return createErrorResponse(res, 403, 'OPERATION_NOT_OWNED',
                'You do not own this operation and cannot cancel it.', { operationId });
        }

        // Signal cancellation to the device command queue (Windows/agent mode)
        // and add to local cancellation set so the agent honours it on next poll.
        if (operationType === "scan" || operationType === "cleanup") {
            CANCELLED_OPERATIONS.add(operationId);
            try {
                const cmdRow = db.prepare(
                    `SELECT commandId, status FROM pc_cleaner_device_commands
                     WHERE commandId = ? AND ownerSessionId = ? AND status IN ('pending', 'delivered')`
                ).get(operationId, session.sessionId);
                if (cmdRow) {
                    db.prepare(
                        `UPDATE pc_cleaner_device_commands SET status = 'cancelled', completedAt = ? WHERE commandId = ? AND ownerSessionId = ?`
                    ).run(new Date().toISOString(), cmdRow.commandId, session.sessionId);
                }
            } catch (e) {
                // Table may not exist; ignore.
            }
            try {
                const scanRow = db.prepare(
                    "SELECT commandId FROM pc_cleaner_scans WHERE scanId = ? AND ownerSessionId = ? AND commandId IS NOT NULL"
                ).get(operationId, session.sessionId);
                if (scanRow && scanRow.commandId) {
                    db.prepare(
                        `UPDATE pc_cleaner_device_commands SET status = 'cancelled', completedAt = ? WHERE commandId = ? AND ownerSessionId = ?`
                    ).run(new Date().toISOString(), scanRow.commandId, session.sessionId);
                }
                const cleanRow = db.prepare(
                    "SELECT commandId FROM pc_cleaner_cleanups WHERE cleanupId = ? AND ownerSessionId = ? AND commandId IS NOT NULL"
                ).get(operationId, session.sessionId);
                if (cleanRow && cleanRow.commandId) {
                    db.prepare(
                        `UPDATE pc_cleaner_device_commands SET status = 'cancelled', completedAt = ? WHERE commandId = ? AND ownerSessionId = ?`
                    ).run(new Date().toISOString(), cleanRow.commandId, session.sessionId);
                }
            } catch (e) {
                // Ignore; best effort.
            }
        }

        pcCleanerOperations.delete(operationId);

        if (operationType === "cleanup") {
            db.prepare(`UPDATE pc_cleaner_cleanups SET status = 'cancelled', completedAt = ? WHERE cleanupId = ? AND ownerSessionId = ?`)
                .run(new Date().toISOString(), operationId, session.sessionId);
        } else {
            db.prepare(`UPDATE pc_cleaner_scans SET status = 'cancelled', completedAt = ? WHERE scanId = ? AND ownerSessionId = ?`)
                .run(new Date().toISOString(), operationId, session.sessionId);
        }

        res.json({ success: true, cancelled: true, operationId });
    } catch (error) {
        createErrorResponse(res, 500, 'PC_CLEANER_CANCEL_FAILED', error.message);
    }
});

// GET /api/pc-cleaner/web-storage — site storage info for mobile/web cleaner
app.get("/api/pc-cleaner/web-storage", (req, res) => {
    try {
        const session = requirePcCleanerSession(req, res);
        if (!session) return;

        res.json({
            success: true,
            storageType: "client-side",
            message: "Storage information is gathered client-side via browser APIs. Call /api/pc-cleaner/web-storage-info from the browser.",
            supported: true
        });
    } catch (error) {
        createErrorResponse(res, 500, 'WEB_STORAGE_FAILED', error.message);
    }
});

// GET /api/pc-cleaner/health-diagnostic — connectivity diagnostics for the
// PC Cleaner workspace dashboard (server-side reachability only; reports the
// live agent pairing state, never fabricates local hardware data).
app.get("/api/pc-cleaner/health-diagnostic", pcCleanerRateLimiter, (req, res) => {
    try {
        const session = requirePcCleanerSession(req, res);
        if (!session) return;

        let agent = "disconnected";
        let device = null;
        try {
            const row = db.prepare(
                `SELECT deviceId, platform, lastSeenAt FROM pc_cleaner_devices
                 WHERE ownerSessionId = ? AND status = 'active'
                 ORDER BY lastSeenAt DESC LIMIT 1`
            ).get(session.sessionId);
            if (row) {
                device = row;
                const online = row.lastSeenAt &&
                    (Date.now() - new Date(row.lastSeenAt).getTime()) < 5 * 60 * 1000;
                if (online) agent = "ok";
            }
        } catch (e) { /* table may not exist yet */ }

        res.json({
            success: true,
            agent,
            api: [],
            auth: { tokenPresent: Boolean(device) },
            lastSeenAt: device ? device.lastSeenAt : null,
            checkedAt: new Date().toISOString()
        });
    } catch (error) {
        createErrorResponse(res, 500, 'HEALTH_DIAGNOSTIC_FAILED', error.message);
    }
});

app.use("/api", (req, res, next) => {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    next();
});

/* ============================================================
 * PC CLEANER — SECURE DEVICE PAIRING ROUTES (Phase 4)
 * Agent-initiated architecture: mobile agents register via QR
 * pairing code, then poll this HTTPS server for commands.
 * The server never opens connections to devices, so no
 * unauthenticated local agent ports are exposed.
 * ============================================================ */

// Expose session + CSRF helpers for the device module (avoids circular require).
app.locals.getUserSession = getUserSession;
app.locals.generatePcCleanerCsrfToken = generatePcCleanerCsrfToken;
app.locals.validatePcCleanerCsrfToken = validatePcCleanerCsrfToken;
app.locals.rotatePcCleanerCsrfToken = rotatePcCleanerCsrfToken;

const { createDeviceRouter } = require("./pc-cleaner-device-routes");
app.use("/api/pc-cleaner", createDeviceRouter(db, app));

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
    for (const [subscriptionId, sub] of licenseStore.subscriptions) {
        saveSubscriptionToDb(sub);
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
    "/pc-cleaner-device-routes.js",
    "/validate.js",
    "/build.js",
    "/audit-articles.js",
    "/pc-cleaner-agent.py",
    "/pc-cleaner-agent.py.archive",
    "/start-pc-cleaner.bat",
    "/check-pc-cleaner.bat",
    "/verify-pc-cleaner-e2e.bat",
    "/webzonebw-legal-review-2026-12-29.zip",
    "/package.json",
    "/package-lock.json",
    "/dockerfile",
    "/docker-compose.yml",
    "/readme.md",
    "/license",
    "/.env",
    "/.env.example",
    "/.gitignore"
]);

const PRIVATE_STATIC_PREFIXES = [
    "/scripts/",
    "/data/",
    "/certs/",
    "/config/",
    "/installer/",
    "/pc-cleaner-desktop/",
    "/pc-cleaner/agent/",
    "/android-agent/",
    "/ios-agent/",
    "/logs/",
    "/mcp-server/",
    "/.git/",
    "/.github/",
    "/.security/",
    "/.vscode/",
    "/__pycache__/",
    "/node_modules/"
];

const PRIVATE_STATIC_EXTENSIONS = /\.(py|pyc|bat|cmd|iss|ps1|zip|archive|db|sqlite|sqlite3|wal|shm)$/i;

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
    const isBlockedPrefix = PRIVATE_STATIC_PREFIXES.some(
        prefix => requestPath === prefix.slice(0, -1) || requestPath.startsWith(prefix)
    );
    if (
        PRIVATE_STATIC_PATHS.has(requestPath) ||
        isBlockedPrefix ||
        PRIVATE_STATIC_EXTENSIONS.test(requestPath)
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

// Serve PC Cleaner workspace shell for allowlisted clean URLs (e.g. /pc-cleaner/platform-center)
// Private prefixes (/pc-cleaner/agent/...) and disallowed extensions (.py, .zip, etc.)
// are already rejected with 404 by the security guard middleware above.
const PC_CLEANER_SPA_PAGES = new Set([
    "dashboard",
    "platform-center",
    "system-overview",
    "storage-analyzer",
    "temporary-files",
    "browser-cleanup",
    "scan-system",
    "cleanup",
    "duplicates",
    "startup-apps",
    "large-files",
    "downloads-cleaner",
    "deep-clean",
    "registry-fixer",
    "history",
    "settings"
]);

app.get(["/pc-cleaner/:page", "/pc-cleaner/:page/"], (req, res, next) => {
    const slug = String(req.params.page || "").toLowerCase();
    if (!PC_CLEANER_SPA_PAGES.has(slug)) {
        return next();
    }
    const workspacePage = path.join(__dirname, "pc-cleaner", "index.html");
    if (!fs.existsSync(workspacePage)) {
        return next();
    }
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.sendFile(workspacePage, {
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
        "/halloween/": "/er/"
    };

    const requestPath = ((req.path || "/").replace(/\/+$/, "") || "/").toLowerCase();
    const destination = canonicalRedirects[requestPath];
    if (destination && destination !== req.path) {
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
        "/pc-cleaner": path.join(__dirname, "pc-cleaner", "index.html"),
        "/pc-cleaner/": path.join(__dirname, "pc-cleaner", "index.html"),
        "/pc-cleaner/index.html": path.join(__dirname, "pc-cleaner", "index.html"),
        "/pc-cleaner.html": path.join(__dirname, "pc-cleaner", "index.html"),
        "/er": path.join(__dirname, "er", "index.html"),
        "/er/": path.join(__dirname, "er", "index.html"),
        "/er/index": path.join(__dirname, "er", "index.html"),
        "/er/index.html": path.join(__dirname, "er", "index.html"),
        "/halloween": path.join(__dirname, "er", "index.html"),
        "/halloween/": path.join(__dirname, "er", "index.html"),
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
    <link rel="stylesheet" href="../../css/style.css?v=2.4.1">
    <link rel="stylesheet" href="../../css/responsive.css?v=2.4.1">
    <script async src="https://www.googletagmanager.com/gtag/js?id=G-ZFZ54Z2997"></script>
    <script>
        window.dataLayer = window.dataLayer || [];
        function gtag(){dataLayer.push(arguments);}
        // Defer GA4 config until browser is idle (after First Contentful Paint)
        (function () {
            function configureGtag() {
                gtag('js', new Date());
                gtag('config', 'G-ZFZ54Z2997');
            }
            if (window.requestIdleCallback) {
                window.requestIdleCallback(configureGtag, { timeout: 2000 });
            } else {
                setTimeout(configureGtag, 100);
            }
        })();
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
                passphrase: process.env.HTTPS_PASSPHRASE,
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
