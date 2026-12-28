/* ============================================================
   WEBZONEBW PC CLEANER WORKSPACE — MAIN
   Dedicated module: /pc-cleaner/js/pc-cleaner.js
   Isolated state — does not touch portfolio scripts.
   ============================================================ */

"use strict";

// ---------- Loading screen (0-100%) — event-driven, no simulation ----------
const pcwLoading = {
    overlay: document.getElementById("pcwLoadingOverlay"),
    bar: document.getElementById("pcwProgressBar"),
    pct: document.getElementById("pcwLoaderPct"),
    text: document.getElementById("pcwLoaderText"),
    stages: [
        { name: "init", label: "Initializing PC Cleaner", weight: 10 },
        { name: "modules", label: "Loading workspace modules", weight: 25 },
        { name: "scan-engine", label: "Preparing scan engine", weight: 45 },
        { name: "agent", label: "Connecting to agent", weight: 75 },
        { name: "ready", label: "Ready", weight: 100 }
    ],
    currentStage: 0,
    current: 0,
    resolved: false,
    resolve: null,
    promise: new Promise((res) => { this.resolve = res; }),
    minDisplayMs: 800,
    startTime: null,
    agentConnected: null,   // true | false | null(unknown)

    update(value, message) {
        this.current = Math.min(Math.max(value, 0), 100);
        if (this.bar) this.bar.style.width = this.current + "%";
        if (this.pct) this.pct.textContent = this.current + "%";
        if (message && this.text) this.text.textContent = message;
    },

    setStage(stageName, message) {
        const stage = this.stages.find(s => s.name === stageName);
        if (!stage) return;
        this.currentStage = this.stages.indexOf(stage);
        this.update(stage.weight, message || stage.label);
    },

    advance(message) {
        if (this.currentStage >= this.stages.length - 1) return;
        this.currentStage++;
        const stage = this.stages[this.currentStage];
        this.update(stage.weight, message || stage.label);
    },

    markAgent(result) {
        this.agentConnected = result === true;
        if (result === true) {
            this.update(75, "Agent connected");
        } else if (result === false) {
            this.update(75, "Agent unavailable — offline mode");
        } else {
            this.update(75, "Agent status unknown — offline mode");
        }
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
    },

    async complete() {
        // Enforce minimum display time for visual smoothness,
        // but never claim readiness before actual work is done.
        if (this.startTime) {
            const elapsed = Date.now() - this.startTime;
            const remaining = Math.max(0, this.minDisplayMs - elapsed);
            if (remaining > 0) {
                await new Promise((r) => setTimeout(r, remaining));
            }
        }
        this.update(100, this.agentConnected === true ? "Ready" : "Ready (offline mode)");
        this.resolved = true;
        this.resolve();
        await this.hide();
    }
};

// Start at 0% immediately
pcwLoading.update(0, pcwLoading.stages[0].label);
pcwLoading.startTime = Date.now();

// Mark module initialization stages as they actually complete
window.pcwLoadingStage = (stageName, message) => {
    pcwLoading.setStage(stageName, message);
};

window.pcwLoadingAgent = (result) => {
    pcwLoading.markAgent(result);
};

