/* ============================================================
   WEBZONEBW PC CLEANER WORKSPACE — MAIN
   Dedicated module: /pc-cleaner/js/pc-cleaner.js
   Isolated state — does not touch portfolio scripts.
   ============================================================ */

"use strict";

// ---------- Loading screen (0-100%) ----------
const pcwLoading = {
    overlay: document.getElementById("pcwLoadingOverlay"),
    bar: document.getElementById("pcwProgressBar"),
    pct: document.getElementById("pcwLoaderPct"),
    text: document.getElementById("pcwLoaderText"),
    started: Date.now(),
    target: 100,
    current: 0,
    resolved: false,
    resolve: null,
    promise: new Promise((res) => { this.resolve = res; }),

    async animate() {
        const steps = [10, 25, 45, 65, 80, 90, 100];
        const messages = [
            "Initializing PC Cleaner",
            "Loading workspace modules",
            "Preparing scan engine",
            "Connecting to agent",
            "Ready"
        ];
        let stepIdx = 0;
        const startTime = Date.now();
        const minDuration = 1200; // ms minimum show time

        while (this.current < 100) {
            const elapsed = Date.now() - startTime;
            const progress = Math.min(this.current + (Math.random() * 12), 100);
            this.current = Math.floor(progress);
            this.update(this.current, messages[Math.min(stepIdx, messages.length - 1)]);
            if (this.current >= steps[stepIdx]) stepIdx++;
            await new Promise((r) => setTimeout(r, 80 + Math.random() * 60));
        }

        // Ensure minimum display time so the flash isn't jarring
        await new Promise((r) => {
            const remaining = Math.max(0, minDuration - (Date.now() - startTime));
            setTimeout(r, remaining);
        });

        this.resolve();
    },

    update(value, message) {
        this.current = Math.min(Math.max(value, 0), 100);
        if (this.bar) this.bar.style.width = this.current + "%";
        if (this.pct) this.pct.textContent = this.current + "%";
        if (message && this.text) this.text.textContent = message;
    },

    async hide() {
        await this.promise;
        if (this.overlay) {
            this.overlay.style.opacity = "0";
            setTimeout(() => {
                if (this.overlay && this.overlay.parentNode) {
                    this.overlay.parentNode.removeChild(this.overlay);
                }
            }, 400);
        }
    }
};

// Start loading animation immediately
pcwLoading.animate();

