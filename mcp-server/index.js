/* ============================================================
 * WEBZONEBW MCP SERVER
 * Version: 1.0.0
 * Port: 6011
 * Transport: SSE + STDIO
 * Runtime: Node.js + Express
 * ============================================================
 * Modular MCP server acting as a controlled bridge between
 * AI assistant, WebZoneBW website, IT diagnostics, knowledge
 * base, and future LAN Sentinel hardware.
 *
 * SECURITY: Read-only diagnostics first. Repairs require
 * approval workflow. No arbitrary shell execution.
 * ============================================================ */

"use strict";

const fs = require("fs");
const path = require("path");

function pathJoin(...args) {
  return path.join(...args);
}

require("dotenv").config({ path: pathJoin(__dirname, ".env") });

const express = require("express");
const helmet = require("helmet");
const compression = require("compression");
const crypto = require("crypto");
const uuidv4 = () => crypto.randomUUID();
const Database = require("better-sqlite3");

/* ============================================================
 * CONFIGURATION
 * ============================================================ */

const app = express();
const MCP_PORT = Number(process.env.MCP_PORT) || 6011;
const MCP_HOST = process.env.MCP_HOST || "127.0.0.1";
const MCP_VERSION = process.env.MCP_VERSION || "1.0.0";
const NODE_ENV = process.env.NODE_ENV || "development";
const IS_PRODUCTION = NODE_ENV === "production";
const MCP_SESSION_TIMEOUT = Number(process.env.MCP_SESSION_TIMEOUT) || 86400000;
const MCP_DB_PATH = process.env.MCP_DB_PATH || pathJoin(__dirname, "data", "webzonebw-mcp.db");
const MCP_ALLOWED_ORIGINS = (process.env.MCP_ALLOWED_ORIGINS || "")
  .split(",")
  .map(s => s.trim())
  .filter(Boolean)
  .concat(["http://localhost:6011", "http://127.0.0.1:6011"]);

const MCP_ADMIN_KEY = process.env.MCP_ADMIN_KEY;
const MCP_ADMIN_EMAIL = process.env.MCP_ADMIN_EMAIL || "admin@webzonebw.in";

if (!MCP_ADMIN_KEY && IS_PRODUCTION) {
  console.warn("[WEBZONEBW MCP] WARNING: MCP_ADMIN_KEY not set in production");
}

/* ============================================================
 * SECURITY CONFIG
 * ============================================================ */

