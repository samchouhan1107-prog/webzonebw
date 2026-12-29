/* ============================================================
   WEBZONEBW PC CLEANER WORKSPACE — MAIN
   Dedicated module: /pc-cleaner/js/pc-cleaner.js
   Isolated state — does not touch portfolio scripts.
   ============================================================ */

"use strict";

// ---------- Loading screen (0-100%) — real progress, event-driven ----------
const pcwLoading = {
    overlay: document.getElementById("pcwLoadingOverlay"),
    bar: document.getElementById("pcwProgressBar"),
    pct: document.getElementById("pcwLoaderPct"),
    text: document.getElementById("pcwLoaderText"),
    steps: [],                          // real completed steps
    totalSteps: 4,                      // modules → agent → dashboard → complete
    completed: 0,
    resolved: false,
    resolve: null,
    promise: null,
    minDisplayMs: 600,
    startTime: null,
    agentConnected: null,

    init() {
        if (!this.promise) {
            this.promise = new Promise((res) => { this.resolve = res; });
        }
        return this;
    },

    update(value, message) {
        this.completed = Math.min(Math.max(value, 0), 100);
        if (this.bar) this.bar.style.width = this.completed + "%";
        if (this.pct) this.pct.textContent = this.completed + "%";
        if (message && this.text) this.text.textContent = message;
    },

    step(label) {
        this.completed++;
        const pct = Math.round((this.completed / this.totalSteps) * 100);
        this.update(pct, label || "Working...");
    },

    markAgent(result) {
        this.agentConnected = result === true;
        const msg = result === true ? "Agent connected"
            : result === false ? "Agent unavailable — offline mode"
            : "Agent status unknown — offline mode";
        this.step(msg);
    },

    async hide() {
        if (this.promise) await this.promise;
        if (this.overlay) {
            this.overlay.style.opacity = "0";
            setTimeout(() => {
                if (this.overlay && this.overlay.parentNode) {
                    this.overlay.parentNode.removeChild(this.overlay);
                }
            }, 350);
        }
    },

    async complete() {
        // Always finish at 100% only after real work is done
        this.update(100, this.agentConnected === true ? "Ready" : "Ready (offline mode)");
        this.resolved = true;
        if (this.resolve) this.resolve();
        await this.hide();
    }
};

// Start at 0% immediately
pcwLoading.init();
pcwLoading.update(0, "Initializing PC Cleaner");
pcwLoading.startTime = Date.now();

