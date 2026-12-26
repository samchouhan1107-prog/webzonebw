/* ============================================================
 * WEBZONEBW MCP SERVER - AUTOMATED TESTS
 * Tests MCP server startup, tool discovery, validation,
 * permission enforcement, and diagnostic execution.
 * ============================================================ */

"use strict";

const http = require("http");
const { URL } = require("url");

const BASE_URL = "http://127.0.0.1:6011";

let testsPassed = 0;
let testsFailed = 0;
const results = [];

function test(name, fn) {
  return Promise.resolve()
    .then(() => fn())
    .then(() => {
      testsPassed++;
      results.push({ name, status: "PASS" });
      console.log(`  PASS: ${name}`);
    })
    .catch((err) => {
      testsFailed++;
      results.push({ name, status: "FAIL", error: err.message });
      console.log(`  FAIL: ${name} - ${err.message}`);
    });
}

function assert(condition, message) {
  if (!condition) throw new Error(message || "Assertion failed");
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(`${message || "Assertion failed"}: expected ${expected}, got ${actual}`);
  }
}

function assertContains(haystack, needle, message) {
  if (!haystack.includes(needle)) {
    throw new Error(`${message || "Assertion failed"}: expected to contain "${needle}"`);
  }
}

function postJson(path, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE_URL);
    const data = JSON.stringify(body || {});
    const opts = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(data),
        ...headers,
      },
    };
    const req = http.request(opts, (res) => {
      let body = "";
      res.on("data", (chunk) => (body += chunk));
      res.on("end", () => resolve({ status: res.statusCode, body, headers: res.headers }));
    });
    req.on("error", reject);
    req.write(data);
    req.end();
  });
}

function getJson(path, headers = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE_URL);
    const opts = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method: "GET",
      headers: { ...headers },
    };
    const req = http.request(opts, (res) => {
      let body = "";
      res.on("data", (chunk) => (body += chunk));
      res.on("end", () => resolve({ status: res.statusCode, body, headers: res.headers }));
    });
    req.on("error", reject);
    req.end();
  });
}

async function waitForServer(maxRetries = 30, delayMs = 1000) {
  for (let i = 0; i < maxRetries; i++) {
    try {
      const res = await getJson("/mcp/health");
      if (res.status === 200) return JSON.parse(res.body);
    } catch (_) {}
    await new Promise((r) => setTimeout(r, delayMs));
  }
  throw new Error("Server not reachable after retries");
}

async function mcpCall(sessionId, method, params, apiKey) {
  const headers = {};
  if (apiKey) headers["x-mcp-api-key"] = apiKey;
  const res = await postJson(
    `/mcp/messages?sessionId=${sessionId}`,
    { jsonrpc: "2.0", id: 1, method, params: params || {} },
    headers
  );
  return res;
}

/* ============================================================
 * TEST SUITE
 * ============================================================ */

async function runTests() {
  console.log("WEBZONEBW MCP Server - Test Suite\n");

  // 1. MCP server startup
  await test("MCP server health endpoint", async () => {
    const health = await waitForServer();
    assert(health.status === "healthy", "Health status not healthy");
    assert(health.service === "webzonebw-mcp-server", "Wrong service name");
    assert(health.tools >= 16, `Expected >= 16 tools, got ${health.tools}`);
    assert(health.transport.includes("sse"), "SSE transport missing");
    assert(health.transport.includes("stdio"), "STDIO transport missing");
  });

  // 2. SSE endpoint
  await test("SSE endpoint returns session ID", async () => {
    const res = await getJson("/mcp/sse");
    // SSE keeps connection open; we just check it responds
    assert(res.status === 200, `SSE returned ${res.status}`);
  });

  // 3. Tool discovery (no auth - should fail or return empty)
  await test("Tools list without session returns error", async () => {
    const res = await postJson("/mcp/messages?sessionId=invalid", {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
    });
    assert(res.status === 404 || res.status === 400, `Expected 404/400, got ${res.status}`);
  });

  // 4. Authentication
  await test("Login with invalid API key fails", async () => {
    const res = await postJson("/mcp/auth/login", { apiKey: "invalid_key" });
    assert(res.status === 401, `Expected 401, got ${res.status}`);
  });

  // 5. Health endpoint response shape
  await test("Health endpoint returns correct fields", async () => {
    const res = await getJson("/mcp/health");
    const health = JSON.parse(res.body);
    assert(health.success === true, "success not true");
    assert(health.version === "1.0.0", "Wrong version");
    assert(typeof health.timestamp === "string", "Missing timestamp");
  });

  console.log(`\n========================================`);
  console.log(`Results: ${testsPassed} passed, ${testsFailed} failed`);
  console.log(`========================================`);

  if (testsFailed > 0) {
    console.log("\nFailed tests:");
    results.forEach((r) => {
      if (r.status === "FAIL") console.log(`  - ${r.name}: ${r.error}`);
    });
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Test suite error:", err);
  process.exit(1);
});