const SECURITY_CONFIG = {
  rateLimit: {
    windowMs: Number(process.env.MCP_RATE_LIMIT_WINDOW) || 900000,
    maxRequests: Number(process.env.MCP_RATE_LIMIT_MAX) || 100,
    maxRequestsPerIP: Number(process.env.MCP_RATE_LIMIT_MAX_PER_IP) || 50,
  },
  validation: {
    maxInputLength: 1000,
    blockedPatterns: [
      /<script/i,
      /javascript:/i,
      /data:/i,
      /eval\(/i,
      /Function\(/i,
      /`/g,
      /;$/i,
      /&&/i,
      /\|\|/i,
    ],
  },
  monitoring: {
    enableDetailedLogging: true,
    enableSecurityAlerts: true,
    logLevel: IS_PRODUCTION ? "warn" : "info",
  },
};

/* ============================================================
 * DATABASE INITIALIZATION (SQLite)
 * ============================================================ */

fs.mkdirSync(path.dirname(MCP_DB_PATH), { recursive: true });

const mcpDb = new Database(MCP_DB_PATH);
mcpDb.pragma("journal_mode = WAL");
mcpDb.pragma("foreign_keys = ON");

mcpDb.exec(`
  CREATE TABLE IF NOT EXISTS mcp_sessions (
    sessionId TEXT PRIMARY KEY,
    userEmail TEXT,
    role TEXT DEFAULT 'viewer',
    createdAt TEXT NOT NULL,
    lastAccessed TEXT NOT NULL,
    expiresAt TEXT NOT NULL,
    ip TEXT,
    userAgent TEXT
  );
`);

mcpDb.exec(`
  CREATE TABLE IF NOT EXISTS mcp_audit_log (
    id TEXT PRIMARY KEY,
    sessionId TEXT,
    toolName TEXT,
    action TEXT,
    severity TEXT DEFAULT 'info',
    inputHash TEXT,
    outputSummary TEXT,
    approvedBy TEXT,
    approvedAt TEXT,
    executedAt TEXT NOT NULL,
    status TEXT DEFAULT 'success',
    errorMessage TEXT,
    ip TEXT,
    timestamp TEXT NOT NULL
  );
`);

mcpDb.exec(`
  CREATE TABLE IF NOT EXISTS mcp_diagnostic_records (
    id TEXT PRIMARY KEY,
    sessionId TEXT,
    toolName TEXT,
    category TEXT,
    result TEXT,
    severity TEXT DEFAULT 'info',
    createdAt TEXT NOT NULL,
    ip TEXT
  );
`);

mcpDb.exec(`
  CREATE TABLE IF NOT EXISTS mcp_approval_requests (
    id TEXT PRIMARY KEY,
    sessionId TEXT,
    toolName TEXT,
    proposedAction TEXT,
    justification TEXT,
    status TEXT DEFAULT 'pending',
    requestedAt TEXT NOT NULL,
    approvedAt TEXT,
    approvedBy TEXT,
    executedAt TEXT,
    result TEXT,
    ip TEXT
  );
`);

mcpDb.exec(`
  CREATE TABLE IF NOT EXISTS mcp_device_identity (
    id TEXT PRIMARY KEY,
    deviceId TEXT UNIQUE NOT NULL,
    deviceName TEXT,
    registeredAt TEXT NOT NULL,
    lastSeen TEXT,
    status TEXT DEFAULT 'active',
    ip TEXT
  );
`);

/* ============================================================
 * UTILITIES
 * ============================================================ */

function generateId() {
  return uuidv4();
}

function hashInput(input) {
  return crypto.createHash("sha256").update(JSON.stringify(input)).digest("hex").substring(0, 16);
}

function sanitizeInput(input) {
  if (typeof input !== "string") return input;
  return input
    .replace(/<\/?[^>]+(>|$)/g, "")
    .replace(/javascript:/gi, "")
    .replace(/data:/gi, "")
    .replace(/\b(alert|confirm|prompt|eval)\b/gi, "");
}

function validateInputString(input, fieldName, options = {}) {
  if (input === undefined || input === null) {
    if (options.required) throw new Error(`${fieldName} is required`);
    return input;
  }
  if (typeof input !== "string") throw new Error(`${fieldName} must be a string`);
  if (options.maxLength && input.length > options.maxLength) {
    throw new Error(`${fieldName} too long: max ${options.maxLength} characters`);
  }
  if (options.minLength && input.length < options.minLength) {
    throw new Error(`${fieldName} too short: min ${options.minLength} characters`);
  }
  for (const pattern of SECURITY_CONFIG.validation.blockedPatterns) {
    if (pattern.test(input)) {
      throw new Error(`${fieldName} contains potentially dangerous content`);
    }
  }
  return sanitizeInput(input);
}

function createErrorResponse(res, statusCode, error, message, details = {}) {
  const requestId = crypto.randomBytes(4).toString("hex");
  const response = {
    success: false,
    error,
    message,
    timestamp: new Date().toISOString(),
    requestId,
    ...details,
  };
  if (SECURITY_CONFIG.monitoring.enableDetailedLogging) {
    console.error(`[WEBZONEBW MCP ERROR] ${statusCode}: ${error} - ${message}`, { requestId, details });
  }
  res.status(statusCode).json(response);
}

/* ============================================================
 * AUDIT LOGGING
 * ============================================================ */

function auditLog({ sessionId, toolName, action, severity = "info", input, outputSummary, approvedBy, status = "success", errorMessage, ip }) {
  const id = generateId();
  const inputHash = input ? hashInput(input) : null;
  try {
    mcpDb.prepare(
      `INSERT INTO mcp_audit_log (id, sessionId, toolName, action, severity, inputHash, outputSummary, approvedBy, executedAt, status, errorMessage, ip, timestamp)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id, sessionId || null, toolName, action, severity, inputHash,
      outputSummary || null, approvedBy || null, new Date().toISOString(),
      status, errorMessage || null, ip || null, new Date().toISOString()
    );
  } catch (e) {
    console.error("[WEBZONEBW MCP] Audit log write failed:", e.message);
  }
  if (SECURITY_CONFIG.monitoring.enableSecurityAlerts && (severity === "high" || status === "error")) {
    console.warn(`[WEBZONEBW MCP SECURITY] ${action} | tool=${toolName} | session=${sessionId} | status=${status} | ip=${ip}`);
  }
}

/* ============================================================
 * AUTHENTICATION & AUTHORIZATION
 * ============================================================ */

const MCP_ROLES = {
  viewer: ["system_get_information", "system_get_health", "system_check_disk",
    "network_get_ip_configuration", "network_test_connectivity", "network_test_dns",
    "network_get_adapter_status", "knowledge_search", "services_get_catalog"],
  technician: ["system_get_information", "system_get_health", "system_check_disk",
    "windows_repair_system_files", "windows_repair_component_store",
    "network_get_ip_configuration", "network_test_connectivity", "network_test_dns",
    "network_trace_route", "network_get_adapter_status",
    "knowledge_search", "services_get_catalog", "support_create_enquiry"],
  admin: [
    "system_get_information", "system_get_health", "system_check_disk",
    "windows_repair_system_files", "windows_repair_component_store",
    "network_get_ip_configuration", "network_test_connectivity", "network_test_dns",
    "network_trace_route", "network_get_adapter_status",
    "knowledge_search", "services_get_catalog", "support_create_enquiry",
    "network_clear_dns_cache", "network_reset_winsock",
    "system_restart_service", "system_check_disk_repair",
  ],
};

function hasPermission(role, toolName) {
  const allowed = MCP_ROLES[role] || MCP_ROLES.viewer;
  return allowed.includes(toolName);
}

function authenticateRequest(req) {
  const apiKey = req.headers["x-mcp-api-key"] || req.query.api_key;
  const sessionId = req.headers["x-mcp-session-id"] || req.query.session_id;

  if (!apiKey && !sessionId) {
    return { authenticated: false, reason: "No API key or session ID provided" };
  }

  if (apiKey && apiKey === MCP_ADMIN_KEY) {
    return { authenticated: true, role: "admin", sessionId: "admin-api-key", userEmail: MCP_ADMIN_EMAIL };
  }

  if (sessionId) {
    const row = mcpDb.prepare("SELECT * FROM mcp_sessions WHERE sessionId = ?").get(sessionId);
    if (!row) {
      return { authenticated: false, reason: "Invalid session" };
    }
    const now = new Date();
    if (new Date(row.expiresAt) < now) {
      return { authenticated: false, reason: "Session expired" };
    }
    return { authenticated: true, role: row.role, sessionId: row.sessionId, userEmail: row.userEmail };
  }

  return { authenticated: false, reason: "Authentication failed" };
}

/* ============================================================
 * MIDDLEWARE
 * ============================================================ */

app.use(helmet.hidePoweredBy());
app.use(helmet.noSniff());
app.use(helmet.xssFilter());
app.use(compression());
app.use(express.json({ limit: "1mb" }));

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("X-Request-ID", crypto.randomBytes(4).toString("hex"));
  next();
});

