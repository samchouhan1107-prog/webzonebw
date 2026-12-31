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
    completedSteps: 0,                  // step counter (separate from percent)
    percent: 0,
    resolved: false,
    resolveFn: null,                    // set by promise executor (closure)
    promise: null,
    minDisplayMs: 600,
    startTime: null,
    agentConnected: null,

    init() {
        if (!this.promise) {
            this.promise = new Promise((res) => { this.resolveFn = res; });
        }
        return this;
    },

    update(value, message) {
        this.percent = Math.min(Math.max(value, 0), 100);
        if (this.bar) this.bar.style.width = this.percent + "%";
        if (this.pct) this.pct.textContent = this.percent + "%";
        if (message && this.text) this.text.textContent = message;
    },

    step(label) {
        this.completedSteps++;
        const pct = Math.round((this.completedSteps / this.totalSteps) * 100);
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
        if (this.resolveFn) this.resolveFn();
        await this.hide();
    }
};

// Start at 0% immediately
pcwLoading.init();
pcwLoading.update(0, "Initializing PC Cleaner");
pcwLoading.startTime = Date.now();

// Safety timeout: never stay on loading screen longer than 10 seconds
setTimeout(() => {
    if (!pcwLoading.resolved) {
        console.warn("[PC Cleaner] Loading timeout — forcing completion.");
        pcwLoading.complete();
    }
}, 10000);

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
                renderDashboard().catch((err) => {
                    console.error("[PC Cleaner] renderDashboard error:", err);
                    pcwLoading.complete();
                });
                break;
            case "platform-center": initPlatformCenter(); break;
            case "system-overview": initSystemOverview(); break;
            case "storage-analyzer": initStorageAnalyzer(); break;
            case "temporary-files": initTempFiles(); break;
            case "browser-cleanup": initBrowserCleanup(); break;
            case "startup-apps": initStartupApps(); break;
            case "large-files": initLargeFiles(); break;
            case "downloads-cleaner": initDownloadsCleaner(); break;
            case "deep-clean": initDeepClean(); break;
            case "registry-fixer": initRegistryFixer(); break;
            case "scan-system": initScanSystem(); break;
            case "cleanup": initCleanup(); break;
            case "duplicates": initDuplicates(); break;
            case "history": initHistory(); break;
            case "settings": initSettings(); break;
            default: break;
        }
        // Complete loading for non-dashboard pages (dashboard handles it internally)
        if (page !== "dashboard") {
            pcwLoading.complete();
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

    // ---------- Browser Sandbox helpers (honest offline mode — never fakes OS data) ----------
    const PCW_BROWSER_HISTORY_KEY = "pcwBrowserHistory";

    function getBrowserHistory() {
        try {
            const parsed = JSON.parse(localStorage.getItem(PCW_BROWSER_HISTORY_KEY) || "[]");
            return Array.isArray(parsed) ? parsed : [];
        } catch (e) {
            return [];
        }
    }

    function recordBrowserHistory(entry) {
        try {
            const history = getBrowserHistory();
            history.unshift({
                id: "WEB-" + Date.now(),
                timestamp: new Date().toISOString(),
                ...entry,
            });
            localStorage.setItem(PCW_BROWSER_HISTORY_KEY, JSON.stringify(history.slice(0, 30)));
        } catch (e) {}
    }

    function isAgentError(data) {
        return !data || data.success === false;
    }

    function renderAgentRequiredBanner(featureName, extraNote) {
        return `
            <div class="pcw-mode-notice warn" style="margin-bottom:16px; flex-direction:column; gap:6px;">
                <div><strong>Agent not connected — browser-only preview</strong></div>
                <div>Browser JavaScript cannot read or delete Windows system files, drives, startup registry keys, or Downloads folders. <strong>${escapeHtml(featureName)}</strong> requires the permissioned local companion agent (<code>pc-cleaner/agent/local_server.py</code>) running on <code>127.0.0.1</code> with your session token.</div>
                ${extraNote ? `<div style="font-size:0.84rem; opacity:0.9;">${extraNote}</div>` : ""}
            </div>`;
    }

    async function inspectBrowserStorage() {
        let localKeys = [];
        let localBytes = 0;
        let cleanableKeys = [];
        let cleanableBytes = 0;
        try {
            for (let i = 0; i < localStorage.length; i++) {
                const k = localStorage.key(i);
                if (!k) continue;
                const val = localStorage.getItem(k) || "";
                const bytes = (k.length + val.length) * 2;
                localKeys.push({ key: k, bytes });
                localBytes += bytes;
                if (k.startsWith("wzbw_") || k.startsWith("webzonebw_") || k.startsWith("pc-cleaner_")) {
                    cleanableKeys.push({ key: k, bytes });
                    cleanableBytes += bytes;
                }
            }
        } catch (e) {}

        let sessionCount = 0;
        let sessionBytes = 0;
        try {
            sessionCount = sessionStorage.length;
            for (let i = 0; i < sessionStorage.length; i++) {
                const k = sessionStorage.key(i);
                if (!k) continue;
                sessionBytes += (k.length + (sessionStorage.getItem(k) || "").length) * 2;
            }
        } catch (e) {}

        let cacheNames = [];
        if ("caches" in window && typeof window.caches.keys === "function") {
            try { cacheNames = await window.caches.keys(); } catch (e) {}
        }

        let quota = null;
        if (navigator.storage && typeof navigator.storage.estimate === "function") {
            try { quota = await navigator.storage.estimate(); } catch (e) {}
        }

        return {
            localCount: localKeys.length,
            localBytes,
            cleanableKeys,
            cleanableBytes,
            sessionCount,
            sessionBytes,
            cacheNames,
            quotaUsage: quota?.usage ?? null,
            quotaLimit: quota?.quota ?? null,
        };
    }

    // ---------- Dashboard ----------
    async function renderDashboard() {
        let data = {};
        let diag = null;
        try {
            data = await api.status();
            // Report actual agent connection state to loading screen
            window.pcwLoadingAgent(data.agentConnected === true);
        } catch (err) {
            window.pcwLoadingAgent(null);
        }

        const connected = data.agentConnected === true;
        if (connected) {
            try {
                diag = await api.healthDiagnostic();
            } catch (err) {
                diag = { agent: "error", api: [err.message], cpu: { available: false }, ram: { available: false }, disk: { available: false }, auth: { tokenPresent: false }, cleanup: { enabled: false } };
            }
        }

        try {
            const platform = connected ? (data.platform || "windows") : "browser";
            const health = connected ? (data.health || null) : null;

            const container = document.getElementById("pcwDashboardRoot");
            if (!container) return;

            let healthCards = "";
            if (connected) {
                const cpuPct = health?.cpu?.usagePercent ?? "\u2014";
                const memPct = health?.memory?.percentUsed ?? "\u2014";
                const cpuClass = typeof cpuPct === "number" && cpuPct > 85 ? "err" : "ok";
                const memClass = typeof memPct === "number" && memPct > 85 ? "err" : "ok";
                healthCards = `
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
            } else {
                const store = await inspectBrowserStorage();
                const quotaPct = store.quotaUsage !== null && store.quotaLimit ? Math.round((store.quotaUsage / store.quotaLimit) * 100) : null;
                healthCards = `
                <div class="pcw-metric-grid" style="margin-top:16px;">
                    <div class="pcw-metric">
                        <div class="pcw-metric-label">Origin LocalStorage</div>
                        <div class="pcw-metric-value accent">${formatBytes(store.localBytes)}</div>
                        <div style="font-size:0.8rem;color:#71717A;">${store.localCount} key(s) on this site</div>
                    </div>
                    <div class="pcw-metric">
                        <div class="pcw-metric-label">Cleanable Site Keys</div>
                        <div class="pcw-metric-value ${store.cleanableKeys.length ? "warn" : "ok"}">${store.cleanableKeys.length}</div>
                        <div style="font-size:0.8rem;color:#71717A;">${formatBytes(store.cleanableBytes)}</div>
                    </div>
                    <div class="pcw-metric">
                        <div class="pcw-metric-label">Browser Storage API</div>
                        <div class="pcw-metric-value ok">${store.quotaUsage !== null ? formatBytes(store.quotaUsage) : "N/A"}</div>
                        <div style="font-size:0.8rem;color:#71717A;">${quotaPct !== null ? `${quotaPct}% of ${formatBytes(store.quotaLimit)} origin quota` : "Estimate unavailable"}</div>
                    </div>
                    <div class="pcw-metric">
                        <div class="pcw-metric-label">Cache Buckets</div>
                        <div class="pcw-metric-value">${store.cacheNames.length}</div>
                        <div style="font-size:0.8rem;color:#71717A;">Same-origin Cache API</div>
                    </div>
                </div>`;
            }

            container.innerHTML = `
                <div class="pcw-section-header">
                    <div>
                        <div class="pcw-section-title">Status Overview</div>
                        <div class="pcw-section-sub">Live readings from ${connected ? "local desktop agent" : "preview-only (no OS file access)"}</div>
                    </div>
                    <div style="display:flex;gap:8px;">
                        <button class="pcw-btn pcw-btn-outline pcw-btn-sm" onclick="pcwRefreshStatus()">Refresh</button>
                    </div>
                </div>

                <div class="pcw-metric-grid">
                    <div class="pcw-metric">
                        <div class="pcw-metric-label">Environment</div>
                        <div class="pcw-metric-value accent">${escapeHtml(platform.toUpperCase())}</div>
                    </div>
                    <div class="pcw-metric">
                        <div class="pcw-metric-label">Desktop Agent</div>
                        <div class="pcw-metric-value ${connected ? "ok" : "warn"}">${connected ? "Connected" : "Offline"}</div>
                    </div>
                    <div class="pcw-metric">
                        <div class="pcw-metric-label">Access Scope</div>
                        <div class="pcw-metric-value ${connected ? "ok" : "warn"}">${connected ? "Native Local" : "Browser Only"}</div>
                    </div>
                    <div class="pcw-metric">
                        <div class="pcw-metric-label">Status</div>
                        <div class="pcw-metric-value ${connected ? "ok" : "warn"}">${connected ? "Ready" : "Preview Only"}</div>
                    </div>
                </div>

                ${healthCards}

                ${diag && diag.api && diag.api.length
                    ? `<div class="pcw-alert pcw-alert-warn" style="margin-top:12px;"><strong>Agent diagnostics:</strong> ${diag.api.map(escapeHtml).join("; ")}</div>`
                    : ""
                }

                <div class="pcw-section-header">
                    <div>
                        <div class="pcw-section-title">Quick Actions</div>
                        <div class="pcw-section-sub">Start a read-only scan before any cleanup</div>
                    </div>
                </div>

                ${connected
                    ? `<div class="pcw-mode-notice ok">Local PC Cleaner agent is connected on <code>127.0.0.1</code>. Run a read-only scan before reviewing any cleanup actions.</div>`
                    : renderAgentRequiredBanner("Windows System Cleanup", "You can still inspect real same-origin browser storage, run the Web Cleaner for WEBZONEBW site keys, view local cleanup history, and switch themes below.")}

                <div class="pcw-tools-grid" style="margin-top:12px;">
                    ${connected
                        ? `
                        <div class="pcw-tool-card" onclick="pcwScanQuick()">
                            <div class="pcw-tool-top"><span class="pcw-tool-icon">&#128269;</span><span class="pcw-tool-tag ok">Read-Only</span></div>
                            <h3 class="pcw-tool-name">Quick Scan</h3>
                            <p class="pcw-tool-desc">Fast scan of temp folders and cleanable locations.</p>
                        </div>
                        <div class="pcw-tool-card" onclick="pcwRouter.go('scan-system')">
                            <div class="pcw-tool-top"><span class="pcw-tool-icon">&#128421;</span><span class="pcw-tool-tag accent">System</span></div>
                            <h3 class="pcw-tool-name">Full System Scan</h3>
                            <p class="pcw-tool-desc">Detailed read-only scan across all locations.</p>
                        </div>
                        <div class="pcw-tool-card" onclick="pcwRouter.go('temporary-files')">
                            <div class="pcw-tool-top"><span class="pcw-tool-icon">&#128464;</span><span class="pcw-tool-tag accent">Cleanup</span></div>
                            <h3 class="pcw-tool-name">Temporary Files</h3>
                            <p class="pcw-tool-desc">Review and clean safe temp directories.</p>
                        </div>
                        <div class="pcw-tool-card" onclick="pcwRouter.go('duplicates')">
                            <div class="pcw-tool-top"><span class="pcw-tool-icon">&#128197;</span><span class="pcw-tool-tag warn">Storage</span></div>
                            <h3 class="pcw-tool-name">Duplicate Files</h3>
                            <p class="pcw-tool-desc">Find identical files and reclaim space.</p>
                        </div>`
                        : `
                        <div class="pcw-tool-card" onclick="pcwScanWeb()">
                            <div class="pcw-tool-top"><span class="pcw-tool-icon">&#127760;</span><span class="pcw-tool-tag accent">Browser</span></div>
                            <h3 class="pcw-tool-name">Inspect Browser Storage</h3>
                            <p class="pcw-tool-desc">Review WEBZONEBW site keys and cache buckets.</p>
                        </div>
                        <div class="pcw-tool-card" onclick="pcwRouter.go('browser-cleanup')">
                            <div class="pcw-tool-top"><span class="pcw-tool-icon">&#127760;</span><span class="pcw-tool-tag accent">Browser</span></div>
                            <h3 class="pcw-tool-name">Browser Cleanup</h3>
                            <p class="pcw-tool-desc">Report on browser cache and storage.</p>
                        </div>
                        <div class="pcw-tool-card" onclick="pcwRouter.go('history')">
                            <div class="pcw-tool-top"><span class="pcw-tool-icon">&#128198;</span><span class="pcw-tool-tag ok">Logs</span></div>
                            <h3 class="pcw-tool-name">Cleanup History</h3>
                            <p class="pcw-tool-desc">View previous scan and cleanup operations.</p>
                        </div>
                        <div class="pcw-tool-card" onclick="pcwRouter.go('settings')">
                            <div class="pcw-tool-top"><span class="pcw-tool-icon">&#9881;</span><span class="pcw-tool-tag ok">Settings</span></div>
                            <h3 class="pcw-tool-name">Settings</h3>
                            <p class="pcw-tool-desc">Theme, agent status, mobile pairing.</p>
                        </div>`
                    }
                </div>
            `;
            // Signal: dashboard rendered + app ready
            window.pcwLoadingStep("App ready");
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
        content.innerHTML = `<div class="pcw-card"><div class="pcw-card-header"><span class="pcw-card-icon">&#128269;</span><div><h3 class="pcw-card-title">Quick Scan</h3><p class="pcw-card-subtitle">Scanning system...</p></div></div><div class="pcw-progress-container"><div class="pcw-progress-bar" id="pcwQuickScanProgressBar"></div></div><div class="pcw-progress-pct" id="pcwQuickScanProgressPct">0%</div><div id="pcwScanStatus" style="font-size:0.8rem;color:#71717A;margin-top:8px;">Initializing scan...</div><div id="pcwScanElapsed" style="font-size:0.8rem;color:#71717A;margin-top:4px;">Elapsed: 00:00:00</div><div id="pcwQuickScanResultBox" style="margin-top:16px;"></div><div class="pcw-btn-group" style="margin-top:16px;"><button class="pcw-btn pcw-btn-outline pcw-btn-sm" onclick="pcwRouter.go('dashboard')">Back to Dashboard</button><button class="pcw-btn pcw-btn-primary pcw-btn-sm" onclick="pcwRouter.go('temporary-files')">Review Temporary Files</button></div></div>`;
        const bar = document.getElementById("pcwQuickScanProgressBar"); const pct = document.getElementById("pcwQuickScanProgressPct"); const status = document.getElementById("pcwScanStatus"); const elapsed = document.getElementById("pcwScanElapsed"); const box = document.getElementById("pcwQuickScanResultBox");
        const setProgress = (pctVal, msg) => { if (bar) bar.style.width = pctVal + "%"; if (pct) pct.textContent = pctVal + "%"; if (status) status.textContent = msg; };
        const setElapsed = () => { const s = Math.floor((Date.now() - startTime) / 1000); const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const sec = s % 60; if (elapsed) elapsed.textContent = `Elapsed: ${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`; };
        const elapsedInterval = setInterval(setElapsed, 1000);
        setProgress(0, "Initializing scan...");
        try {
            setProgress(10, "Contacting PC Cleaner service...");
            if (bar) bar.classList.add("indeterminate");
            const data = await api.scan({ scanType: "quick", platform: navigator.userAgent.includes("Windows") ? "windows" : "unknown", operationId: "PCSCAN-" + Date.now() });
            try { if (data && data.scanId) sessionStorage.setItem("pcwLastScanId", data.scanId); } catch (e) {}
            if (bar) bar.classList.remove("indeterminate");
            if (isAgentError(data)) {
                setProgress(0, "Local desktop agent not connected.");
                if (box) box.innerHTML = renderAgentRequiredBanner("Quick System Scan", escapeHtml(data.error || ""));
                return;
            }
            const cats = data.categories || {};
            const totalFiles = (cats.tempFilesSummary?.files || 0);
            const totalBytes = (cats.tempFilesSummary?.bytes || 0);
            setProgress(100, totalFiles > 0 ? `Quick scan complete — ${totalFiles} file(s) found, ${formatBytes(totalBytes)} recoverable` : "Quick scan complete — no cleanable files found");
            if (box) box.innerHTML = renderScanCards(data);
            notify("Quick scan completed.", "success");
        } catch (err) {
            if (bar) bar.classList.remove("indeterminate");
            setProgress(0, "Scan failed.");
            if (box) box.innerHTML = `<div class="pcw-alert pcw-alert-error">${escapeHtml(err.message)}</div>`;
            notify("Scan failed: " + escapeHtml(err.message), "error");
        } finally {
            clearInterval(elapsedInterval);
            setElapsed();
        }
    };
    window.pcwScanWeb = async function () {
        try {
            const store = await inspectBrowserStorage();
            recordBrowserHistory({
                operationType: "browser-storage-inspect",
                status: "completed",
                itemsAffected: store.localCount + store.sessionCount,
                bytesAffected: store.localBytes + store.sessionBytes,
                note: `Inspected ${store.localCount} localStorage key(s), ${store.sessionCount} sessionStorage key(s), ${store.cacheNames.length} cache bucket(s).`,
            });
            notify(`Inspection complete: ${store.localCount} localStorage key(s) (${formatBytes(store.localBytes)}), ${store.cleanableKeys.length} WebZoneBW temp key(s). Nothing was deleted.`, "info");
            if (router.current === "dashboard") {
                renderDashboard();
            } else if (router.current === "browser-cleanup") {
                initBrowserCleanup();
            } else if (router.current === "scan-system") {
                const box = document.getElementById("pcwScanResultBox");
                if (box) {
                    box.innerHTML = `
                        <div class="pcw-mode-notice ok" style="margin-top:12px;">Read-only browser storage scan complete (same origin only — Windows system files were not scanned).</div>
                        <div class="pcw-metric-grid" style="margin-top:12px;">
                            <div class="pcw-metric"><div class="pcw-metric-label">LocalStorage</div><div class="pcw-metric-value accent">${formatBytes(store.localBytes)}</div><div style="font-size:0.8rem;color:#71717A;">${store.localCount} key(s)</div></div>
                            <div class="pcw-metric"><div class="pcw-metric-label">SessionStorage</div><div class="pcw-metric-value">${formatBytes(store.sessionBytes)}</div><div style="font-size:0.8rem;color:#71717A;">${store.sessionCount} key(s)</div></div>
                            <div class="pcw-metric"><div class="pcw-metric-label">Cache API Buckets</div><div class="pcw-metric-value">${store.cacheNames.length}</div></div>
                            <div class="pcw-metric"><div class="pcw-metric-label">Cleanable Site Keys</div><div class="pcw-metric-value ${store.cleanableKeys.length ? "warn" : "ok"}">${store.cleanableKeys.length}</div><div style="font-size:0.8rem;color:#71717A;">${formatBytes(store.cleanableBytes)}</div></div>
                        </div>`;
                }
            }
        } catch (err) {
            notify("Browser storage inspection failed: " + escapeHtml(err.message), "error");
        }
    };
    window.pcwClearBrowserCache = async function () {
        const store = await inspectBrowserStorage();
        if (!store.cleanableKeys.length) {
            notify("No WebZoneBW temporary site keys found to clear.", "info");
            return;
        }
        if (!window.confirm(`Remove ${store.cleanableKeys.length} WebZoneBW temporary localStorage item(s) (~${formatBytes(store.cleanableBytes)}) from this browser? Theme preferences and ER Studio snapshots will NOT be deleted.`)) {
            return;
        }
        let removed = 0;
        let bytes = 0;
        store.cleanableKeys.forEach((entry) => {
            try {
                localStorage.removeItem(entry.key);
                removed++;
                bytes += entry.bytes;
            } catch (e) {}
        });
        recordBrowserHistory({
            operationType: "web-temp-keys-cleanup",
            status: "completed",
            itemsAffected: removed,
            bytesAffected: bytes,
            note: `Cleared ${removed} WebZoneBW-prefixed localStorage item(s).`,
        });
        notify(`Cleared ${removed} WebZoneBW localStorage item(s) (~${formatBytes(bytes)}).`, "success");
        if (router.current === "temporary-files") initTempFiles();
        if (router.current === "browser-cleanup") initBrowserCleanup();
        if (router.current === "dashboard") renderDashboard();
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
            if (isAgentError(data)) {
                setProgress(0, "Local desktop agent not connected.");
                box.innerHTML = renderAgentRequiredBanner("System Quick Scan", escapeHtml(data.error || ""));
                return;
            }
            const cats = data.categories || {};
            const totalFiles = (cats.tempFilesSummary?.files || 0);
            const totalBytes = (cats.tempFilesSummary?.bytes || 0);
            setProgress(100, totalFiles > 0 ? `System scan complete — ${totalFiles} file(s) found, ${formatBytes(totalBytes)} recoverable` : "System scan complete — no cleanable files found");
            box.innerHTML = renderScanCards(data);
            notify("System scan complete.", "success");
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
            if (isAgentError(data)) {
                setProgress(0, "Local desktop agent not connected.");
                box.innerHTML = renderAgentRequiredBanner("Full System Scan", escapeHtml(data.error || ""));
                return;
            }
            const cats = data.categories || {};
            const totalFiles = (cats.tempFilesSummary?.files || 0);
            const totalBytes = (cats.tempFilesSummary?.bytes || 0);
            setProgress(100, totalFiles > 0 ? `Full scan complete — ${totalFiles} file(s) found, ${formatBytes(totalBytes)} recoverable` : "Full scan complete — no cleanable files found");
            box.innerHTML = renderScanCards(data);
            notify("Full scan complete.", "success");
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
        html += `</div>`;
        return html || "<p>No scan data available.</p>";
    }

    // ---------- System Overview (Phase 4) ----------
    async function initSystemOverview() {
        const root = document.getElementById("pcwSystemOverviewRoot");
        if (!root) return;
        try {
            const data = await api.systemOverview();
            if (isAgentError(data)) {
                const cores = navigator.hardwareConcurrency || "N/A";
                const memGb = navigator.deviceMemory ? `${navigator.deviceMemory} GB` : "Not exposed by browser";
                const plat = navigator.userAgentData?.platform || navigator.platform || "Unknown";
                const online = navigator.onLine ? "Online" : "Offline";
                root.innerHTML = `
                    ${renderAgentRequiredBanner("Windows OS & Security Overview", "Showing only read-only properties exposed by your browser APIs — no Windows security, firewall, antivirus, or disk-health status is simulated.")}
                    <div class="pcw-metric-grid">
                        <div class="pcw-metric"><div class="pcw-metric-label">Platform (Browser)</div><div class="pcw-metric-value accent" style="font-size:1.05rem;">${escapeHtml(String(plat))}</div></div>
                        <div class="pcw-metric"><div class="pcw-metric-label">Logical CPU Cores</div><div class="pcw-metric-value">${escapeHtml(String(cores))}</div></div>
                        <div class="pcw-metric"><div class="pcw-metric-label">Device Memory Hint</div><div class="pcw-metric-value" style="font-size:1.05rem;">${escapeHtml(String(memGb))}</div></div>
                        <div class="pcw-metric"><div class="pcw-metric-label">Network Status</div><div class="pcw-metric-value ${navigator.onLine ? "ok" : "warn"}">${online}</div></div>
                        <div class="pcw-metric"><div class="pcw-metric-label">Viewport</div><div class="pcw-metric-value" style="font-size:1.05rem;">${window.innerWidth} × ${window.innerHeight}</div></div>
                        <div class="pcw-metric"><div class="pcw-metric-label">Language</div><div class="pcw-metric-value" style="font-size:1.05rem;">${escapeHtml(navigator.language || "en")}</div></div>
                    </div>`;
                return;
            }
            const os = data.os || {};
            const mem = data.memory || {};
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
            if (isAgentError(data)) {
                const store = await inspectBrowserStorage();
                const quotaPct = store.quotaUsage !== null && store.quotaLimit ? Math.round((store.quotaUsage / store.quotaLimit) * 100) : 0;
                root.innerHTML = `
                    ${renderAgentRequiredBanner("Windows Drive & Disk Analysis", "Showing real same-origin browser storage reported by the StorageManager API (IndexedDB, Cache API, localStorage). Windows drive partitions (C:, D:) are not accessible from browser JavaScript.")}
                    <div class="pcw-scan-result">
                        <div class="pcw-result-card">
                            <div class="pcw-result-label">Browser Origin Quota</div>
                            <div class="pcw-result-value accent">${store.quotaUsage !== null ? formatBytes(store.quotaUsage) : "N/A"}</div>
                            <div style="font-size:0.8rem;color:#71717A;">${store.quotaLimit ? `${quotaPct}% of ${formatBytes(store.quotaLimit)} estimated limit` : "Browser did not expose quota"}</div>
                            ${store.quotaLimit ? `<div class="pcw-progress-container" style="margin-top:8px;"><div class="pcw-progress-bar" style="width:${Math.min(100, quotaPct)}%;"></div></div>` : ""}
                        </div>
                        <div class="pcw-result-card">
                            <div class="pcw-result-label">LocalStorage</div>
                            <div class="pcw-result-value ok">${formatBytes(store.localBytes)}</div>
                            <div style="font-size:0.8rem;color:#71717A;">${store.localCount} key(s) on this origin</div>
                        </div>
                        <div class="pcw-result-card">
                            <div class="pcw-result-label">SessionStorage</div>
                            <div class="pcw-result-value">${formatBytes(store.sessionBytes)}</div>
                            <div style="font-size:0.8rem;color:#71717A;">${store.sessionCount} key(s) in this tab</div>
                        </div>
                    </div>
                    <div class="pcw-btn-group" style="margin-top:12px;">
                        <button class="pcw-btn pcw-btn-outline pcw-btn-sm" onclick="pcwRouter.go('browser-cleanup')">Open Browser Cleanup</button>
                    </div>`;
                return;
            }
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
                recs.push({ text: `Temporary files total ${formatBytes(tempLoc.bytes)} — cleaning them is safe and reversible.`, page: "temporary-files", cta: "Review Temporary Files" });
            }
            const rbLoc = (data.locations || []).find((l) => /Recycle/i.test(l.name || ""));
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
            if (isAgentError(data)) {
                const store = await inspectBrowserStorage();
                const rows = store.cleanableKeys.map((item) => `
                    <tr><td style="word-break:break-all;">${escapeHtml(item.key)}</td><td>${formatBytes(item.bytes)}</td></tr>`).join("");
                root.innerHTML = `
                    ${renderAgentRequiredBanner("Windows Temporary Files (%TEMP%)", "Below are real WEBZONEBW-scoped temporary keys stored in this browser's localStorage. Windows temp directories are not scanned in browser-only mode.")}
                    <div class="pcw-metric-grid">
                        <div class="pcw-metric"><div class="pcw-metric-label">Cleanable Site Keys</div><div class="pcw-metric-value accent">${store.cleanableKeys.length}</div></div>
                        <div class="pcw-metric"><div class="pcw-metric-label">Estimated Size</div><div class="pcw-metric-value">${formatBytes(store.cleanableBytes)}</div></div>
                    </div>
                    ${rows
                        ? `<div class="pcw-table-wrap" style="margin-top:12px;"><table class="pcw-table"><thead><tr><th>LocalStorage Key</th><th>Approx. Size</th></tr></thead><tbody>${rows}</tbody></table></div>
                           <div class="pcw-btn-group" style="margin-top:16px;"><button class="pcw-btn pcw-btn-primary" onclick="pcwClearBrowserCache()">Clear Selected Site Keys</button></div>`
                        : `<div class="pcw-mode-notice ok" style="margin-top:12px;">No temporary WEBZONEBW site keys are currently stored in this browser.</div>`}`;
                return;
            }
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
                    Deleted files are recoverable and always require confirmation first.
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
            if (isAgentError(data)) {
                const store = await inspectBrowserStorage();
                const cacheRows = store.cacheNames.map((name) => `
                    <tr><td style="word-break:break-all;">${escapeHtml(name)}</td><td>Cache API (Same Origin)</td></tr>`).join("");
                root.innerHTML = `
                    <div class="pcw-mode-notice info">
                        Browser Cleanup is inspecting <strong>this site's origin storage only</strong>.
                        Other websites' cookies, browser history, and Chrome/Edge system cache folders cannot be read or erased by web JavaScript — clear those from your browser's Privacy settings.
                    </div>
                    <div class="pcw-metric-grid">
                        <div class="pcw-metric"><div class="pcw-metric-label">LocalStorage</div><div class="pcw-metric-value accent">${formatBytes(store.localBytes)}</div><div style="font-size:0.8rem;color:#71717A;">${store.localCount} key(s)</div></div>
                        <div class="pcw-metric"><div class="pcw-metric-label">SessionStorage</div><div class="pcw-metric-value">${formatBytes(store.sessionBytes)}</div><div style="font-size:0.8rem;color:#71717A;">${store.sessionCount} key(s)</div></div>
                        <div class="pcw-metric"><div class="pcw-metric-label">Cache API Buckets</div><div class="pcw-metric-value">${store.cacheNames.length}</div></div>
                    </div>
                    ${cacheRows
                        ? `<div class="pcw-table-wrap" style="margin-top:12px;"><table class="pcw-table"><thead><tr><th>Cache Bucket</th><th>Type</th></tr></thead><tbody>${cacheRows}</tbody></table></div>`
                        : `<div class="pcw-alert pcw-alert-info" style="margin-top:12px;">No same-origin Cache API buckets found.</div>`}
                    <div class="pcw-btn-group" style="margin-top:16px;">
                        <button class="pcw-btn pcw-btn-outline" onclick="pcwScanWeb()">Re-scan Site Storage</button>
                        <button class="pcw-btn pcw-btn-primary" onclick="pcwClearBrowserCache()" ${store.cleanableKeys.length ? "" : "disabled"}>Clear WEBZONEBW Temp Keys (${store.cleanableKeys.length})</button>
                    </div>`;
                return;
            }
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
        if (!window.confirm("Move cleanable temporary files? Locked or protected files are skipped.")) {
            return;
        }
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
            if (data.success !== false) {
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
                if (isAgentError(data)) {
                    box.innerHTML = renderAgentRequiredBanner("Duplicate Files Scanner", escapeHtml(data.error || ""));
                    return;
                }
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
                    if (!window.confirm(`Move ${targets.length} duplicate file(s)? One copy of each group is kept. This cannot be undone from this app.`)) {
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

    // ---------- Large Files Finder (Phase B) ----------
    async function initLargeFiles() {
        const root = document.getElementById("pcwLargeFilesRoot");
        if (!root) return;
        const findBtn = document.getElementById("pcwLargeFindBtn");
        const box = document.getElementById("pcwLargeResultBox");
        const sel = document.getElementById("pcwLargeMinMb");
        if (!findBtn || !box || !sel) return;
        // Restore the saved minimum size from settings.
        try {
            const s = await api.fetch("/settings");
            if (s?.settings?.largeFileMinMb) sel.value = String(s.settings.largeFileMinMb);
        } catch (e) {}
        findBtn.addEventListener("click", async () => {
            findBtn.disabled = true;
            box.innerHTML = `<div class="pcw-progress-container"><div class="pcw-progress-bar indeterminate"></div></div><div style="margin-top:8px; color:#71717A;">Scanning... (this can take a while on big drives)</div>`;
            try {
                const data = await api.largeFiles({ minMb: parseInt(sel.value, 10) || 100 });
                if (isAgentError(data)) {
                    box.innerHTML = renderAgentRequiredBanner("Large Files Finder", escapeHtml(data.error || ""));
                    return;
                }
                const files = data.files || [];
                if (!files.length) {
                    box.innerHTML = `<div class="pcw-alert pcw-alert-info">No files at or above ${sel.value} MB were found in user folders and non-system drives.</div>`;
                    return;
                }
                const rows = files.map((f) => `
                    <tr><td style="max-width:340px;word-break:break-all;">${escapeHtml(f.path)}</td><td>${formatBytes(f.bytes)}</td><td>${escapeHtml(f.modified || "")}</td></tr>`).join("");
                box.innerHTML = `
                    <div class="pcw-mode-notice ok">Found ${files.length} file(s) ≥ ${sel.value} MB — ${formatBytes(data.totalBytes || 0)} total${data.truncated ? " (list truncated)" : ""}. This report is read-only.</div>
                    <div class="pcw-table-wrap" style="margin-top:12px;"><table class="pcw-table"><thead><tr><th>Path</th><th>Size</th><th>Modified</th></tr></thead><tbody>${rows}</tbody></table></div>
                    <div class="pcw-mode-notice pcw-mode-notice-info" style="margin-top:12px;">Use the Downloads Cleaner for safe Recycle-Bin removal of download files, or delete files yourself in File Explorer after checking them.</div>`;
            } catch (err) {
                box.innerHTML = `<div class="pcw-alert pcw-alert-error">Large-file scan failed: ${escapeHtml(err.message)}</div>`;
            } finally {
                findBtn.disabled = false;
            }
        });
    }

    // ---------- Downloads Cleaner (Phase B) ----------
    async function initDownloadsCleaner() {
        const root = document.getElementById("pcwDownloadsRoot");
        if (!root) return;
        const scanBtn = document.getElementById("pcwDlScanBtn");
        const box = document.getElementById("pcwDlResultBox");
        if (!scanBtn || !box) return;
        scanBtn.addEventListener("click", async () => {
            scanBtn.disabled = true;
            box.innerHTML = `<div class="pcw-progress-container"><div class="pcw-progress-bar indeterminate"></div></div>`;
            try {
                const data = await api.downloads();
                if (isAgentError(data)) {
                    box.innerHTML = renderAgentRequiredBanner("Downloads Cleaner", escapeHtml(data.error || ""));
                    return;
                }
                const files = data.files || [];
                if (!files.length) {
                    box.innerHTML = `<div class="pcw-alert pcw-alert-info">Downloads folder is empty.</div>`;
                    return;
                }
                const rows = files.map((f) => `
                    <tr><td style="max-width:320px;word-break:break-all;">${escapeHtml(f.name)}</td><td>${formatBytes(f.bytes)}</td><td>${escapeHtml(f.modified || "")}</td><td><input type="checkbox" class="pcw-dl-file" data-path="${escapeHtml(f.path)}" checked></td></tr>`).join("");
                box.innerHTML = `
                    <div class="pcw-mode-notice ok">${files.length} item(s), ${formatBytes(data.totalBytes || 0)} total. Review the list, untick anything you want to keep.</div>
                    <div class="pcw-table-wrap" style="margin-top:12px;"><table class="pcw-table"><thead><tr><th>File</th><th>Size</th><th>Date</th><th>Select</th></tr></thead><tbody>${rows}</tbody></table></div>
                    <div class="pcw-btn-group" style="margin-top:12px;">
                        <button class="pcw-btn pcw-btn-primary" id="pcwDlCleanBtn">Move Selected</button>
                    </div>`;
                document.getElementById("pcwDlCleanBtn").addEventListener("click", async () => {
                    const targets = Array.from(document.querySelectorAll(".pcw-dl-file:checked")).map((cb) => cb.getAttribute("data-path")).filter(Boolean);
                    if (!targets.length) { notify("Nothing selected.", "warn"); return; }
                    if (!window.confirm(`Move ${targets.length} file(s) from Downloads? You can restore them.`)) return;
                    try {
                        const res = await api.downloadsClean({ targetPaths: targets, confirm: true });
                        const errs = (res.errors || []).length;
                        notify(`Moved ${res.filesDeleted || 0} file(s) (${formatBytes(res.spaceFreedBytes || 0)} freed)${errs ? " — " + errs + " skipped" : ""}.`, errs ? "warn" : "success");
                        scanBtn.click();
                    } catch (err) {
                        notify("Downloads cleanup failed: " + escapeHtml(err.message), "error");
                    }
                });
            } catch (err) {
                box.innerHTML = `<div class="pcw-alert pcw-alert-error">Downloads scan failed: ${escapeHtml(err.message)}</div>`;
            } finally {
                scanBtn.disabled = false;
            }
        });
    }

    // ---------- Deep Clean (Phase B) ----------
    async function initDeepClean() {
        const root = document.getElementById("pcwDeepCleanRoot");
        if (!root) return;
        const scanBtn = document.getElementById("pcwDeepScanBtn");
        const box = document.getElementById("pcwDeepResultBox");
        if (!scanBtn || !box) return;
        scanBtn.addEventListener("click", async () => {
            scanBtn.disabled = true;
            box.innerHTML = `<div class="pcw-progress-container"><div class="pcw-progress-bar indeterminate"></div></div>`;
            try {
                const data = await api.deepCleanScan();
                if (isAgentError(data)) {
                    box.innerHTML = renderAgentRequiredBanner("Deep Clean", escapeHtml(data.error || ""));
                    return;
                }
                const cats = data.categories || [];
                if (!(data.totalFiles > 0) && !cats.some((c) => (c.files || 0) + (c.skippedLocked || 0) > 0)) {
                    box.innerHTML = `<div class="pcw-alert pcw-alert-info">Nothing to deep clean — all locations are already clear.</div>`;
                    return;
                }
                const rows = cats.map((c) => `
                    <tr><td>${escapeHtml(c.name)}</td><td>${c.files || 0}</td><td>${formatBytes(c.bytes || 0)}</td><td>${c.skippedLocked || 0} locked</td><td><input type="checkbox" class="pcw-deep-cat" value="${escapeHtml(c.id)}" ${(c.files || 0) > 0 ? "checked" : "disabled"}></td></tr>`).join("");
                box.innerHTML = `
                    <div class="pcw-mode-notice ok">Deep Clean found ${data.totalFiles || 0} cleanable file(s) — ${formatBytes(data.totalBytes || 0)}. Locked files are always skipped.</div>
                    <div class="pcw-table-wrap" style="margin-top:12px;"><table class="pcw-table"><thead><tr><th>Category</th><th>Files</th><th>Size</th><th>Skipped</th><th>Select</th></tr></thead><tbody>${rows}</tbody></table></div>
                    <div class="pcw-btn-group" style="margin-top:12px;">
                        <button class="pcw-btn pcw-btn-primary" id="pcwDeepRunBtn">Clean Selected</button>
                    </div>`;
                document.getElementById("pcwDeepRunBtn").addEventListener("click", async () => {
                    const cats2 = Array.from(document.querySelectorAll(".pcw-deep-cat:checked")).map((cb) => cb.value);
                    if (!cats2.length) { notify("No categories selected.", "warn"); return; }
                    if (!window.confirm(`Clean ${cats2.length} category(ies)? Locked files are skipped.`)) return;
                    try {
                        const res = await api.deepClean({ categories: cats2, confirm: true });
                        const errs = (res.errors || []).length;
                        notify(`Deep clean complete: ${res.filesDeleted || 0} file(s), ${formatBytes(res.spaceFreedBytes || 0)} freed, ${res.skippedLocked || 0} locked skipped${errs ? " — " + errs + " errors" : ""}.`, errs ? "warn" : "success");
                        scanBtn.click();
                    } catch (err) {
                        notify("Deep clean failed: " + escapeHtml(err.message), "error");
                    }
                });
            } catch (err) {
                box.innerHTML = `<div class="pcw-alert pcw-alert-error">Deep clean scan failed: ${escapeHtml(err.message)}</div>`;
            } finally {
                scanBtn.disabled = false;
            }
        });
    }

    // ---------- Startup enable/disable (Phase B, extends startup-apps page) ----------
    async function initStartupApps() { pcwRenderStartupApps(); }
    window.pcwRenderStartupApps = async function () {
        const root = document.getElementById("pcwStartupRoot");
        if (!root) return;
        try {
            const data = await api.startupApps();
            if (isAgentError(data)) {
                root.innerHTML = renderAgentRequiredBanner("Startup Applications Manager", "Browser JavaScript cannot enumerate or modify Windows HKCU Run keys or Startup folder shortcuts.");
                return;
            }
            const apps = data.startupAppsDetailed || data.startupApps || [];
            const detailed = Array.isArray(apps) && apps.length && apps[0].source !== undefined ? apps : (data.startupAppsDetailed || []);
            const list = detailed.length ? detailed : apps.map((a) => ({ ...a, source: undefined, enabled: undefined }));
            const rows = list.map((a, i) => {
                const canToggle = a.source && (a.source.startsWith("HKCU") || a.source === "StartupFolder") && a.enabled !== undefined;
                return `<tr><td>${escapeHtml(a.name || "\u2014")}</td><td style="max-width:340px;word-break:break-all;">${escapeHtml(a.command || "\u2014")}</td><td>${a.enabled === undefined ? "\u2014" : (a.enabled ? `<span class="pcw-list-badge">Enabled</span>` : `<span class="pcw-list-badge">Disabled</span>`)}</td><td>${canToggle ? `<button class="pcw-btn pcw-btn-outline pcw-btn-sm" onclick="pcwToggleStartup(${i})">${a.enabled ? "Disable" : "Enable"}</button>` : `\u2014`}</td></tr>`;
            }).join("");
            window.pcwStartupEntries = list;
            root.innerHTML = `
                <div class="pcw-mode-notice pcw-mode-notice-info">
                    ${list.length} startup entr${list.length === 1 ? "y" : "ies"}. You can disable or re-enable
                    <strong>your own</strong> startup entries (HKCU Run keys and your Startup folder shortcuts).
                    Every disable is backed up and restorable. Essential Windows components are never touched.
                </div>
                ${rows
                    ? `<div class="pcw-table-wrap" style="margin-top:16px;"><table class="pcw-table"><thead><tr><th>Name</th><th>Command / Location</th><th>State</th><th>Action</th></tr></thead><tbody>${rows}</tbody></table></div>`
                    : `<div class="pcw-alert pcw-alert-info" style="margin-top:16px;">No startup applications found.</div>`}`;
        } catch (err) {
            root.innerHTML = `<div class="pcw-alert pcw-alert-error">Startup apps unavailable: ${escapeHtml(err.message)}</div>`;
        }
    };
    window.pcwToggleStartup = async function (index) {
        const entry = (window.pcwStartupEntries || [])[index];
        if (!entry || !entry.source) return;
        const action = entry.enabled ? "disable" : "enable";
        if (!window.confirm(`${action === "disable" ? "Disable" : "Re-enable"} startup entry "${entry.name}"?${action === "disable" ? " It is backed up and can be re-enabled here." : ""}`)) return;
        try {
            await api.startupToggle({ name: entry.name, action, source: entry.source, confirm: true });
            notify(`Startup entry "${entry.name}" ${action}d.`, "success");
            pcwRenderStartupApps();
        } catch (err) {
            notify("Startup toggle failed: " + escapeHtml(err.message), "error");
        }
    };

    // ---------- Registry Fixer (Phase B) ----------
    async function initRegistryFixer() {
        const root = document.getElementById("pcwRegistryRoot");
        if (!root) return;
        const scanBtn = document.getElementById("pcwRegScanBtn");
        const backupsBtn = document.getElementById("pcwRegBackupsBtn");
        const box = document.getElementById("pcwRegResultBox");
        if (!scanBtn || !box) return;
        scanBtn.addEventListener("click", async () => {
            scanBtn.disabled = true;
            box.innerHTML = `<div class="pcw-progress-container"><div class="pcw-progress-bar indeterminate"></div></div>`;
            try {
                const data = await api.registryScan();
                if (isAgentError(data)) {
                    box.innerHTML = renderAgentRequiredBanner("Registry Fixer", escapeHtml(data.error || ""));
                    return;
                }
                const issues = data.issues || [];
                if (!issues.length) {
                    box.innerHTML = `<div class="pcw-alert pcw-alert-info">No verified registry issues found in the supported areas (HKCU Run/RunOnce).</div>`;
                    return;
                }
                const rows = issues.map((i) => `
                    <tr><td>${escapeHtml(i.description || "")}</td><td style="max-width:280px;word-break:break-all; color:#71717A;">${escapeHtml(i.detail?.target || "")}</td><td><input type="checkbox" class="pcw-reg-issue" value="${escapeHtml(i.issueId)}" checked></td></tr>`).join("");
                box.innerHTML = `
                    <div class="pcw-mode-notice ok">Found ${issues.length} verified issue(s). Each fix is backed up before the value is removed, and can be restored from the backups list.</div>
                    <div class="pcw-table-wrap" style="margin-top:12px;"><table class="pcw-table"><thead><tr><th>Issue</th><th>Missing target</th><th>Select</th></tr></thead><tbody>${rows}</tbody></table></div>
                    <div class="pcw-btn-group" style="margin-top:12px;">
                        <button class="pcw-btn pcw-btn-primary" id="pcwRegFixBtn">Fix Selected (with backup)</button>
                    </div>`;
                document.getElementById("pcwRegFixBtn").addEventListener("click", async () => {
                    const ids = Array.from(document.querySelectorAll(".pcw-reg-issue:checked")).map((cb) => cb.value);
                    if (!ids.length) { notify("No issues selected.", "warn"); return; }
                    if (!window.confirm(`Fix ${ids.length} registry issue(s)? Each affected value is backed up first and can be restored.`)) return;
                    try {
                        const res = await api.registryFix({ issues: ids, confirm: true });
                        const fixed = (res.fixed || []).length;
                        const errs = (res.errors || []).length;
                        notify(`Fixed ${fixed} issue(s)${errs ? " — " + errs + " skipped" : ""}. Backups saved.`, errs ? "warn" : "success");
                        scanBtn.click();
                    } catch (err) {
                        notify("Registry fix failed: " + escapeHtml(err.message), "error");
                    }
                });
            } catch (err) {
                box.innerHTML = `<div class="pcw-alert pcw-alert-error">Registry scan failed: ${escapeHtml(err.message)}</div>`;
            } finally {
                scanBtn.disabled = false;
            }
        });
        if (backupsBtn) backupsBtn.addEventListener("click", async () => {
            box.innerHTML = `<div class="pcw-progress-container"><div class="pcw-progress-bar indeterminate"></div></div>`;
            try {
                const data = await api.registryBackups();
                if (isAgentError(data)) {
                    box.innerHTML = renderAgentRequiredBanner("Registry Backups", escapeHtml(data.error || ""));
                    return;
                }
                const backups = data.backups || [];
                if (!backups.length) {
                    box.innerHTML = `<div class="pcw-alert pcw-alert-info">No backups stored yet — they appear here after the first disable/fix.</div>`;
                    return;
                }
                const rows = backups.map((b) => `
                    <tr><td>${escapeHtml(b.backupId)}</td><td>${escapeHtml(b.kind)}</td><td style="max-width:260px;word-break:break-all;">${escapeHtml(b.subkey || b.filePath || "\u2014")}</td><td>${escapeHtml(b.valueName || "\u2014")}</td><td>${b.restored ? "Restored" : `<button class="pcw-btn pcw-btn-outline pcw-btn-sm" onclick="pcwRegistryRestore('${escapeHtml(b.backupId)}')">Restore</button>`}</td></tr>`).join("");
                box.innerHTML = `
                    <div class="pcw-mode-notice ok">${backups.length} backup(s) stored locally in the agent's SQLite database.</div>
                    <div class="pcw-table-wrap" style="margin-top:12px;"><table class="pcw-table"><thead><tr><th>Backup</th><th>Kind</th><th>Key / Path</th><th>Value</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`;
            } catch (err) {
                box.innerHTML = `<div class="pcw-alert pcw-alert-error">Could not list backups: ${escapeHtml(err.message)}</div>`;
            }
        });
    }
    window.pcwRegistryRestore = async function (backupId) {
        if (!window.confirm("Restore this backup? The registry value / startup shortcut will be put back exactly as it was.")) return;
        try {
            await api.registryRestore({ backupId, confirm: true });
            notify("Backup restored.", "success");
            document.getElementById("pcwRegBackupsBtn")?.click();
        } catch (err) {
            notify("Restore failed: " + escapeHtml(err.message), "error");
        }
    };

    // ---------- History ----------
    async function initHistory() {
        const root = document.getElementById("pcwHistoryRoot");
        if (!root) return;
        root.innerHTML = `<div class="pcw-card"><div class="pcw-card-header"><span class="pcw-card-icon">&#128198;</span><div><h3 class="pcw-card-title">History</h3><p class="pcw-card-subtitle">Loading history...</p></div></div></div>`;
        try {
            const data = await api.history();
            if (isAgentError(data)) {
                const webHistory = getBrowserHistory();
                const rows = webHistory.map((h) => `
                    <tr>
                        <td>${escapeHtml(h.id)}</td>
                        <td>${escapeHtml(h.operationType)}</td>
                        <td><span class="pcw-list-badge">${escapeHtml(h.status)}</span></td>
                        <td>${h.itemsAffected ?? 0}</td>
                        <td>${formatBytes(h.bytesAffected ?? 0)}</td>
                        <td>${formatDate(h.timestamp)}</td>
                    </tr>`).join("");
                root.innerHTML = `
                    ${renderAgentRequiredBanner("Local Agent Scan & Cleanup History", "Showing real browser-side Web Cleaner activity stored locally on this device.")}
                    <div class="pcw-card">
                        <div class="pcw-card-header"><span class="pcw-card-icon">&#128198;</span><div><h3 class="pcw-card-title">Browser Web Cleaner History</h3><p class="pcw-card-subtitle">Same-origin storage inspections and cleanups</p></div></div>
                        ${rows
                            ? `<div class="pcw-table-wrap"><table class="pcw-table"><thead><tr><th>ID</th><th>Operation</th><th>Status</th><th>Items</th><th>Size</th><th>Date</th></tr></thead><tbody>${rows}</tbody></table></div>`
                            : `<p style="color:#71717A;">No browser cleanup activity recorded yet.</p>`}
                    </div>`;
                return;
            }
            renderHistory(root, (data && data.scans) || [], (data && data.cleanups) || []);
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

    // ---------- Platform-specific app chooser (stored only in this browser) ----------
    function initPlatformCenter() {
        const status = document.getElementById("pcwPlatformSelectionStatus");
        const buttons = Array.from(document.querySelectorAll("[data-platform-select]"));
        if (!status || !buttons.length) return;
        let selected = "";
        try { selected = localStorage.getItem("pcwSelectedPlatform") || ""; } catch (e) {}
        const render = () => {
            buttons.forEach((button) => {
                const active = button.dataset.platformSelect === selected;
                button.setAttribute("aria-pressed", active ? "true" : "false");
                button.classList.toggle("pcw-btn-primary", active);
                button.classList.toggle("pcw-btn-outline", !active);
            });
            status.textContent = selected
                ? `${selected} selected on this browser. Platform choice and local app data are not shared with your other devices.`
                : "Choose the platform you want to use on this device.";
        };
        buttons.forEach((button) => button.addEventListener("click", () => {
            selected = button.dataset.platformSelect || "";
            try { localStorage.setItem("pcwSelectedPlatform", selected); } catch (e) {}
            render();
        }));
        render();
    }

    // ---------- Settings ----------
    async function initSettings() {
        const root = document.getElementById("pcwSettingsRoot");
        if (!root) return;
        let data = {};
        try {
            data = await api.status();
        } catch (err) {
            data = { success: false, agentConnected: false, error: err.message };
        }
        const connected = data.agentConnected === true;
        const currentTheme = (function () { try { return localStorage.getItem(PCW_THEME_KEY) || "dark"; } catch (e) { return "dark"; } })();
        root.innerHTML = `
            <div class="pcw-card" style="margin-bottom:16px;">
                <div class="pcw-card-header"><span class="pcw-card-icon">🎨</span><div><h3 class="pcw-card-title">Appearance</h3><p class="pcw-card-subtitle">Dark or light workspace theme (current: ${escapeHtml(currentTheme)})</p></div></div>
                <div class="pcw-btn-group">
                    <button class="pcw-btn pcw-btn-outline pcw-btn-sm" onclick="pcwSetTheme('dark')">🌙 Dark</button>
                    <button class="pcw-btn pcw-btn-outline pcw-btn-sm" onclick="pcwSetTheme('light')">☀️ Light</button>
                    <button class="pcw-btn pcw-btn-outline pcw-btn-sm" onclick="pcwSetTheme('system')">💻 System</button>
                </div>
            </div>
            <div class="pcw-card" style="margin-bottom:16px;">
                <div class="pcw-card-header"><span class="pcw-card-icon">&#128273;</span><div><h3 class="pcw-card-title">Agent &amp; Access Scope</h3><p class="pcw-card-subtitle">Local companion agent configuration</p></div></div>
                <div style="font-size:0.88rem;line-height:1.6;">
                    <p><strong>Mode:</strong> ${connected ? "Native Local Desktop Agent" : "Browser Preview (no OS file access)"}</p>
                    <p><strong>Agent URL:</strong> <code>${escapeHtml(data.agentUrl || "Not connected on this host")}</code></p>
                    <p><strong>Agent Connected:</strong> <span style="color:${connected ? "#22C55E" : "#F59E0B"}">${connected ? "Yes" : "No"}</span></p>
                    <p><strong>Agent Type:</strong> ${escapeHtml(data.agentType || "none")}</p>
                    <p><strong>Platform:</strong> ${escapeHtml(data.platform || navigator.platform || "Unknown")}</p>
                    <p><strong>Last Health Check:</strong> ${data.lastHealthCheck || "\u2014"}</p>
                </div>
                <div style="margin-top:16px;">
                    <button class="pcw-btn pcw-btn-outline pcw-btn-sm" onclick="pcwRefreshStatus()">Refresh Status</button>
                </div>
            </div>
            <div class="pcw-card">
                <div class="pcw-card-header"><span class="pcw-card-icon">&#128241;</span><div><h3 class="pcw-card-title">Pair Mobile Device</h3><p class="pcw-card-subtitle">Native agent for Android/iOS</p></div></div>
                <div style="font-size:0.88rem;line-height:1.6;">
                    <p>Requires the PC Cleaner backend pairing service. Available when connected to a compatible host/agent.</p>
                    ${data.mode === "local"
                        ? `<div class="pcw-mode-notice warn" style="margin-top:8px;"><strong>Pairing is a cloud feature.</strong> Local-only mode does not support device pairing — this workspace runs fully offline with no account or cloud dependency.</div>`
                        : `<button class="pcw-btn pcw-btn-outline pcw-btn-sm" onclick="pcwCreatePairing()" ${connected ? "" : "disabled"}>Create Pairing Code</button>
                    <div id="pcwPairingBox" style="margin-top:12px;"></div>`}
                </div>
            </div>
        `;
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
            if (!box) return;
            if (!data || data.success === false || !data.pairingCode) {
                box.innerHTML = `<div class="pcw-alert pcw-alert-warn">${escapeHtml(data?.error || "Pairing service is not available on this host.")}</div>`;
                return;
            }
            box.innerHTML = `
                <div class="pcw-card" style="margin-top:0;">
                    <div class="pcw-card-header"><span class="pcw-card-icon">&#128241;</span><div><h3 class="pcw-card-title">Pairing Code</h3><p class="pcw-card-subtitle">Scan with the WebZoneBW agent app</p></div></div>
                    <div style="font-family:ui-monospace;font-size:2rem;letter-spacing:0.3em;text-align:center;padding:18px;background:rgba(0,140,255,0.06);border:1px dashed #008CFF;border-radius:12px;color:#008CFF;font-weight:700;margin:14px 0;">${escapeHtml(data.pairingCode)}</div>
                    <p style="font-size:0.85rem;color:#71717A;">Expires at ${data.expiresAt ? new Date(data.expiresAt).toLocaleTimeString() : "shortly"}. Single use.</p>
                </div>`;
            notify("Pairing code created.", "success");
        } catch (err) {
            notify("Pairing failed: " + escapeHtml(err.message), "error");
        }
    };

})();