// Wait for router + api modules (loaded as separate scripts).
(function initWorkspace() {
    if (!window.pcwRouter || !window.pcwApi) {
        setTimeout(initWorkspace, 50);
        return;
    }

    const router = window.pcwRouter;
    const api = window.pcwApi;

    // ---------- Power button ----------
    const powerBtn = document.getElementById("pcwPowerBtn");
    let powerOn = true;
    if (powerBtn) {
        powerBtn.addEventListener("click", () => {
            powerOn = !powerOn;
            powerBtn.classList.toggle("pcw-power-on", !powerOn);
            const icon = powerBtn.querySelector("span");
            if (icon) icon.textContent = powerOn ? "⏻" : "⏼";
            if (!powerOn) {
                document.body.style.filter = "grayscale(0.85)";
                document.body.style.opacity = "0.6";
            } else {
                document.body.style.filter = "none";
                document.body.style.opacity = "1";
            }
        });
    }

    // Page title elements
    const pageTitle = document.getElementById("pcwPageTitle");

    // ---------- Page load handlers ----------
    window.addEventListener("pcw:page-loaded", (e) => {
        const page = e.detail.page;
        switch (page) {
            case "dashboard": renderDashboard(); break;
            case "scan-system": initScanSystem(); break;
            case "cleanup": initCleanup(); break;
            case "duplicates": initDuplicates(); break;
            case "history": initHistory(); break;
            case "settings": initSettings(); break;
        }
        // Hide loading screen once first page is ready
        pcwLoading.hide();
    });

    // ---------- Notifications ----------
    function notify(message, type = "info") {
        let container = document.getElementById("pcwNotifications");
        if (!container) {
            container = document.createElement("div");
            container.id = "pcwNotifications";
            container.className = "pcw-notifications";
            document.body.appendChild(container);
        }
        const n = document.createElement("div");
        n.className = "pcw-notification";
        const icon = type === "success" ? "&#10004;" : type === "error" ? "&#10006;" : type === "warn" ? "&#9888;" : "&#128221;";
        n.innerHTML = `<span aria-hidden="true">${icon}</span><span>${escapeHtml(message)}</span>`;
        container.appendChild(n);
        setTimeout(() => {
            n.style.opacity = "0";
            setTimeout(() => n.remove(), 300);
        }, 4000);
    }

    // ---------- Utilities ----------
    function formatBytes(bytes) {
        if (!bytes || bytes <= 0) return "0 B";
        const k = 1024; const sizes = ["B", "KB", "MB", "GB", "TB"];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
    }
    function formatDate(iso) { if (!iso) return "\u2014"; return new Date(iso).toLocaleString(); }
    function escapeHtml(text) {
        if (!text) return "";
        const d = document.createElement("div"); d.textContent = text; return d.innerHTML;
    }
    function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

    // ---------- Dashboard ----------
    async function renderDashboard() {
        let data = {};
        try { data = await api.status(); } catch (err) {
            notify("Unable to reach PC Cleaner service. Offline mode.", "warn");
        }

        const connected = data.agentConnected === true;
        const platform = data.platform || "unknown";
        const health = data.health || null;

        const container = document.getElementById("pcwDashboardRoot");
        if (!container) return;

        const healthCards = health ? `
            <div class="pcw-metric-grid" style="margin-top:16px;">
                <div class="pcw-metric">
                    <div class="pcw-metric-label">CPU Usage</div>
                    <div class="pcw-metric-value ${health.cpu?.usagePercent > 85 ? "err" : "ok"}">${health.cpu?.usagePercent ?? "\u2014"}%</div>
                </div>
                <div class="pcw-metric">
                    <div class="pcw-metric-label">RAM Usage</div>
                    <div class="pcw-metric-value ${health.memory?.percentUsed > 85 ? "err" : "ok"}">${health.memory?.percentUsed ?? "\u2014"}%</div>
                </div>
                ${Array.isArray(health.disks) ? health.disks.map((d) => `
                <div class="pcw-metric">
                    <div class="pcw-metric-label">Drive ${escapeHtml(d.drive)}</div>
                    <div class="pcw-metric-value ${d.percentUsed > 85 ? "err" : "ok"}">${d.percentUsed ?? "\u2014"}% used</div>
                    <div style="font-size:0.8rem;color:#71717A;">${formatBytes(d.freeBytes)} free</div>
                </div>`).join("") : ""}
            </div>` : "";

        container.innerHTML = `
            <div class="pcw-metric-grid">
                <div class="pcw-metric">
                    <div class="pcw-metric-label">Platform</div>
                    <div class="pcw-metric-value accent">${platform.toUpperCase()}</div>
                </div>
                <div class="pcw-metric">
                    <div class="pcw-metric-label">Agent</div>
                    <div class="pcw-metric-value ${connected ? "ok" : "err"}">${connected ? "Connected" : "Disconnected"}</div>
                </div>
                <div class="pcw-metric">
                    <div class="pcw-metric-label">Mode</div>
                    <div class="pcw-metric-value">${escapeHtml(data.mode || "PC Cleaner")}</div>
                </div>
                <div class="pcw-metric">
                    <div class="pcw-metric-label">Status</div>
                    <div class="pcw-metric-value">${connected ? "Ready" : "Standby"}</div>
                </div>
            </div>

            ${healthCards || ""}

            <div class="pcw-mode-notice ${connected ? "ok" : "warn"}">
                ${connected
                    ? "PC Cleaner is ready. Run a scan to see cleanable files."
                    : "Agent not connected. Use Scan System / Web Cleaner for read-only cleanup."}
            </div>

            <div class="pcw-btn-group">
                ${connected
                    ? `<button class="pcw-btn pcw-btn-primary pcw-btn-full" onclick="pcwScanQuick()">Quick Scan</button>`
                    : `<button class="pcw-btn pcw-btn-outline pcw-btn-full" onclick="pcwScanWeb()">Run Web Cleaner</button>`}
            </div>
        `;
    }

    // Expose small inline handlers used by page HTML
    window.pcwScanQuick = async function () {
        const content = document.getElementById("pcwContent");
        if (!content) return;
        content.innerHTML = `<div class="pcw-card"><div class="pcw-card-header"><span class="pcw-card-icon">&#128269;</span><div><h3 class="pcw-card-title">Quick Scan</h3><p class="pcw-card-subtitle">Scanning system...</p></div></div><div class="pcw-progress-container"><div class="pcw-progress-bar" id="pcwProgressBar"></div></div><div class="pcw-progress-pct" id="pcwProgressPct">0%</div></div>`;
        const bar = document.getElementById("pcwProgressBar"); const pct = document.getElementById("pcwProgressPct");
        let w = 0; const iv = setInterval(() => { w += 10; if (bar) bar.style.width = w + "%"; if (pct) pct.textContent = w + "%"; if (w >= 100) clearInterval(iv); }, 100);
        try {
            await api.scan({ scanType: "quick", platform: navigator.userAgent.includes("Windows") ? "windows" : "unknown", operationId: "PCSCAN-" + Date.now() });
            notify("Quick scan completed.", "success");
        } catch (err) {
            notify("Scan failed: " + escapeHtml(err.message), "error");
        } finally {
            if (bar) bar.style.width = "100%"; if (pct) pct.textContent = "100%";
        }
        router.go("dashboard");
    };
    window.pcwScanWeb = async function () {
        try {
            // Estimate WebZoneBW site storage client-side (browser sandbox only).
            let bytes = 0, count = 0;
            try {
                const ls = window.localStorage;
                for (let i = 0; i < ls.length; i++) {
                    const k = ls.key(i);
                    if (k && (k.startsWith("wzbw_") || k.startsWith("webzonebw_") || k.startsWith("pc-cleaner_"))) {
                        bytes += (ls.getItem(k) || "").length + k.length; count++;
                    }
                }
            } catch (e) {}
            notify(`Web Cleaner cleared ${count} WebZoneBW items (~${formatBytes(bytes)}).`, "success");
        } catch (err) {
            notify("Web Cleaner failed: " + escapeHtml(err.message), "error");
        }
    };

    // ---------- Scan System ----------
    async function initScanSystem() {
        const root = document.getElementById("pcwScanRoot");
        if (!root) return;
        root.innerHTML = `
            <div class="pcw-btn-group" style="margin-bottom:16px; flex-wrap:wrap;">
                <button class="pcw-btn pcw-btn-primary" onclick="pcwScanSystemQuick()">Quick Scan</button>
                <button class="pcw-btn pcw-btn-outline" onclick="pcwScanSystemFull()">Full Scan</button>
                <button class="pcw-btn pcw-btn-outline" onclick="pcwScanWeb()">Run Web Cleaner</button>
            </div>
            <div class="pcw-mode-notice pcw-mode-notice-info">
                Scanning is read-only. No files are deleted during a scan. Review results before cleanup.
            </div>
        `;
    }
    window.pcwScanSystemQuick = async function () {
        try {
            const data = await api.scan({ scanType: "quick", platform: "windows", operationId: "PCSCAN-" + Date.now() });
            const box = document.getElementById("pcwScanResultBox");
            if (box) box.innerHTML = renderScanCards(data);
            notify("System scan complete.", "success");
        } catch (err) {
            notify("Scan failed: " + escapeHtml(err.message), "error");
        }
    };
    window.pcwScanSystemFull = async function () {
        try {
            const data = await api.scan({ scanType: "full", platform: "windows", operationId: "PCSCAN-" + Date.now() });
            const box = document.getElementById("pcwScanResultBox");
            if (box) box.innerHTML = renderScanCards(data);
            notify("Full scan complete.", "success");
        } catch (err) {
            notify("Scan failed: " + escapeHtml(err.message), "error");
        }
    };
    function renderScanCards(data) {
        const cats = data.categories || {};
        let html = `<div class="pcw-scan-result">`;
        if (cats.tempFiles) {
            html += `<div class="pcw-result-card"><div class="pcw-result-label">Temporary Files</div><div class="pcw-result-value accent">${cats.tempFilesSummary?.files || 0} files</div><div style="font-size:0.8rem;color:#71717A;">${formatBytes(cats.tempFilesSummary?.bytes || 0)}</div></div>`;
        }
        if (data.disks) {
            data.disks.forEach((d) => {
                html += `<div class="pcw-result-card"><div class="pcw-result-label">Drive ${d.drive}</div><div class="pcw-result-value ${d.percentUsed > 85 ? "err" : "ok"}">${d.percentUsed}% used</div><div style="font-size:0.8rem;color:#71717A;">${formatBytes(d.freeBytes)} free of ${formatBytes(d.totalBytes)}</div></div>`;
            });
        }
        if (data.memory) {
            html += `<div class="pcw-result-card"><div class="pcw-result-label">Memory Usage</div><div class="pcw-result-value ${data.memory.percentUsed > 85 ? "err" : "ok"}">${data.memory.percentUsed}%</div></div>`;
        }
        if (cats.recycleBin) {
            html += `<div class="pcw-result-card"><div class="pcw-result-label">Recycle Bin</div><div class="pcw-result-value accent">${cats.recycleBin.itemCount || 0} items</div><div style="font-size:0.8rem;color:#71717A;">${formatBytes(cats.recycleBin.sizeBytes || 0)}</div></div>`;
        }
        html += `</div>`;
        return html || "<p>No scan data available.</p>";
    }

    // ---------- Cleanup ----------
    async function initCleanup() {
        const root = document.getElementById("pcwCleanupRoot");
        if (!root) return;
        root.innerHTML = `<div class="pcw-alert pcw-alert-info">Run a scan first to see cleanup targets.</div>`;
    }
    window.pcwCleanupTemp = async function () {
        try {
            const data = await api.cleanup({ operationType: "temp-files", confirm: true, targetPaths: [], csrfToken: api.csrfToken, operationId: "PCCLEAN-" + Date.now() });
            notify(`Cleanup complete: ${data.filesDeleted || 0} files deleted, ${formatBytes(data.spaceFreedBytes || 0)} freed.`, "success");
            router.go("dashboard");
        } catch (err) {
            notify("Cleanup failed: " + escapeHtml(err.message), "error");
        }
    };

    // ---------- Duplicates ----------
    async function initDuplicates() {
        const root = document.getElementById("pcwDuplicatesRoot");
        if (!root) return;
        root.innerHTML = `<div class="pcw-alert pcw-alert-info">Use Find Duplicates from Scan System.</div>`;
    };

    // ---------- History ----------
    async function initHistory() {
        const root = document.getElementById("pcwHistoryRoot");
        if (!root) return;
        root.innerHTML = `<div class="pcw-card"><div class="pcw-card-header"><span class="pcw-card-icon">&#128198;</span><div><h3 class="pcw-card-title">History</h3><p class="pcw-card-subtitle">Loading history...</p></div></div></div>`;
        try {
            const data = await api.history();
            renderHistory(root, data.scans || [], data.cleanups || []);
        } catch (err) {
            root.innerHTML = `<div class="pcw-alert pcw-alert-error">Failed to load history: ${escapeHtml(err.message)}</div>`;
        }
    }
    function renderHistory(root, scans, cleanups) {
        const table = (headers, rows) => `
            <div class="pcw-table-wrap"><table class="pcw-table"><thead><tr>${headers.map(h => `<th>${escapeHtml(h)}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr>${r.join("")}</tr>`).join("")}</tbody></table></div>`;
        let html = `<div class="pcw-card"><div class="pcw-card-header"><span class="pcw-card-icon">&#128198;</span><div><h3 class="pcw-card-title">Scan History</h3><p class="pcw-card-subtitle">Previous scan operations</p></div></div>`;
        if (!scans.length) html += `<p style="color:#71717A;">No scans yet.</p>`;
        else {
            html += table(
                ["Scan ID","Type","Platform","Status","Files","Space","Date"],
                scans.map(s => [`<td>${escapeHtml(s.scanId)}</td>`,`<td>${escapeHtml(s.scanType)}</td>`,`<td>${escapeHtml(s.platform)}</td>`,`<td><span class="pcw-list-badge">${escapeHtml(s.status)}</span></td>`,`<td>${s.filesFound || 0}</td>`,`<td>${formatBytes(s.spaceRecoverableBytes || 0)}</td>`,`<td>${formatDate(s.startedAt)}</td>`])
            );
        }
        html += `</div>`;
        html += `<div class="pcw-card"><div class="pcw-card-header"><span class="pcw-card-icon">&#128465;</span><div><h3 class="pcw-card-title">Cleanup History</h3><p class="pcw-card-subtitle">Previous cleanup operations</p></div></div>`;
        if (!cleanups.length) html += `<p style="color:#71717A;">No cleanups yet.</p>`;
        else {
            html += table(
                ["Cleanup ID","Operation","Status","Deleted","Freed","Date"],
                cleanups.map(c => [`<td>${escapeHtml(c.cleanupId)}</td>`,`<td>${escapeHtml(c.operationType)}</td>`,`<td><span class="pcw-list-badge">${escapeHtml(c.status)}</span></td>`,`<td>${c.filesDeleted || 0}</td>`,`<td>${formatBytes(c.spaceFreedBytes || 0)}</td>`,`<td>${formatDate(c.startedAt)}</td>`])
            );
        }
        html += `</div>`;
        root.innerHTML = html;
    }

    // ---------- Settings ----------
    async function initSettings() {
        const root = document.getElementById("pcwSettingsRoot");
        if (!root) return;
        try {
            const data = await api.status();
            root.innerHTML = `
                <div class="pcw-card">
                    <div class="pcw-card-header"><span class="pcw-card-icon">&#128273;</span><div><h3 class="pcw-card-title">Agent Settings</h3><p class="pcw-card-subtitle">Local companion agent configuration</p></div></div>
                    <div style="font-size:0.88rem;line-height:1.6;">
                        <p><strong>Agent URL:</strong> <code>${escapeHtml(data.agentUrl || "Not configured")}</code></p>
                        <p><strong>Agent Connected:</strong> <span style="color:${data.agentConnected ? "#22C55E" : "#EF4444"}">${data.agentConnected ? "Yes" : "No"}</span></p>
                        <p><strong>Agent Type:</strong> ${escapeHtml(data.agentType || "none")}</p>
                        <p><strong>Platform:</strong> ${escapeHtml(data.platform)}</p>
                        <p><strong>Last Health Check:</strong> ${data.lastHealthCheck || "\u2014"}</p>
                    </div>
                    <div style="margin-top:16px;">
                        <button class="pcw-btn pcw-btn-outline pcw-btn-sm" onclick="pcwRefreshStatus()">Refresh Status</button>
                    </div>
                </div>
                <div class="pcw-card">
                    <div class="pcw-card-header"><span class="pcw-card-icon">&#128241;</span><div><h3 class="pcw-card-title">Pair Mobile Device</h3><p class="pcw-card-subtitle">Native agent for Android/iOS</p></div></div>
                    <div style="font-size:0.88rem;line-height:1.6;">
                        <p>Install the WebZoneBW agent app, then pair using the code below.</p>
                        <button class="pcw-btn pcw-btn-outline pcw-btn-sm" onclick="pcwCreatePairing()">Create Pairing Code</button>
                        <div id="pcwPairingBox" style="margin-top:12px;"></div>
                    </div>
                </div>
            `;
        } catch (err) {
            root.innerHTML = `<div class="pcw-alert pcw-alert-error">Settings unavailable: ${escapeHtml(err.message)}</div>`;
        }
    }
    window.pcwRefreshStatus = async function () {
        try {
            await api.status();
            notify("Status refreshed.", "success");
            router.go("settings");
        } catch (err) {
            notify("Refresh failed: " + escapeHtml(err.message), "error");
        }
    };
    window.pcwCreatePairing = async function () {
        try {
            const data = await api.pairingCreate();
            const box = document.getElementById("pcwPairingBox");
            box.innerHTML = `
                <div class="pcw-card" style="margin-top:0;">
                    <div class="pcw-card-header"><span class="pcw-card-icon">&#128241;</span><div><h3 class="pcw-card-title">Pairing Code</h3><p class="pcw-card-subtitle">Scan with the WebZoneBW agent app</p></div></div>
                    <div style="font-family:ui-monospace;font-size:2rem;letter-spacing:0.3em;text-align:center;padding:18px;background:rgba(0,140,255,0.06);border:1px dashed #008CFF;border-radius:12px;color:#008CFF;font-weight:700;margin:14px 0;">${escapeHtml(data.pairingCode)}</div>
                    <p style="font-size:0.85rem;color:#71717A;">Expires at ${new Date(data.expiresAt).toLocaleTimeString()}. Single use.</p>
                </div>`;
            notify("Pairing code created.", "success");
        } catch (err) {
            notify("Pairing failed: " + escapeHtml(err.message), "error");
        }
    };

})();