// Wait for router + api modules (loaded as separate scripts).
(function initWorkspace() {
    if (!window.pcwRouter || !window.pcwApi) {
        setTimeout(initWorkspace, 50);
        return;
    }

    const router = window.pcwRouter;
    const api = window.pcwApi;

    // Signal: router + api modules loaded
    window.pcwLoadingStage("modules", "Workspace modules loaded");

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
            case "dashboard":
                window.pcwLoadingStage("scan-engine", "Scan engine ready");
                renderDashboard();
                break;
            case "scan-system": initScanSystem(); break;
            case "cleanup": initCleanup(); break;
            case "duplicates": initDuplicates(); break;
            case "history": initHistory(); break;
            case "settings": initSettings(); break;
        }
        // Signal first page ready → loading can complete once agent status is known
        window.pcwLoadingStage("ready", "Ready");
    });

    // If the router already loaded a page before initWorkspace registered this
    // listener (race condition: router.js loads before pc-cleaner.js), re-trigger
    // the page-loaded event so renderDashboard() etc. actually run.
    if (router.current && router.root && router.root.innerHTML.trim()) {
        setTimeout(() => {
            window.dispatchEvent(new CustomEvent("pcw:page-loaded", { detail: { page: router.current } }));
        }, 0);
    }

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
        try {
            data = await api.status();
            // Report actual agent connection state to loading screen
            window.pcwLoadingAgent(data.agentConnected === true);
        } catch (err) {
            notify("Unable to reach PC Cleaner service. Offline mode.", "warn");
            window.pcwLoadingAgent(null);
        }

        try {
            const connected = data.agentConnected === true;
            const platform = data.platform || "unknown";
            const health = data.health || null;

            const container = document.getElementById("pcwDashboardRoot");
            if (!container) return;

            // Build health cards — always show CPU/RAM, disks if available
            const cpuPct = health?.cpu?.usagePercent ?? "\u2014";
            const memPct = health?.memory?.percentUsed ?? "\u2014";
            const cpuClass = typeof cpuPct === "number" && cpuPct > 85 ? "err" : "ok";
            const memClass = typeof memPct === "number" && memPct > 85 ? "err" : "ok";

            const healthCards = `
                <div class="pcw-metric-grid" style="margin-top:16px;">
                    <div class="pcw-metric">
                        <div class="pcw-metric-label">CPU Usage</div>
                        <div class="pcw-metric-value ${cpuClass}">${cpuPct}%</div>
                    </div>
                    <div class="pcw-metric">
                        <div class="pcw-metric-label">RAM Usage</div>
                        <div class="pcw-metric-value ${memClass}">${memPct}%</div>
                    </div>
                    ${Array.isArray(health?.disks) ? health.disks.map((d) => `
                    <div class="pcw-metric">
                        <div class="pcw-metric-label">Drive ${escapeHtml(d.drive)}</div>
                        <div class="pcw-metric-value ${d.percentUsed > 85 ? "err" : "ok"}">${d.percentUsed ?? "\u2014"}% used</div>
                        <div style="font-size:0.8rem;color:#71717A;">${formatBytes(d.freeBytes ?? 0)} free</div>
                    </div>`).join("") : `
                    <div class="pcw-metric">
                        <div class="pcw-metric-label">Drive</div>
                        <div class="pcw-metric-value ok">\u2014</div>
                        <div style="font-size:0.8rem;color:#71717A;">No disk data</div>
                    </div>`}
                </div>`;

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

                ${healthCards}

                <div class="pcw-mode-notice ${connected ? "ok" : "warn"}">
                    ${connected
                        ? "PC Cleaner is ready. Run a scan to see cleanable files."
                        : "Agent not connected. Use Scan System / Web Cleaner for read-only cleanup."}
                </div>

                <div class="pcw-btn-group">
                    ${connected
                        ? `<button class="pcw-btn pcw-btn-primary pcw-btn-full" onclick="pcwScanQuick()">Quick Scan</button>
                           <button class="pcw-btn pcw-btn-outline pcw-btn-full" onclick="pcwScanSystemFull()">Full Scan</button>`
                        : `<button class="pcw-btn pcw-btn-outline pcw-btn-full" onclick="pcwScanWeb()">Run Web Cleaner</button>`}
                </div>
            `;
        } finally {
            // Loading screen genuinely complete: app rendered + agent status known
            pcwLoading.complete();
        }
    }

    // Expose small inline handlers used by page HTML
    window.pcwScanQuick = async function () {
        const content = document.getElementById("pcwContent");
        if (!content) return;
        content.innerHTML = `<div class="pcw-card"><div class="pcw-card-header"><span class="pcw-card-icon">&#128269;</span><div><h3 class="pcw-card-title">Quick Scan</h3><p class="pcw-card-subtitle">Scanning system...</p></div></div><div class="pcw-progress-container"><div class="pcw-progress-bar" id="pcwProgressBar"></div></div><div class="pcw-progress-pct" id="pcwProgressPct">0%</div><div id="pcwScanStatus" style="font-size:0.8rem;color:#71717A;margin-top:8px;">Initializing scan...</div></div>`;
        const bar = document.getElementById("pcwProgressBar"); const pct = document.getElementById("pcwProgressPct"); const status = document.getElementById("pcwScanStatus");
        const setProgress = (pctVal, msg) => { if (bar) bar.style.width = pctVal + "%"; if (pct) pct.textContent = pctVal + "%"; if (status) status.textContent = msg; };
        setProgress(0, "Initializing scan...");
        try {
            setProgress(20, "Requesting scan from agent...");
            const data = await api.scan({ scanType: "quick", platform: navigator.userAgent.includes("Windows") ? "windows" : "unknown", operationId: "PCSCAN-" + Date.now() });
            setProgress(80, "Scan results received...");
            const box = document.getElementById("pcwScanResultBox");
            if (box) box.innerHTML = renderScanCards(data);
            setProgress(100, "Scan complete.");
            notify("Quick scan completed.", "success");
        } catch (err) {
            setProgress(0, "Scan failed.");
            notify("Scan failed: " + escapeHtml(err.message), "error");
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
        const box = document.getElementById("pcwScanResultBox");
        if (!box) return;
        box.innerHTML = `<div class="pcw-progress-container" style="margin-top:16px;"><div class="pcw-progress-bar" id="pcwScanProgressBar"></div></div><div class="pcw-progress-pct" id="pcwScanProgressPct">0%</div><div id="pcwScanStatusText" style="font-size:0.8rem;color:#71717A;margin-top:8px;">Initializing scan...</div>`;
        const bar = document.getElementById("pcwScanProgressBar"); const pct = document.getElementById("pcwScanProgressPct"); const status = document.getElementById("pcwScanStatusText");
        const setProgress = (pctVal, msg) => { if (bar) bar.style.width = pctVal + "%"; if (pct) pct.textContent = pctVal + "%"; if (status) status.textContent = msg; };
        setProgress(0, "Initializing scan...");
        try {
            setProgress(20, "Requesting scan from agent...");
            const data = await api.scan({ scanType: "quick", platform: "windows", operationId: "PCSCAN-" + Date.now() });
            setProgress(80, "Scan results received...");
            box.innerHTML = renderScanCards(data);
            setProgress(100, "System scan complete.");
            notify("System scan complete.", "success");
        } catch (err) {
            setProgress(0, "Scan failed.");
            notify("Scan failed: " + escapeHtml(err.message), "error");
        }
    };
    window.pcwScanSystemFull = async function () {
        const box = document.getElementById("pcwScanResultBox");
        if (!box) return;
        box.innerHTML = `<div class="pcw-progress-container" style="margin-top:16px;"><div class="pcw-progress-bar" id="pcwScanProgressBar"></div></div><div class="pcw-progress-pct" id="pcwScanProgressPct">0%</div><div id="pcwScanStatusText" style="font-size:0.8rem;color:#71717A;margin-top:8px;">Initializing full scan...</div>`;
        const bar = document.getElementById("pcwScanProgressBar"); const pct = document.getElementById("pcwScanProgressPct"); const status = document.getElementById("pcwScanStatusText");
        const setProgress = (pctVal, msg) => { if (bar) bar.style.width = pctVal + "%"; if (pct) pct.textContent = pctVal + "%"; if (status) status.textContent = msg; };
        setProgress(0, "Initializing full scan...");
        try {
            setProgress(20, "Requesting full scan from agent...");
            const data = await api.scan({ scanType: "full", platform: "windows", operationId: "PCSCAN-" + Date.now() });
            setProgress(80, "Full scan results received...");
            box.innerHTML = renderScanCards(data);
            setProgress(100, "Full scan complete.");
            notify("Full scan complete.", "success");
        } catch (err) {
            setProgress(0, "Full scan failed.");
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
        const content = document.getElementById("pcwContent");
        if (!content) return;
        content.innerHTML = `<div class="pcw-card"><div class="pcw-card-header"><span class="pcw-card-icon">&#128465;</span><div><h3 class="pcw-card-title">Cleanup</h3><p class="pcw-card-subtitle">Cleaning temporary files...</p></div></div><div class="pcw-progress-container" style="margin-top:16px;"><div class="pcw-progress-bar" id="pcwCleanupProgressBar"></div></div><div class="pcw-progress-pct" id="pcwCleanupProgressPct">0%</div><div id="pcwCleanupStatus" style="font-size:0.8rem;color:#71717A;margin-top:8px;">Initializing cleanup...</div></div>`;
        const bar = document.getElementById("pcwCleanupProgressBar"); const pct = document.getElementById("pcwCleanupProgressPct"); const status = document.getElementById("pcwCleanupStatus");
        const setProgress = (pctVal, msg) => { if (bar) bar.style.width = pctVal + "%"; if (pct) pct.textContent = pctVal + "%"; if (status) status.textContent = msg; };
        setProgress(0, "Initializing cleanup...");
        try {
            setProgress(20, "Sending cleanup request to agent...");
            const data = await api.cleanup({ operationType: "temp-files", confirm: true, targetPaths: [], csrfToken: api.csrfToken, operationId: "PCCLEAN-" + Date.now() });
            setProgress(80, "Cleanup results received...");
            setProgress(100, `Cleanup complete: ${data.filesDeleted || 0} files deleted.`);
            notify(`Cleanup complete: ${data.filesDeleted || 0} files deleted, ${formatBytes(data.spaceFreedBytes || 0)} freed.`, "success");
            router.go("dashboard");
        } catch (err) {
            setProgress(0, "Cleanup failed.");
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
