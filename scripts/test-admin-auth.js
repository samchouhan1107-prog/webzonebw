"use strict";

const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const Database = require("better-sqlite3");

const projectRoot = path.resolve(__dirname, "..");
const initialPassword = "R4ndom!Admin-Test-Password-2026";
const replacementPassword = "Updated!Admin-Password-2026-Long";

async function getFreePort() {
    const server = net.createServer();
    await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
    });
    const port = server.address().port;
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    return port;
}

async function startServer(dbPath, adminEnv = {}) {
    const port = await getFreePort();
    const child = spawn(process.execPath, [path.join(projectRoot, "server.js")], {
        cwd: projectRoot,
        windowsHide: true,
        env: {
            ...process.env,
            NODE_ENV: adminEnv.NODE_ENV || "test",
            HOST: "127.0.0.1",
            PORT: String(port),
            WEBZONEBW_DB_PATH: dbPath,
            WEBZONEBW_ADMIN_USERNAME: "",
            WEBZONEBW_ADMIN_PASSWORD: "",
            ...adminEnv
        },
        stdio: ["ignore", "pipe", "pipe"]
    });
    let output = "";
    child.stdout.on("data", (chunk) => { output += chunk.toString(); });
    child.stderr.on("data", (chunk) => { output += chunk.toString(); });

    const baseUrl = `http://127.0.0.1:${port}`;
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
        if (child.exitCode !== null) throw new Error(`Server exited during startup.\n${output}`);
        try {
            const response = await fetch(`${baseUrl}/api/health`);
            if (response.ok) return { child, baseUrl, getOutput: () => output };
        } catch (error) {}
        await new Promise((resolve) => setTimeout(resolve, 150));
    }
    child.kill();
    throw new Error(`Server did not become healthy.\n${output}`);
}

async function stopServer(child) {
    if (child.exitCode !== null) return;
    await new Promise((resolve) => {
        const timer = setTimeout(() => {
            child.kill();
            resolve();
        }, 5000);
        child.once("exit", () => {
            clearTimeout(timer);
            resolve();
        });
        child.kill();
    });
}

async function request(baseUrl, route, options = {}) {
    const headers = { ...(options.headers || {}) };
    if (options.body !== undefined) headers["Content-Type"] = "application/json";
    if (options.cookie) headers.Cookie = options.cookie;
    const response = await fetch(`${baseUrl}${route}`, {
        method: options.method || "GET",
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body)
    });
    const raw = await response.text();
    let body;
    try { body = JSON.parse(raw); } catch (error) { body = raw; }
    return { response, body };
}

async function testNoDefaultAccount(tempDir) {
    const dbPath = path.join(tempDir, "fresh.db");
    const server = await startServer(dbPath);
    try {
        assert.match(server.getOutput(), /no default account was created/i);
        assert.doesNotMatch(server.getOutput(), /admin123/);
        const db = new Database(dbPath, { readonly: true, fileMustExist: true });
        const count = db.prepare("SELECT COUNT(*) AS count FROM support_admins").get().count;
        db.close();
        assert.equal(count, 0, "fresh database must not receive a default account");

        const login = await request(server.baseUrl, "/api/admin/login", {
            method: "POST",
            body: { username: "admin", password: "admin123" }
        });
        assert.equal(login.response.status, 401, "default credentials must be rejected");
    } finally {
        await stopServer(server.child);
    }
    console.log("PASS: fresh database creates no default admin and rejects default credentials");
}