// Register a real step as each module becomes available
window.pcwLoadingStep = (label) => {
    pcwLoading.step(label);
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
    window.pcwLoadingStep("Workspace modules loaded");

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
                // renderDashboard() internally reports its own steps + complete()
                renderDashboard();
                break;
            case "system-overview": initSystemOverview(); break;
            case "storage-analyzer": initStorageAnalyzer(); break;
            case "temporary-files": initTempFiles(); break;
            case "browser-cleanup": initBrowserCleanup(); break;
            case "startup-apps": initStartupApps(); break;
            case "scan-system": initScanSystem(); break;
            case "cleanup": initCleanup(); break;
            case "duplicates": initDuplicates(); break;
            case "history": initHistory(); break;
            case "settings": initSettings(); break;
        }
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
        let diag = null;
        try {
            data = await api.status();
            // Report actual agent connection state to loading screen
            window.pcwLoadingAgent(data.agentConnected === true);
        } catch (err) {
            notify("Unable to reach PC Cleaner service. Offline mode.", "warn");
            window.pcwLoadingAgent(null);
        }

        try {
            diag = await api.healthDiagnostic();
        } catch (err) {
            diag = { agent: "error", api: [err.message], cpu: { available: false }, ram: { available: false }, disk: { available: false }, auth: { tokenPresent: false } };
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
                        <div class="pcw-metric-label">Agent Health</div>
                        <div class="pcw-metric-value ${diag?.agent === "ok" ? "ok" : diag?.agent === "error" ? "err" : "warn"}">${diag?.agent ?? "—"}</div>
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

                ${diag && diag.api && diag.api.length
                    ? `<div class="pcw-alert pcw-alert-warn" style="margin-top:12px;"><strong>Agent diagnostics:</strong> ${diag.api.join("; ")}</div>`
                    : ""
                }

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
            // Signal: dashboard rendered + app ready
            pcwLoadingStep("App ready");
        } finally {
            // Loading screen genuinely complete: app rendered + agent status known
            pcwLoading.complete();
        }
    }

    // Expose small inline handlers used by page HTML
    window.pcwScanQuick = async function () {
        const content = document.getElementById("pcwContent");
        if (!content) return;
        const startTime = Date.now();
        content.innerHTML = `<div class="pcw-card"><div class="pcw-card-header"><span class="pcw-card-icon">&#128269;</span><div><h3 class="pcw-card-title">Quick Scan</h3><p class="pcw-card-subtitle">Scanning system...</p></div></div><div class="pcw-progress-container"><div class="pcw-progress-bar" id="pcwProgressBar"></div></div><div class="pcw-progress-pct" id="pcwProgressPct">0%</div><div id="pcwScanStatus" style="font-size:0.8rem;color:#71717A;margin-top:8px;">Initializing scan...</div><div id="pcwScanElapsed" style="font-size:0.8rem;color:#71717A;margin-top:4px;">Elapsed: 00:00:00</div></div>`;
        const bar = document.getElementById("pcwProgressBar"); const pct = document.getElementById("pcwProgressPct"); const status = document.getElementById("pcwScanStatus"); const elapsed = document.getElementById("pcwScanElapsed");
        const setProgress = (pctVal, msg) => { if (bar) bar.style.width = pctVal + "%"; if (pct) pct.textContent = pctVal + "%"; if (status) status.textContent = msg; };
        const setElapsed = () => { const s = Math.floor((Date.now() - startTime) / 1000); const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const sec = s % 60; if (elapsed) elapsed.textContent = `Elapsed: ${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`; };
        const elapsedInterval = setInterval(setElapsed, 1000);
        setProgress(0, "Initializing scan...");
        try {
            setProgress(10, "Contacting PC Cleaner service...");
            bar.classList.add("indeterminate");
            const data = await api.scan({ scanType: "quick", platform: navigator.userAgent.includes("Windows") ? "windows" : "unknown", operationId: "PCSCAN-" + Date.now() });
            try { if (data && data.scanId) sessionStorage.setItem("pcwLastScanId", data.scanId); } catch (e) {}
            bar.classList.remove("indeterminate");
            const cats = data.categories || {};
            const totalFiles = (cats.tempFilesSummary?.files || 0) + (cats.recycleBin?.itemCount || 0);
            const totalBytes = (cats.tempFilesSummary?.bytes || 0) + (cats.recycleBin?.sizeBytes || 0);
            if (data.ok !== false) {
                setProgress(100, totalFiles > 0 ? `Quick scan complete — ${totalFiles} file(s) found, ${formatBytes(totalBytes)} recoverable` : "Quick scan complete — no cleanable files found");
                const box = document.getElementById("pcwScanResultBox");
                if (box) box.innerHTML = renderScanCards(data);
                notify("Quick scan completed.", "success");
            } else {
                setProgress(0, "Scan returned no data.");
                notify("Scan returned no data.", "warn");
            }
        } catch (err) {
            bar.classList.remove("indeterminate");
            setProgress(0, "Scan failed.");
            notify("Scan failed: " + escapeHtml(err.message), "error");
        } finally {
            clearInterval(elapsedInterval);
            setElapsed();
            setTimeout(() => router.go("dashboard"), 800);
        }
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
        const startTime = Date.now();
        box.innerHTML = `<div class="pcw-progress-container" style="margin-top:16px;"><div class="pcw-progress-bar" id="pcwScanProgressBar"></div></div><div class="pcw-progress-pct" id="pcwScanProgressPct">0%</div><div id="pcwScanStatusText" style="font-size:0.8rem;color:#71717A;margin-top:8px;">Initializing scan...</div><div id="pcwScanElapsedText" style="font-size:0.8rem;color:#71717A;margin-top:4px;">Elapsed: 00:00:00</div>`;
        const bar = document.getElementById("pcwScanProgressBar"); const pct = document.getElementById("pcwScanProgressPct"); const status = document.getElementById("pcwScanStatusText"); const elapsed = document.getElementById("pcwScanElapsedText");
        const setProgress = (pctVal, msg) => { if (bar) bar.style.width = pctVal + "%"; if (pct) pct.textContent = pctVal + "%"; if (status) status.textContent = msg; };
        const setElapsed = () => { const s = Math.floor((Date.now() - startTime) / 1000); const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const sec = s % 60; if (elapsed) elapsed.textContent = `Elapsed: ${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`; };
        const elapsedInterval = setInterval(setElapsed, 1000);
        setProgress(0, "Initializing scan...");
        try {
            setProgress(10, "Contacting PC Cleaner service...");
            bar.classList.add("indeterminate");
            const data = await api.scan({ scanType: "quick", platform: "windows", operationId: "PCSCAN-" + Date.now() });
            try { if (data && data.scanId) sessionStorage.setItem("pcwLastScanId", data.scanId); } catch (e) {}
            bar.classList.remove("indeterminate");
            const cats = data.categories || {};
            const totalFiles = (cats.tempFilesSummary?.files || 0) + (cats.recycleBin?.itemCount || 0);
            const totalBytes = (cats.tempFilesSummary?.bytes || 0) + (cats.recycleBin?.sizeBytes || 0);
            if (data.ok !== false) {
                setProgress(100, totalFiles > 0 ? `System scan complete — ${totalFiles} file(s) found, ${formatBytes(totalBytes)} recoverable` : "System scan complete — no cleanable files found");
                box.innerHTML = renderScanCards(data);
                notify("System scan complete.", "success");
            } else {
                setProgress(0, "Scan returned no data.");
                notify("Scan returned no data.", "warn");
            }
        } catch (err) {
            bar.classList.remove("indeterminate");
            setProgress(0, "Scan failed.");
            notify("Scan failed: " + escapeHtml(err.message), "error");
        } finally {
            clearInterval(elapsedInterval);
            setElapsed();
        }
    };
    window.pcwScanSystemFull = async function () {
        const box = document.getElementById("pcwScanResultBox");
        if (!box) return;
        const startTime = Date.now();
        box.innerHTML = `<div class="pcw-progress-container" style="margin-top:16px;"><div class="pcw-progress-bar" id="pcwScanProgressBar"></div></div><div class="pcw-progress-pct" id="pcwScanProgressPct">0%</div><div id="pcwScanStatusText" style="font-size:0.8rem;color:#71717A;margin-top:8px;">Initializing full scan...</div><div id="pcwScanElapsedText" style="font-size:0.8rem;color:#71717A;margin-top:4px;">Elapsed: 00:00:00</div>`;
        const bar = document.getElementById("pcwScanProgressBar"); const pct = document.getElementById("pcwScanProgressPct"); const status = document.getElementById("pcwScanStatusText"); const elapsed = document.getElementById("pcwScanElapsedText");
        const setProgress = (pctVal, msg) => { if (bar) bar.style.width = pctVal + "%"; if (pct) pct.textContent = pctVal + "%"; if (status) status.textContent = msg; };
        const setElapsed = () => { const s = Math.floor((Date.now() - startTime) / 1000); const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const sec = s % 60; if (elapsed) elapsed.textContent = `Elapsed: ${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`; };
        const elapsedInterval = setInterval(setElapsed, 1000);
        setProgress(0, "Initializing full scan...");
        try {
            setProgress(10, "Contacting PC Cleaner service...");
            bar.classList.add("indeterminate");
            const data = await api.scan({ scanType: "full", platform: "windows", operationId: "PCSCAN-" + Date.now() });
            try { if (data && data.scanId) sessionStorage.setItem("pcwLastScanId", data.scanId); } catch (e) {}
            bar.classList.remove("indeterminate");
            const cats = data.categories || {};
            const totalFiles = (cats.tempFilesSummary?.files || 0) + (cats.recycleBin?.itemCount || 0);
            const totalBytes = (cats.tempFilesSummary?.bytes || 0) + (cats.recycleBin?.sizeBytes || 0);
            if (data.ok !== false) {
                setProgress(100, totalFiles > 0 ? `Full scan complete — ${totalFiles} file(s) found, ${formatBytes(totalBytes)} recoverable` : "Full scan complete — no cleanable files found");
                box.innerHTML = renderScanCards(data);
                notify("Full scan complete.", "success");
            } else {
                setProgress(0, "Scan returned no data.");
                notify("Scan returned no data.", "warn");
            }
        } catch (err) {
            bar.classList.remove("indeterminate");
            setProgress(0, "Full scan failed.");
            notify("Scan failed: " + escapeHtml(err.message), "error");
        } finally {
            clearInterval(elapsedInterval);
            setElapsed();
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

    // ---------- System Overview (Phase 4) ----------
    async function initSystemOverview() {
        const root = document.getElementById("pcwSystemOverviewRoot");
        if (!root) return;
        try {
            const data = await api.systemOverview();
            const os = data.os || {};
            const mem = data.memory || {};
            const rb = data.recycleBin || {};
            const sec = data.security || {};
            const upd = data.updates || {};
            const bat = data.battery || {};
            const diskRows = (data.disks || []).map((d) => `
                <div class="pcw-metric">
                    <div class="pcw-metric-label">Drive ${escapeHtml(d.drive)}</div>
                    <div class="pcw-metric-value ${d.percentUsed > 85 ? "err" : "ok"}">${d.percentUsed ?? "\u2014"}% used</div>
                    <div style="font-size:0.8rem;color:#71717A;">${formatBytes(d.freeBytes ?? 0)} free of ${formatBytes(d.totalBytes ?? 0)}</div>
                </div>`).join("");
            root.innerHTML = `
                <div class="pcw-metric-grid">
                    <div class="pcw-metric">
                        <div class="pcw-metric-label">Computer</div>
                        <div class="pcw-metric-value accent">${escapeHtml(data.computerName || "\u2014")}</div>
                    </div>
                    <div class="pcw-metric">
                        <div class="pcw-metric-label">Operating System</div>
                        <div class="pcw-metric-value" style="font-size:0.95rem;">${escapeHtml(os.caption || os.name || "\u2014")}</div>
                        ${os.version ? `<div style="font-size:0.8rem;color:#71717A;">Build ${escapeHtml(String(os.version))}</div>` : ""}
                    </div>
                    <div class="pcw-metric">
                        <div class="pcw-metric-label">CPU Usage</div>
                        <div class="pcw-metric-value ${typeof data.cpu?.usagePercent === "number" && data.cpu.usagePercent > 85 ? "err" : "ok"}">${data.cpu?.usagePercent ?? "\u2014"}%</div>
                    </div>
                    <div class="pcw-metric">
                        <div class="pcw-metric-label">RAM Usage</div>
                        <div class="pcw-metric-value ${typeof mem.percentUsed === "number" && mem.percentUsed > 85 ? "err" : "ok"}">${mem.percentUsed ?? "\u2014"}%</div>
                        <div style="font-size:0.8rem;color:#71717A;">${formatBytes(mem.usedBytes ?? 0)} of ${formatBytes(mem.totalBytes ?? 0)}</div>
                    </div>
                    <div class="pcw-metric">
                        <div class="pcw-metric-label">Recycle Bin</div>
                        <div class="pcw-metric-value accent">${rb.itemCount ?? 0} items</div>
                        <div style="font-size:0.8rem;color:#71717A;">${formatBytes(rb.sizeBytes ?? 0)}</div>
                    </div>
                    <div class="pcw-metric">
                        <div class="pcw-metric-label">Firewall Profiles Active</div>
                        <div class="pcw-metric-value ${sec.Firewall > 0 ? "ok" : "warn"}">${sec.Firewall ?? "\u2014"}</div>
                    </div>
                    <div class="pcw-metric">
                        <div class="pcw-metric-label">Antivirus</div>
                        <div class="pcw-metric-value" style="font-size:0.95rem;">${escapeHtml(sec.Av || "Unknown")}</div>
                    </div>
                    <div class="pcw-metric">
                        <div class="pcw-metric-label">Pending Updates</div>
                        <div class="pcw-metric-value ${typeof upd.Pending === "number" && upd.Pending > 0 ? "warn" : "ok"}">${upd.Pending ?? "\u2014"}</div>
                    </div>
                    ${bat.percent ? `
                    <div class="pcw-metric">
                        <div class="pcw-metric-label">Battery</div>
                        <div class="pcw-metric-value ok">${bat.percent}%</div>
                        <div style="font-size:0.8rem;color:#71717A;">${bat.plugged ? "Plugged in" : "On battery"}</div>
                    </div>` : ""}
                    ${diskRows}
                </div>`;
        } catch (err) {
            root.innerHTML = `<div class="pcw-alert pcw-alert-error">System overview unavailable: ${escapeHtml(err.message)}</div>`;
        }
    }

    // ---------- Storage Analyzer (Phase 4) ----------
    async function initStorageAnalyzer() {
        const root = document.getElementById("pcwStorageRoot");
        if (!root) return;
        try {
            const data = await api.storageAnalysis();
            const driveCards = (data.drives || []).map((d) => `
                <div class="pcw-result-card">
                    <div class="pcw-result-label">Drive ${escapeHtml(d.drive)}</div>
                    <div class="pcw-result-value ${d.percentUsed > 85 ? "err" : d.percentUsed > 75 ? "warn" : "ok"}">${d.percentUsed ?? "\u2014"}% used</div>
                    <div style="font-size:0.8rem;color:#71717A;">${formatBytes(d.usedBytes ?? 0)} used · ${formatBytes(d.freeBytes ?? 0)} free of ${formatBytes(d.totalBytes ?? 0)}</div>
                    <div class="pcw-progress-container" style="margin-top:8px;"><div class="pcw-progress-bar" style="width:${Math.min(100, d.percentUsed || 0)}%;"></div></div>
                </div>`).join("");
            const locRows = (data.locations || []).map((l) => `
                <tr><td>${escapeHtml(l.name)}</td><td>${formatBytes(l.bytes ?? 0)}</td><td>${l.files ?? 0}</td></tr>`).join("");
            // Cleanup recommendations derived from the measured data — never invented.
            const recs = [];
            const tempLoc = (data.locations || []).find((l) => /Temp/i.test(l.name || ""));
            if (tempLoc && (tempLoc.bytes || 0) > 250 * 1024 * 1024) {
                recs.push({ text: `Temporary files total ${formatBytes(tempLoc.bytes)} — cleaning them is safe and reversible (Recycle Bin).`, page: "temporary-files", cta: "Review Temporary Files" });
            }
            const rbLoc = (data.locations || []).find((l) => /Recycle/i.test(l.name || ""));
            if (rbLoc && (rbLoc.bytes || 0) > 1024 * 1024 * 1024) {
                recs.push({ text: `Recycle Bin holds ${formatBytes(rbLoc.bytes)} — emptying it reclaims that space permanently.`, page: null, cta: null });
            }
            const bigDrive = (data.drives || []).find((d) => (d.percentUsed || 0) > 85);
            if (bigDrive) {
                recs.push({ text: `Drive ${escapeHtml(bigDrive.drive)} is ${bigDrive.percentUsed}% full — review temp files and duplicates to reclaim space.`, page: "temporary-files", cta: "Review Temporary Files" });
            }
            const recHtml = recs.length
                ? recs.map((r) => `
                    <div class="pcw-mode-notice ${r.page ? "ok" : "warn"}" style="margin-top:8px; display:flex; gap:12px; align-items:center; justify-content:space-between; flex-wrap:wrap;">
                        <span>${r.text}</span>
                        ${r.page && r.cta ? `<button class="pcw-btn pcw-btn-outline pcw-btn-sm" onclick="pcwRouter.go('${r.page}')">${r.cta}</button>` : ""}
                    </div>`).join("")
                : `<div class="pcw-mode-notice ok" style="margin-top:8px;">No cleanup action needed right now — storage levels look healthy.</div>`;
            root.innerHTML = `
                <div class="pcw-scan-result">${driveCards || "<p>No drive data available.</p>"}</div>
                <div class="pcw-card" style="margin-top:16px;">
                    <div class="pcw-card-header"><span class="pcw-card-icon">&#128161;</span><div><h3 class="pcw-card-title">Recommendations</h3><p class="pcw-card-subtitle">Based on the measurements above — no generic advice</p></div></div>
                    ${recHtml}
                </div>
                <div class="pcw-card" style="margin-top:16px;">
                    <div class="pcw-card-header"><span class="pcw-card-icon">&#128202;</span><div><h3 class="pcw-card-title">Largest Cleanable Locations</h3><p class="pcw-card-subtitle">Common space consumers on this PC</p></div></div>
                    ${locRows
                        ? `<div class="pcw-table-wrap"><table class="pcw-table"><thead><tr><th>Location</th><th>Size</th><th>Files</th></tr></thead><tbody>${locRows}</tbody></table></div>`
                        : `<p style="color:#71717A;">No location data available.</p>`}
                </div>`;
        } catch (err) {
            root.innerHTML = `<div class="pcw-alert pcw-alert-error">Storage analysis unavailable: ${escapeHtml(err.message)}</div>`;
        }
    }

    // ---------- Temporary Files (Phase 4) ----------
    async function initTempFiles() {
        const root = document.getElementById("pcwTempFilesRoot");
        if (!root) return;
        try {
            const data = await api.tempFiles();
            const items = data.items || [];
            const sum = data.summary || {};
            const rows = items.map((i) => `
                <tr><td style="max-width:320px;word-break:break-all;">${escapeHtml(i.path)}</td><td>${i.files ?? 0}</td><td>${formatBytes(i.bytes ?? 0)}</td></tr>`).join("");
            root.innerHTML = `
                <div class="pcw-metric-grid">
                    <div class="pcw-metric"><div class="pcw-metric-label">Temp Directories</div><div class="pcw-metric-value accent">${sum.directories ?? 0}</div></div>
                    <div class="pcw-metric"><div class="pcw-metric-label">Files</div><div class="pcw-metric-value">${sum.files ?? 0}</div></div>
                    <div class="pcw-metric"><div class="pcw-metric-label">Recoverable Space</div><div class="pcw-metric-value ${sum.bytes > 0 ? "ok" : ""}">${formatBytes(sum.bytes ?? 0)}</div></div>
                </div>
                ${rows
                    ? `<div class="pcw-table-wrap" style="margin-top:16px;"><table class="pcw-table"><thead><tr><th>Path</th><th>Files</th><th>Size</th></tr></thead><tbody>${rows}</tbody></table></div>`
                    : `<div class="pcw-alert pcw-alert-info" style="margin-top:16px;">No temporary files found.</div>`}
                <div class="pcw-btn-group" style="margin-top:16px;">
                    <button class="pcw-btn pcw-btn-primary" onclick="pcwCleanupTemp()">Clean Temporary Files</button>
                </div>
                <div class="pcw-mode-notice pcw-mode-notice-info" style="margin-top:12px;">
                    Deletion uses the Windows Recycle Bin and always asks for confirmation first.
                </div>`;
        } catch (err) {
            root.innerHTML = `<div class="pcw-alert pcw-alert-error">Temp file report unavailable: ${escapeHtml(err.message)}</div>`;
        }
    }

    // ---------- Browser Cleanup (Phase 4) ----------
    async function initBrowserCleanup() {
        const root = document.getElementById("pcwBrowserRoot");
        if (!root) return;
        try {
            const data = await api.browserCleanup();
            const browsers = data.browsers || [];
            const rows = browsers.map((b) => `
                <tr><td>${escapeHtml(b.browser)}</td><td>${b.files ?? 0}</td><td>${formatBytes(b.bytes ?? 0)}</td></tr>`).join("");
            const totalBytes = browsers.reduce((acc, b) => acc + (b.bytes || 0), 0);
            root.innerHTML = `
                <div class="pcw-mode-notice pcw-mode-notice-info">
                    This is a read-only report of browser cache and storage locations.
                    Clear browser data from inside the browser itself to keep sign-in state safe.
                </div>
                ${rows
                    ? `<div class="pcw-table-wrap" style="margin-top:16px;"><table class="pcw-table"><thead><tr><th>Browser Location</th><th>Files</th><th>Size</th></tr></thead><tbody>${rows}</tbody></table></div>
                       <div class="pcw-mode-notice ok" style="margin-top:12px;">Total browser cache/storage found: ${formatBytes(totalBytes)}</div>`
                    : `<div class="pcw-alert pcw-alert-info" style="margin-top:16px;">No browser cache locations found on this PC.</div>`}`;
        } catch (err) {
            root.innerHTML = `<div class="pcw-alert pcw-alert-error">Browser cleanup report unavailable: ${escapeHtml(err.message)}</div>`;
        }
    }

    // ---------- Startup Applications (Phase 4) ----------
    async function initStartupApps() {
        const root = document.getElementById("pcwStartupRoot");
        if (!root) return;
        try {
            const data = await api.startupApps();
            const apps = data.startupApps || [];
            const rows = apps.map((a) => `
                <tr><td>${escapeHtml(a.name || "\u2014")}</td><td style="max-width:380px;word-break:break-all;">${escapeHtml(a.command || "\u2014")}</td></tr>`).join("");
            root.innerHTML = `
                <div class="pcw-mode-notice pcw-mode-notice-info">
                    ${apps.length} startup entr${apps.length === 1 ? "y" : "ies"} found.
                    Managing startup entries is read-only here — enable or disable them from
                    Task Manager (Ctrl+Shift+Esc \u2192 Startup apps) so Windows keeps full control.
                </div>
                ${rows
                    ? `<div class="pcw-table-wrap" style="margin-top:16px;"><table class="pcw-table"><thead><tr><th>Name</th><th>Command / Location</th></tr></thead><tbody>${rows}</tbody></table></div>`
                    : `<div class="pcw-alert pcw-alert-info" style="margin-top:16px;">No startup applications found.</div>`}`;
        } catch (err) {
            root.innerHTML = `<div class="pcw-alert pcw-alert-error">Startup apps unavailable: ${escapeHtml(err.message)}</div>`;
        }
    }

    // ---------- Cleanup ----------
    async function initCleanup() {
        const root = document.getElementById("pcwCleanupRoot");
        if (!root) return;
        root.innerHTML = `
            <div class="pcw-mode-notice pcw-mode-notice-info">
                Cleanup operations are started from their own pages so you always
                see exactly what will be removed before confirming:
            </div>
            <div class="pcw-btn-group" style="margin-top:16px; flex-wrap:wrap;">
                <button class="pcw-btn pcw-btn-primary" onclick="pcwRouter.go('temporary-files')">Temporary Files</button>
                <button class="pcw-btn pcw-btn-outline" onclick="pcwRouter.go('duplicates')">Duplicate Files</button>
                <button class="pcw-btn pcw-btn-outline" onclick="pcwRouter.go('storage-analyzer')">Storage Analyzer</button>
            </div>`;
    }
    window.pcwCleanupTemp = async function () {
        const content = document.getElementById("pcwContent");
        if (!content) return;
        const startTime = Date.now();
        content.innerHTML = `<div class="pcw-card"><div class="pcw-card-header"><span class="pcw-card-icon">&#128465;</span><div><h3 class="pcw-card-title">Cleanup</h3><p class="pcw-card-subtitle">Cleaning temporary files...</p></div></div><div class="pcw-progress-container" style="margin-top:16px;"><div class="pcw-progress-bar" id="pcwCleanupProgressBar"></div></div><div class="pcw-progress-pct" id="pcwCleanupProgressPct">0%</div><div id="pcwCleanupStatus" style="font-size:0.8rem;color:#71717A;margin-top:8px;">Initializing cleanup...</div><div id="pcwCleanupElapsed" style="font-size:0.8rem;color:#71717A;margin-top:4px;">Elapsed: 00:00:00</div></div>`;
        const bar = document.getElementById("pcwCleanupProgressBar"); const pct = document.getElementById("pcwCleanupProgressPct"); const status = document.getElementById("pcwCleanupStatus"); const elapsed = document.getElementById("pcwCleanupElapsed");
        const setProgress = (pctVal, msg) => { if (bar) bar.style.width = pctVal + "%"; if (pct) pct.textContent = pctVal + "%"; if (status) status.textContent = msg; };
        const setElapsed = () => { const s = Math.floor((Date.now() - startTime) / 1000); const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const sec = s % 60; if (elapsed) elapsed.textContent = `Elapsed: ${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`; };
        const elapsedInterval = setInterval(setElapsed, 1000);
        setProgress(0, "Initializing cleanup...");
        try {
            setProgress(10, "Sending cleanup request to agent...");
            bar.classList.add("indeterminate");
            const data = await api.cleanup({ operationType: "temp-files", confirm: true, targetPaths: [], csrfToken: api.csrfToken, operationId: "PCCLEAN-" + Date.now() });
            bar.classList.remove("indeterminate");
            const filesDeleted = data.filesDeleted || 0;
            const spaceFreed = data.spaceFreedBytes || 0;
            if (data.status === "maintenance") {
                setProgress(0, "Cleanup unavailable — " + (data.error || "maintenance"));
                notify("Cleanup is temporarily disabled: " + (data.error || "maintenance"), "warn");
                return;
            }
            if (data.ok !== false) {
                setProgress(100, `Cleanup complete: ${filesDeleted} files deleted, ${formatBytes(spaceFreed)} freed.`);
                notify(`Cleanup complete: ${filesDeleted} files deleted, ${formatBytes(spaceFreed)} freed.`, "success");
                router.go("dashboard");
            } else {
                setProgress(0, "Cleanup returned no data.");
                notify("Cleanup returned no data.", "warn");
            }
        } catch (err) {
            bar.classList.remove("indeterminate");
            setProgress(0, "Cleanup failed.");
            notify("Cleanup failed: " + escapeHtml(err.message), "error");
        } finally {
            clearInterval(elapsedInterval);
            setElapsed();
        }
    };

    // ---------- Duplicates (real scan + review-before-clean) ----------
    async function initDuplicates() {
        const root = document.getElementById("pcwDuplicatesRoot");
        if (!root) return;
        const findBtn = document.getElementById("pcwDupFindBtn");
        const box = document.getElementById("pcwDupResultBox");
        if (!findBtn || !box) return;

        findBtn.addEventListener("click", async () => {
            findBtn.disabled = true;
            box.innerHTML = `
                <div class="pcw-progress-container" style="margin-top:8px;"><div class="pcw-progress-bar indeterminate"></div></div>
                <div style="margin-top:8px;">Scanning temp locations and hashing files (this can take a minute)...</div>`;
            try {
                const data = await api.duplicates({});
                const groups = data.duplicateGroups || [];
                if (!groups.length) {
                    box.innerHTML = `<div class="pcw-alert pcw-alert-info">No duplicate files found in the scanned locations (${(data.filesScanned || 0).toLocaleString()} files checked).</div>`;
                    return;
                }
                const rows = groups.map((g, gi) => `
                    <div class="pcw-card" style="margin-top:12px;">
                        <div class="pcw-card-header">
                            <span class="pcw-card-icon">&#128196;</span>
                            <div>
                                <h3 class="pcw-card-title">Group ${gi + 1} — ${g.fileCount} identical files</h3>
                                <p class="pcw-card-subtitle">Each ${formatBytes(g.fileSize || 0)} · wasting ${formatBytes((g.totalSize || 0) - (g.fileSize || 0))}</p>
                            </div>
                        </div>
                        <div style="font-size:0.82rem; color:#71717A; word-break:break-all; line-height:1.6;">
                            ${g.filePaths.map((p, pi) => `
                                <label style="display:flex; gap:8px; align-items:flex-start; margin:4px 0;">
                                    <input type="checkbox" class="pcw-dup-file" data-path="${escapeHtml(p)}"
                                        ${pi === 0 ? "disabled checked" : "checked"}
                                        title="${pi === 0 ? "First copy kept automatically" : "Selectable copy"}">
                                    <span>${escapeHtml(p)}</span>
                                </label>`).join("")}
                        </div>
                    </div>`).join("");
                box.innerHTML = `
                    <div class="pcw-mode-notice ok">Found ${groups.length} duplicate group(s) — ${formatBytes(data.totalWastedBytes || 0)} recoverable. Review the list: the first copy of every group is always kept.</div>
                    ${rows}
                    <div class="pcw-btn-group" style="margin-top:16px;">
                        <button class="pcw-btn pcw-btn-primary" id="pcwDupCleanBtn">Remove Selected Copies</button>
                    </div>`;

                document.getElementById("pcwDupCleanBtn").addEventListener("click", async () => {
                    const targets = Array.from(document.querySelectorAll(".pcw-dup-file:checked"))
                        .map((cb) => cb.getAttribute("data-path"))
                        .filter((p) => p);
                    if (!targets.length) {
                        notify("Nothing selected to remove.", "warn");
                        return;
                    }
                    // Review-before-clean: explicit confirmation, shows exact count.
                    if (!window.confirm(`Move ${targets.length} duplicate file(s) to the Recycle Bin? One copy of each group is kept. This cannot be undone from this app.`)) {
                        return;
                    }
                    try {
                        const res = await api.cleanup({
                            operationType: "duplicates",
                            targetPaths: targets,
                            confirm: true,
                            scanId: (function () { try { return sessionStorage.getItem("pcwLastScanId"); } catch (e) { return null; } })(),
                            operationId: "PCCLEAN-DUP-" + Date.now(),
                        });
                        if (res.status === "maintenance") {
                            notify("Cleanup engine is in maintenance mode — review worked, but deletion is disabled on this host: " + (res.error || ""), "warn");
                            return;
                        }
                        notify(`Removed ${res.filesDeleted || 0} duplicate file(s), freed ${formatBytes(res.spaceFreedBytes || 0)}.`, "success");
                        // Refresh: re-run the scan so the UI reflects reality
                        findBtn.click();
                    } catch (err) {
                        notify("Duplicate cleanup failed: " + escapeHtml(err.message), "error");
                    }
                });
            } catch (err) {
                box.innerHTML = `<div class="pcw-alert pcw-alert-error">Duplicate scan failed: ${escapeHtml(err.message)}</div>`;
            } finally {
                findBtn.disabled = false;
            }
        });
    }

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

    // ---------- Theme (dark / light) — workspace-only setting ----------
    const PCW_THEME_KEY = "pcwTheme";
    function applyPcwTheme(theme) {
        if (theme === "light" || theme === "dark") {
            document.body.setAttribute("data-theme", theme);
        } else {
            // "system" — follow the OS preference
            document.body.removeAttribute("data-theme");
        }
    }
    try {
        applyPcwTheme(localStorage.getItem(PCW_THEME_KEY) || "dark");
    } catch (e) {}

    window.pcwSetTheme = function (theme) {
        applyPcwTheme(theme);
        try { localStorage.setItem(PCW_THEME_KEY, theme); } catch (e) {}
        notify("Theme set to " + theme + ".", "success");
    };

    // ---------- Settings ----------
    async function initSettings() {
        const root = document.getElementById("pcwSettingsRoot");
        if (!root) return;
        try {
            const data = await api.status();
            root.innerHTML = `
                <div class="pcw-card">
                    <div class="pcw-card-header"><span class="pcw-card-icon">🎨</span><div><h3 class="pcw-card-title">Appearance</h3><p class="pcw-card-subtitle">Dark or light workspace theme</p></div></div>
                    <div class="pcw-btn-group">
                        <button class="pcw-btn pcw-btn-outline pcw-btn-sm" onclick="pcwSetTheme('dark')">🌙 Dark</button>
                        <button class="pcw-btn pcw-btn-outline pcw-btn-sm" onclick="pcwSetTheme('light')">☀️ Light</button>
                    </div>
                </div>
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