const mcpRequestCounts = new Map();
const mcpIpCounts = new Map();

function mcpRateLimiter(req, res, next) {
  const ip = req.ip || req.connection.remoteAddress;
  const now = Date.now();
  const windowMs = SECURITY_CONFIG.rateLimit.windowMs;

  function getRecent(map, key) {
    if (!map.has(key)) map.set(key, []);
    const ts = map.get(key);
    while (ts.length > 0 && ts[0] <= now - windowMs) ts.shift();
    return ts.length;
  }
  function push(map, key) {
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(now);
  }

  const ipCount = getRecent(mcpIpCounts, ip);
  if (ipCount >= SECURITY_CONFIG.rateLimit.maxRequestsPerIP) {
    return createErrorResponse(res, 429, "RATE_LIMIT_EXCEEDED_IP", "Too many requests from your IP");
  }
  const reqCount = getRecent(mcpRequestCounts, ip);
  if (reqCount >= SECURITY_CONFIG.rateLimit.maxRequests) {
    return createErrorResponse(res, 429, "RATE_LIMIT_EXCEEDED", "Too many requests");
  }
  push(mcpIpCounts, ip);
  push(mcpRequestCounts, ip);
  next();
}

app.use("/mcp", mcpRateLimiter);

/* ============================================================
 * TOOL REGISTRY
 * ============================================================ */

const toolRegistry = new Map();

function registerTool(name, category, inputSchema, handler, permissionLevel = "viewer") {
  toolRegistry.set(name, {
    name,
    category,
    inputSchema,
    handler,
    permissionLevel,
  });
}

/* ============================================================
 * TOOL MODULE IMPORTS & REGISTRATION
 * ============================================================ */