async function testLegacyMigrationAndSession(tempDir) {
    const dbPath = path.join(tempDir, "legacy.db");
    const seed = new Database(dbPath);
    seed.exec(`CREATE TABLE support_admins (
        adminId TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        passwordHash TEXT NOT NULL,
        email TEXT,
        role TEXT DEFAULT 'support',
        createdAt TEXT NOT NULL,
        isActive INTEGER DEFAULT 1,
        lastLogin TEXT
    )`);
    const legacyHash = crypto.createHash("sha256").update("admin123").digest("hex");
    seed.prepare("INSERT INTO support_admins (adminId, username, passwordHash, role, createdAt, isActive) VALUES (?, ?, ?, ?, ?, 1)")
        .run("legacy-admin-id", "admin", legacyHash, "support", new Date().toISOString());
    seed.close();

    const server = await startServer(dbPath, {
        NODE_ENV: "production",
        WEBZONEBW_ADMIN_USERNAME: "ops-admin",
        WEBZONEBW_ADMIN_PASSWORD: initialPassword
    });
    try {
        assert.doesNotMatch(server.getOutput(), new RegExp(initialPassword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
        assert.doesNotMatch(server.getOutput(), /admin123/);

        const deniedBeforeLogin = await request(server.baseUrl, "/api/admin/conversations");
        assert.equal(deniedBeforeLogin.response.status, 401);
        const deniedMessagePost = await request(server.baseUrl, "/api/admin/messages", {
            method: "POST",
            body: { adminId: "spoofed-admin", conversationId: "missing", content: "unauthorized" }
        });
        assert.equal(deniedMessagePost.response.status, 401);
        const deniedSessionLookup = await request(server.baseUrl, "/api/admin/session?adminId=legacy-admin-id");
        assert.equal(deniedSessionLookup.response.status, 401);

        const oldLogin = await request(server.baseUrl, "/api/admin/login", {
            method: "POST",
            body: { username: "admin", password: "admin123" }
        });
        assert.equal(oldLogin.response.status, 401, "legacy default password must be rejected");

        const wrongLogin = await request(server.baseUrl, "/api/admin/login", {
            method: "POST",
            body: { username: "ops-admin", password: "incorrect-password" }
        });
        assert.equal(wrongLogin.response.status, 401);

        const login = await request(server.baseUrl, "/api/admin/login", {
            method: "POST",
            body: { username: "ops-admin", password: initialPassword }
        });
        assert.equal(login.response.status, 200);
        assert.equal(login.body.success, true);
        const setCookie = login.response.headers.get("set-cookie") || "";
        assert.match(setCookie, /HttpOnly/i);
        assert.match(setCookie, /SameSite=Strict/i);
        assert.match(setCookie, /Secure/i, "production admin cookies must require HTTPS");
        const cookie = setCookie.split(";")[0];
        assert.match(cookie, /^webzonebw_admin_session=/);

        const db = new Database(dbPath, { readonly: true, fileMustExist: true });
        const stored = db.prepare("SELECT username, passwordHash FROM support_admins WHERE adminId = ?").get("legacy-admin-id");
        const setup = db.prepare("SELECT setupKey FROM support_admin_setup WHERE setupKey = ?").get("primary-admin");
        db.close();
        assert.equal(stored.username, "ops-admin");
        assert.match(stored.passwordHash, /^scrypt-v1\$/);
        assert.notEqual(stored.passwordHash, initialPassword);
        assert.ok(setup, "bootstrap should be marked complete");

        const session = await request(server.baseUrl, "/api/admin/session", { cookie });
        assert.equal(session.response.status, 200);
        assert.equal(session.body.admin.username, "ops-admin");
        const conversations = await request(server.baseUrl, "/api/admin/conversations", { cookie });
        assert.equal(conversations.response.status, 200);

        const changedPassword = await request(server.baseUrl, "/api/admin/change-password", {
            method: "POST",
            cookie,
            body: { currentPassword: initialPassword, newPassword: replacementPassword }
        });
        assert.equal(changedPassword.response.status, 200);
        const revokedSession = await request(server.baseUrl, "/api/admin/session", { cookie });
        assert.equal(revokedSession.response.status, 401, "password change must revoke existing sessions");
        const oldPasswordLogin = await request(server.baseUrl, "/api/admin/login", {
            method: "POST",
            body: { username: "ops-admin", password: initialPassword }
        });
        assert.equal(oldPasswordLogin.response.status, 401);
        const replacementLogin = await request(server.baseUrl, "/api/admin/login", {
            method: "POST",
            body: { username: "ops-admin", password: replacementPassword }
        });
        assert.equal(replacementLogin.response.status, 200);
        const replacementCookie = (replacementLogin.response.headers.get("set-cookie") || "").split(";")[0];

        const logout = await request(server.baseUrl, "/api/admin/logout", { method: "POST", cookie: replacementCookie });
        assert.equal(logout.response.status, 200);
        assert.match(logout.response.headers.get("set-cookie") || "", /Max-Age=0/i);
        const deniedAfterLogout = await request(server.baseUrl, "/api/admin/session", { cookie: replacementCookie });
        assert.equal(deniedAfterLogout.response.status, 401);
        const deniedAdminApiAfterLogout = await request(server.baseUrl, "/api/admin/conversations", { cookie: replacementCookie });
        assert.equal(deniedAdminApiAfterLogout.response.status, 401);
        assert.doesNotMatch(server.getOutput(), new RegExp(initialPassword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
        assert.doesNotMatch(server.getOutput(), new RegExp(replacementPassword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    } finally {
        await stopServer(server.child);
    }

    const restarted = await startServer(dbPath);
    try {
        assert.doesNotMatch(restarted.getOutput(), new RegExp(initialPassword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
        const loginAfterRestart = await request(restarted.baseUrl, "/api/admin/login", {
            method: "POST",
            body: { username: "ops-admin", password: replacementPassword }
        });
        assert.equal(loginAfterRestart.response.status, 200, "one-time bootstrap must not reset credentials on restart");
    } finally {
        await stopServer(restarted.child);
    }
    console.log("PASS: legacy admin migration, scrypt storage, login, cookie session, logout, and unauthorized access");
}

async function main() {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "webzonebw-admin-auth-"));
    try {
        await testNoDefaultAccount(tempDir);
        await testLegacyMigrationAndSession(tempDir);
        console.log("Admin authentication integration tests passed.");
    } finally {
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
}

main().catch((error) => {
    console.error("Admin authentication integration tests failed:", error.message);
    process.exitCode = 1;
});