const systemDiagnostics = require("./tools/system/system-diagnostics");
const networkDiagnostics = require("./tools/network/network-diagnostics");
const systemRepair = require("./tools/repair/system-repair");
const knowledgeBase = require("./tools/knowledge/knowledge-base");
const businessIntegration = require("./tools/business/business-integration");

const mcpContext = {
  mcpDb,
  auditLog,
  authenticateRequest,
  hasPermission,
};

systemDiagnostics.register(registerTool);
networkDiagnostics.register(registerTool);
systemRepair.register(registerTool, mcpContext);
knowledgeBase.register(registerTool);
businessIntegration.register(registerTool);

/* ============================================================
 * MCP PROTOCOL ENDPOINTS (SSE)
 * ============================================================ */

let sseClients = new Map();

app.get("/mcp/sse", (req, res) => {
  const sessionId = uuidv4();
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");

  sseClients.set(sessionId, res);

  res.write(`event: endpoint\ndata: /mcp/messages?sessionId=${sessionId}\n\n`);

  req.on("close", () => {
    sseClients.delete(sessionId);
    res.end();
  });
});

app.post("/mcp/messages", (req, res) => {
  const { sessionId } = req.query;
  const { jsonrpc, id, method, params } = req.body || {};

  if (!sessionId) {
    return createErrorResponse(res, 400, "MISSING_SESSION", "Session ID required");
  }

  const clientRes = sseClients.get(sessionId);
  if (!clientRes) {
    return createErrorResponse(res, 404, "SESSION_NOT_FOUND", "MCP session not found");
  }

  async function handle() {
    try {
      if (method === "initialize") {
        clientRes.write(`event: message\ndata: ${JSON.stringify({
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion: "2024-11-05",
            capabilities: { tools: {} },
            serverInfo: { name: "webzonebw-mcp-server", version: MCP_VERSION },
          },
        })}\n\n`);
        return res.json({ accepted: true });
      }

      if (method === "tools/list") {
        const tools = Array.from(toolRegistry.values()).map(t => ({
          name: t.name,
          description: `${t.category} tool`,
          inputSchema: t.inputSchema,
        }));
        clientRes.write(`event: message\ndata: ${JSON.stringify({
          jsonrpc: "2.0",
          id,
          result: { tools },
        })}\n\n`);
        return res.json({ accepted: true });
      }

      if (method === "tools/call") {
        const { name: toolName, arguments: args } = params || {};
        const auth = authenticateRequest(req);
        if (!auth.authenticated) {
          clientRes.write(`event: message\ndata: ${JSON.stringify({
            jsonrpc: "2.0",
            id,
            error: { code: -32001, message: `Authentication failed: ${auth.reason}` },
          })}\n\n`);
          return res.json({ accepted: true });
        }

        if (!hasPermission(auth.role, toolName)) {
          clientRes.write(`event: message\ndata: ${JSON.stringify({
            jsonrpc: "2.0",
            id,
            error: { code: -32002, message: `Permission denied: role '${auth.role}' cannot use tool '${toolName}'` },
          })}\n\n`);
          return res.json({ accepted: true });
        }

        const tool = toolRegistry.get(toolName);
        if (!tool) {
          clientRes.write(`event: message\ndata: ${JSON.stringify({
            jsonrpc: "2.0",
            id,
            error: { code: -32601, message: `Tool not found: ${toolName}` },
          })}\n\n`);
          return res.json({ accepted: true });
        }

        try {
          const result = await tool.handler(args, auth, {
          mcpDb,
          auditLog,
          authenticateRequest,
          hasPermission,
          ip: req.ip,
        });
          clientRes.write(`event: message\ndata: ${JSON.stringify({
            jsonrpc: "2.0",
            id,
            result: { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] },
          })}\n\n`);
          auditLog({
            sessionId: auth.sessionId,
            toolName,
            action: "tool_executed",
            severity: "info",
            input: args,
            outputSummary: JSON.stringify(result).substring(0, 200),
            ip: req.ip,
          });
          return res.json({ accepted: true });
        } catch (err) {
          clientRes.write(`event: message\ndata: ${JSON.stringify({
            jsonrpc: "2.0",
            id,
            error: { code: -32603, message: err.message },
          })}\n\n`);
          auditLog({
            sessionId: auth.sessionId,
            toolName,
            action: "tool_error",
            severity: "high",
            input: args,
            errorMessage: err.message,
            status: "error",
            ip: req.ip,
          });
          return res.json({ accepted: true });
        }
      }

      clientRes.write(`event: message\ndata: ${JSON.stringify({
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Method not found: ${method}` },
      })}\n\n`);
      res.json({ accepted: true });
    } catch (err) {
      createErrorResponse(res, 500, "MCP_ERROR", err.message);
    }
  }

  handle();
});

/* ============================================================
 * REST ENDPOINTS FOR AUTH & SESSION MANAGEMENT
 * ============================================================ */

app.post("/mcp/auth/login", (req, res) => {
  const { email, apiKey } = req.body || {};
  if (apiKey && apiKey === MCP_ADMIN_KEY) {
    const sessionId = generateId();
    mcpDb.prepare(
      `INSERT INTO mcp_sessions (sessionId, userEmail, role, createdAt, lastAccessed, expiresAt, ip, userAgent)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      sessionId, MCP_ADMIN_EMAIL, "admin", new Date().toISOString(),
      new Date().toISOString(), new Date(Date.now() + MCP_SESSION_TIMEOUT).toISOString(),
      req.ip, req.get("User-Agent")
    );
    return res.json({ success: true, sessionId, role: "admin", expiresAt: new Date(Date.now() + MCP_SESSION_TIMEOUT).toISOString() });
  }
  createErrorResponse(res, 401, "AUTH_FAILED", "Invalid API key or credentials");
});

app.get("/mcp/auth/verify", (req, res) => {
  const auth = authenticateRequest(req);
  if (auth.authenticated) {
    return res.json({ success: true, role: auth.role, sessionId: auth.sessionId, userEmail: auth.userEmail });
  }
  createErrorResponse(res, 401, "AUTH_FAILED", auth.reason);
});

app.get("/mcp/audit", (req, res) => {
  const auth = authenticateRequest(req);
  if (!auth.authenticated || auth.role !== "admin") {
    return createErrorResponse(res, 403, "FORBIDDEN", "Admin role required for audit log");
  }
  const limit = Number(req.query.limit) || 50;
  const rows = mcpDb.prepare("SELECT * FROM mcp_audit_log ORDER BY timestamp DESC LIMIT ?").all(limit);
  res.json({ success: true, count: rows.length, entries: rows });
});

app.get("/mcp/health", (req, res) => {
  res.json({
    success: true,
    service: "webzonebw-mcp-server",
    version: MCP_VERSION,
    status: "healthy",
    transport: ["sse", "stdio"],
    tools: toolRegistry.size,
    timestamp: new Date().toISOString(),
  });
});

/* ============================================================
 * SERVER START
 * ============================================================ */

const server = app.listen(MCP_PORT, MCP_HOST, () => {
  console.log("================================================");
  console.log(" WEBZONEBW MCP SERVER RUNNING");
  console.log("================================================");
  console.log(` Service:   webzonebw-mcp-server`);
  console.log(` Version:   ${MCP_VERSION}`);
  console.log(` Environment: ${NODE_ENV}`);
  console.log(` Host:      ${MCP_HOST}`);
  console.log(` Port:      ${MCP_PORT}`);
  console.log(` SSE:       http://${MCP_HOST}:${MCP_PORT}/mcp/sse`);
  console.log(` Messages:  POST http://${MCP_HOST}:${MCP_PORT}/mcp/messages`);
  console.log(` Health:    http://${MCP_HOST}:${MCP_PORT}/mcp/health`);
  console.log(` Tools:     ${toolRegistry.size} registered`);
  console.log("================================================");
});

server.on("error", (err) => {
  console.error("[WEBZONEBW MCP] Server error:", err);
  if (err.code === "EADDRINUSE") {
    console.error(`[WEBZONEBW MCP] Port ${MCP_PORT} is already in use.`);
  }
  process.exit(1);
});

const shutdown = (signal) => {
  console.log(`\n[WEBZONEBW MCP] ${signal} received. Shutting down...`);
  for (const [sessionId, res] of sseClients) {
    try { res.end(); } catch (_) {}
  }
  sseClients.clear();
  server.close(() => {
    mcpDb.close();
    process.exit(0);
  });
  setTimeout(() => { console.error("[WEBZONEBW MCP] Forced shutdown."); process.exit(1); }, 10000).unref();
};

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

module.exports = { app, mcpDb, registerTool, toolRegistry, auditLog, authenticateRequest, hasPermission };
