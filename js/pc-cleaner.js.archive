/* ============================================================
   WEBZONEBW PC CLEANER — FRONTEND LOGIC
   Integrated into shared WebZoneBW architecture.
   Inherits global session auth, theme, sidebar, responsive layout.
   Platform modes: Windows (local agent), Android (web cleaner or native agent),
   iOS (web cleaner only), unknown (web cleaner only).
   ============================================================ */

"use strict";

const PC_CLEANER_API_BASE = "/api/pc-cleaner";

// Connection health / reconnection configuration
const PC_CLEANER_HEALTH_INTERVAL_MS = 30000;   // 30s health poll
const PC_CLEANER_CONNECT_TIMEOUT_MS = 8000;    // 8s connect timeout
const PC_CLEANER_RECONNECT_MAX_ATTEMPTS = 5;

// State
const state = {
    platform: null,          // 'windows' | 'android' | 'ios' | 'unknown'
    agentConnected: false,
    agentUrl: null,
    agentType: null,         // 'windows-local' | 'android-native' | 'none'
    scanId: null,
    scanResult: null,
    cleanupResult: null,
    mode: 'dashboard',       // dashboard | scan | cleanup | duplicates | history | settings
    isCleanerMode: false,    // true = web cleaner (mobile/browser only), false = full PC cleaner
    theme: 'dark',
    cancelRequested: false,
    csrfToken: null,         // CSRF double-submit token
    abortController: null,   // For genuine cancellation
    activeOperationId: null,
    healthTimer: null,
    reconnectAttempts: 0,
    lastHealthCheck: null,
    healthStatus: 'checking', // checking | connected | disconnected | error
};

// DOM elements
const els = {
    overlay: document.getElementById('pcLoadingOverlay'),
    platformBadge: document.getElementById('pcBadgeDot'),
    platformText: document.getElementById('pcBadgeText'),
    platformAlert: document.getElementById('pcPlatformAlert'),
    alertMessage: document.getElementById('pcAlertMessage'),
    content: document.getElementById('pcContent'),
    pageTitle: document.getElementById('pcPageTitle'),
    pageSubtitle: document.getElementById('pcPageSubtitle'),
    navItems: document.querySelectorAll('.pc-nav-item'),
    confirmOverlay: document.getElementById('pcConfirmOverlay'),
    confirmTitle: document.getElementById('pcConfirmTitle'),
    confirmMessage: document.getElementById('pcConfirmMessage'),
    confirmDetails: document.getElementById('pcConfirmDetails'),
    confirmCancel: document.getElementById('pcConfirmCancel'),
    confirmProceed: document.getElementById('pcConfirmProceed'),
    progressOverlay: document.getElementById('pcProgressOverlay'),
    progressTitle: document.getElementById('pcProgressTitle'),
    progressMessage: document.getElementById('pcProgressMessage'),
    progressBar: document.getElementById('pcProgressBar'),
    progressPct: document.getElementById('pcProgressPct'),
    progressLog: document.getElementById('pcProgressLog'),
    progressCancel: document.getElementById('pcProgressCancel'),
    resultOverlay: document.getElementById('pcResultOverlay'),
    resultTitle: document.getElementById('pcResultTitle'),
    resultBody: document.getElementById('pcResultBody'),
    resultClose: document.getElementById('pcResultClose')
};

// ---------------------------------------------------------------------------
// Initialization
// ---------------------------------------------------------------------------
async function init() {
    try {
        // Theme + sidebar are owned by the global WebZoneBW script (js/script.js)
        // which is loaded before this file. No local duplicates are created.
        setupNavigation();
        setupModals();

        // Detect platform
        await detectPlatform();

        // Ensure a WebZoneBW session exists for PC Cleaner API auth
        await ensureSession();

        // Fetch agent status from API (with timeout + retry).
        // Non-fatal: the dashboard still renders in disconnected/web-cleaner mode.
        try {
            await fetchStatusWithRetry();
        } catch (statusErr) {
            console.warn('[PC Cleaner] Agent status unavailable:', statusErr.message);
            showAlert('Cannot reach the PC Cleaner service. Showing offline mode. Retrying automatically.', 'warn');
        }

        // Start periodic health check
        startHealthCheck();

        // Render initial view
        render();

        // Hide loading overlay
        els.overlay.style.opacity = '0';
        setTimeout(() => els.overlay.remove(), 300);
    } catch (err) {
        console.error('[PC Cleaner] Init error:', err);
        showAlert('Failed to initialize PC Cleaner. Please refresh the page.', 'error');
        els.overlay.remove();
    }
}

// ---------------------------------------------------------------------------
// Session / authentication (inherits WebZoneBW global session cookie)
// ---------------------------------------------------------------------------
async function ensureSession() {
    try {
        const res = await fetchWithTimeout('/api/session', {
            method: 'GET',
            credentials: 'same-origin'  // forward session_id cookie
        }, PC_CLEANER_CONNECT_TIMEOUT_MS);
        if (res.ok) {
            const data = await res.json();
            if (data.success && data.sessionId) {
                // Session valid — CSRF token will be fetched via /status
                return;
            }
        }
        // No valid session — attempt to create one via login endpoint
        await createAnonymousSession();
    } catch (err) {
        console.warn('[PC Cleaner] Session check failed:', err.message);
        // Non-fatal; /status will return 401 and we handle it gracefully
    }
}

async function createAnonymousSession() {
    try {
        const res = await fetchWithTimeout('/api/login', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: 'pc-cleaner@webzonebw.local' })
        }, PC_CLEANER_CONNECT_TIMEOUT_MS);
        if (!res.ok) {
            console.warn('[PC Cleaner] Anonymous login not available:', res.status);
        }
    } catch (err) {
        console.warn('[PC Cleaner] Anonymous login failed:', err.message);
    }
}

// ---------------------------------------------------------------------------
// Platform detection
// ---------------------------------------------------------------------------
async function detectPlatform() {
    const ua = navigator.userAgent || "";
    let platform = 'unknown';
    let isMobile = false;

    if (ua.includes('Windows')) {
        platform = 'windows';
    } else if (ua.includes('Android')) {
        platform = 'android';
        isMobile = true;
    } else if (/iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
        platform = 'ios';
        isMobile = true;
    } else if (/Mobile/.test(ua)) {
        platform = 'android'; // generic mobile
        isMobile = true;
    }

    state.platform = platform;
    state.isCleanerMode = isMobile;

    updatePlatformBadge(platform, false);
    updatePlatformAlert(platform, false);
}

function updatePlatformBadge(platform, connected) {
    const dot = els.platformBadge;
    const text = els.platformText;
    const connectedText = {
        windows: connected ? 'Windows — Agent Connected' : 'Windows — Agent Not Connected',
        android: connected ? 'Android — Agent Connected' : 'Android — Web Cleaner Mode',
        ios: 'iOS/iPadOS — Web Cleaner Mode',
        unknown: 'Unknown Platform — Limited Functionality'
    };
    text.textContent = connectedText[platform] || connectedText.unknown;
    dot.className = 'pc-badge-dot ' + (connected ? 'connected' : 'disconnected');
}

function updatePlatformAlert(platform, connected) {
    const alert = els.platformAlert;
    const msg = els.alertMessage;
    alert.className = 'pc-alert pc-alert-info';

    if (platform === 'windows' && connected) {
        alert.className = 'pc-alert pc-alert-success';
        msg.textContent = 'Windows PC Cleaner mode — local agent connected. Full system cleanup available.';
    } else if (platform === 'windows' && !connected) {
        alert.className = 'pc-alert pc-alert-warn';
        msg.textContent = 'Windows detected but local agent is not running. Install the WebZoneBW PC Cleaner Agent for full system cleanup. Web storage cleaner is still available.';
    } else if (platform === 'android') {
        if (connected && state.agentType === 'android-native') {
            alert.className = 'pc-alert pc-alert-success';
            msg.textContent = 'Android Cleaner mode — native agent connected. OS-level cleanup available.';
        } else {
            alert.className = 'pc-alert pc-alert-info';
            msg.textContent = 'Android Web Cleaner mode — can clear WebZoneBW site storage, cache, and service workers. Cannot access OS-level files (browser sandbox). Install the WebZoneBW Android Agent for OS-level cleanup.';
        }
    } else if (platform === 'ios') {
        alert.className = 'pc-alert pc-alert-info';
        msg.textContent = 'iOS/iPadOS — Web Cleaner mode — can clear WebZoneBW site storage, cache, and service workers. Cannot access OS-level files (browser sandbox).';
    } else {
        alert.className = 'pc-alert pc-alert-warn';
        msg.textContent = 'Platform not recognized. Web storage cleaner may be available.';
    }
}

// ---------------------------------------------------------------------------
// API helpers (with timeout, credentials, CSRF, abort)
// ---------------------------------------------------------------------------
function fetchWithTimeout(url, options = {}, timeoutMs = PC_CLEANER_CONNECT_TIMEOUT_MS) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    const config = {
        ...options,
        signal: controller.signal,
        credentials: 'same-origin'
    };
    // Ensure CSRF header for mutating requests
    if (config.method === 'POST' && state.csrfToken) {
        config.headers = config.headers || {};
        config.headers['X-PC-CLEANER-CSRF'] = state.csrfToken;
    }
    if (config.body && typeof config.body === 'object') {
        config.body = JSON.stringify(config.body);
    }
    return fetch(url, config).then(res => {
        clearTimeout(timeoutId);
        return res;
    }).catch(err => {
        clearTimeout(timeoutId);
        throw err;
    });
}

async function apiFetch(path, options = {}) {
    const url = PC_CLEANER_API_BASE + path;
    const config = {
        headers: { 'Content-Type': 'application/json' },
        ...options
    };
    if (config.method === 'POST' && state.csrfToken) {
        config.headers['X-PC-CLEANER-CSRF'] = state.csrfToken;
    }
    if (state.abortController) {
        config.signal = state.abortController.signal;
    }
    if (config.body && typeof config.body === 'object') {
        config.body = JSON.stringify(config.body);
    }
    const res = await fetchWithTimeout(url, config, PC_CLEANER_CONNECT_TIMEOUT_MS);
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `HTTP ${res.status}`);
    }
    return res.json();
}

/**
 * Poll a device command result until it completes, fails, or times out.
 * Used for agent-initiated polling flow (Windows/native agents).
 */
async function pollCommandResult(commandId, onComplete, onError, maxAttempts = 60, intervalMs = 2000) {
    for (let i = 0; i < maxAttempts; i++) {
        if (state.cancelRequested) {
            onError(new Error("Cancelled"));
            return;
        }
        try {
            const data = await apiFetch(`/device/command/${commandId}`);
            if (data.status === "completed" || data.status === "failed") {
                onComplete(data);
                return;
            }
            // still pending/delivered — keep polling
        } catch (err) {
            // Non-fatal; keep polling unless it's a hard 404
            if (err.message && err.message.includes("404")) {
                onError(new Error("Command not found"));
                return;
            }
        }
        await sleep(intervalMs);
    }
    onError(new Error("Command timed out"));
}

// ---------------------------------------------------------------------------
// Health check & reconnection
// ---------------------------------------------------------------------------
async function fetchStatus() {
    try {
        const data = await apiFetch('/status');
        state.csrfToken = data.csrfToken || null;
        window.pcCsrfToken = state.csrfToken;  // exposed for pc-cleaner-devices.js
        state.agentUrl = data.agentUrl || null;

        // Server performs a real agent health probe; trust its result.
        // Never claim OS-level cleaning without a confirmed agent connection.
        state.agentConnected = data.agentConnected === true;
        if (state.agentConnected) {
            state.agentType = data.agentType || (data.platform === 'windows' ? 'windows-local' : null);
        } else {
            state.agentType = 'none';
        }

        state.healthStatus = state.agentConnected ? 'connected' : 'disconnected';
        state.lastHealthCheck = new Date().toISOString();
        state.reconnectAttempts = 0;

        updatePlatformBadge(state.platform, state.agentConnected);
        updatePlatformAlert(state.platform, state.agentConnected);
        return data;
    } catch (err) {
        state.healthStatus = 'error';
        state.agentConnected = false;
        state.agentType = 'none';
        state.lastHealthCheck = new Date().toISOString();
        updatePlatformBadge(state.platform, false);
        updatePlatformAlert(state.platform, false);
        throw err;
    }
}

async function fetchStatusWithRetry() {
    let lastErr;
    for (let i = 0; i < PC_CLEANER_RECONNECT_MAX_ATTEMPTS; i++) {
        try {
            return await fetchStatus();
        } catch (err) {
            lastErr = err;
            state.reconnectAttempts = i + 1;
            await sleep(1000 * (i + 1)); // backoff
        }
    }
    throw lastErr;
}

function startHealthCheck() {
    if (state.healthTimer) {
        clearInterval(state.healthTimer);
    }
    state.healthTimer = setInterval(async () => {
        try {
            await fetchStatus();
        } catch (err) {
            // Health check failed — will retry on next interval
            state.healthStatus = 'error';
            state.agentConnected = false;
            state.agentType = 'none';
            state.lastHealthCheck = new Date().toISOString();
            updatePlatformBadge(state.platform, false);
            updatePlatformAlert(state.platform, false);
        }
    }, PC_CLEANER_HEALTH_INTERVAL_MS);
}

function stopHealthCheck() {
    if (state.healthTimer) {
        clearInterval(state.healthTimer);
        state.healthTimer = null;
    }
}

// ---------------------------------------------------------------------------
// Cancellation
// ---------------------------------------------------------------------------
function cancelCurrentOperation() {
    if (state.abortController) {
        try { state.abortController.abort(); } catch (e) {}
        state.abortController = null;
    }
    state.cancelRequested = true;
    state.activeOperationId = null;
}

// ---------------------------------------------------------------------------
// Scan
// ---------------------------------------------------------------------------
async function runScan(scanType = 'quick') {
    cancelCurrentOperation();

    state.cancelRequested = false;
    state.abortController = new AbortController();
    state.activeOperationId = `PCSCAN-${Date.now()}`;

    setProgress(0, 'Starting scan...', '');
    showProgress(true);

    try {
        const data = await apiFetch('/scan', {
            method: 'POST',
            body: { scanType, platform: state.platform, operationId: state.activeOperationId }
        });

        state.csrfToken = data.csrfToken || state.csrfToken;

        // Agent-initiated flow: server queued a device command.
        // Poll for the result instead of expecting immediate scan data.
        if (data.status === "queued" && data.commandId) {
            state.activeOperationId = data.commandId;
            await pollCommandResult(
                data.commandId,
                (cmdData) => {
                    state.scanId = cmdData.scanId;
                    state.scanResult = cmdData.result || {};
                    state.csrfToken = cmdData.csrfToken || state.csrfToken;
                    setProgress(100, 'Scan complete', `Found ${cmdData.result?.filesFound || 0} items, ${formatBytes(cmdData.result?.spaceRecoverableBytes || 0)} recoverable.`);
                    showProgress(false);
                    showResult('Scan Complete', renderScanResult(cmdData.result || {}));
                    switchMode('scan');
                },
                (err) => {
                    showProgress(false);
                    showError('Scan timed out: ' + err.message);
                }
            );
            return;
        }

        state.scanId = data.scanId;
        state.scanResult = data;

        setProgress(100, 'Scan complete', `Found ${data.filesFound || 0} items, ${formatBytes(data.spaceRecoverableBytes || 0)} recoverable.`);
        await sleep(500);
        showProgress(false);

        showResult('Scan Complete', renderScanResult(data));
        switchMode('scan');
    } catch (err) {
        showProgress(false);
        if (err.name === 'AbortError') {
            showError('Scan was cancelled.');
        } else {
            showError('Scan failed: ' + err.message);
        }
    } finally {
        state.abortController = null;
        state.activeOperationId = null;
    }
}

function renderScanResult(data) {
    const cats = data.categories || {};
    let html = '';

    // Temp files
    if (cats.tempFiles) {
        html += `
            <div class="pc-result-card">
                <div class="pc-result-label">Temporary Files</div>
                <div class="pc-result-value lava">${cats.tempFilesSummary?.files || 0} files</div>
                <div style="font-size:0.8rem; color:var(--text-muted);">${formatBytes(cats.tempFilesSummary?.bytes || 0)}</div>
            </div>
        `;
    }

    // Disk
    if (data.disks) {
        data.disks.forEach(d => {
            html += `
                <div class="pc-result-card">
                    <div class="pc-result-label">Drive ${d.drive}</div>
                    <div class="pc-result-value ${d.percentUsed > 85 ? 'err' : 'ok'}">${d.percentUsed}% used</div>
                    <div style="font-size:0.8rem; color:var(--text-muted);">${formatBytes(d.freeBytes)} free of ${formatBytes(d.totalBytes)}</div>
                </div>
            `;
        });
    }

    // Memory
    if (data.memory) {
        html += `
            <div class="pc-result-card">
                <div class="pc-result-label">Memory Usage</div>
                <div class="pc-result-value ${data.memory.percentUsed > 85 ? 'err' : 'ok'}">${data.memory.percentUsed}%</div>
                <div style="font-size:0.8rem; color:var(--text-muted);">${formatBytes(data.memory.usedBytes)} / ${formatBytes(data.memory.totalBytes)}</div>
            </div>
        `;
    }

    // CPU
    if (data.cpu) {
        html += `
            <div class="pc-result-card">
                <div class="pc-result-label">CPU Usage</div>
                <div class="pc-result-value ${data.cpu.usagePercent > 85 ? 'err' : 'ok'}">${data.cpu.usagePercent}%</div>
            </div>
        `;
    }

    // Recycle Bin
    if (cats.recycleBin) {
        html += `
            <div class="pc-result-card">
                <div class="pc-result-label">Recycle Bin</div>
                <div class="pc-result-value lava">${cats.recycleBin.itemCount || 0} items</div>
                <div style="font-size:0.8rem; color:var(--text-muted);">${formatBytes(cats.recycleBin.sizeBytes || 0)}</div>
            </div>
        `;
    }

    return html || '<p>No scan data available.</p>';
}

// ---------------------------------------------------------------------------
// Cleanup
// ---------------------------------------------------------------------------
async function requestCleanup(operationType, targetPaths = []) {
    if (!state.scanResult) {
        showError('No scan data available. Run a scan first.');
        return;
    }

    const confirmMsg = operationType === 'temp-files'
        ? 'This will delete temporary files from system temp directories. This cannot be undone.'
        : operationType === 'recycle-bin'
            ? 'This will empty the Recycle Bin. All items will be permanently deleted.'
            : operationType === 'duplicates'
                ? 'This will delete the selected duplicate files. This cannot be undone.'
                : 'This will perform a cleanup operation. This cannot be undone.';

    showConfirm('Confirm Cleanup', confirmMsg, async () => {
        await runCleanup(operationType, targetPaths);
    });
}

async function runCleanup(operationType, targetPaths = []) {
    cancelCurrentOperation();

    state.cancelRequested = false;
    state.abortController = new AbortController();
    state.activeOperationId = `PCCLEAN-${Date.now()}`;

    hideConfirm();
    setProgress(0, 'Preparing cleanup...', '');
    showProgress(true);

    try {
        const data = await apiFetch('/cleanup', {
            method: 'POST',
            body: {
                scanId: state.scanId,
                operationType,
                confirm: true,
                targetPaths,
                csrfToken: state.csrfToken,
                operationId: state.activeOperationId
            }
        });

        state.csrfToken = data.csrfToken || state.csrfToken;

        // Agent-initiated flow: server queued a cleanup command.
        if (data.status === "queued" && data.commandId) {
            state.activeOperationId = data.commandId;
            await pollCommandResult(
                data.commandId,
                (cmdData) => {
                    state.cleanupResult = cmdData.result || {};
                    state.csrfToken = cmdData.csrfToken || state.csrfToken;
                    setProgress(100, 'Cleanup complete', `Deleted ${cmdData.result?.filesDeleted || 0} files, freed ${formatBytes(cmdData.result?.spaceFreedBytes || 0)}.`);
                    showProgress(false);
                    showResult('Cleanup Complete', renderCleanupResult(cmdData.result || {}));
                    switchMode('cleanup');
                },
                (err) => {
                    showProgress(false);
                    showError('Cleanup timed out: ' + err.message);
                }
            );
            return;
        }

        state.cleanupResult = data;
        setProgress(100, 'Cleanup complete', `Deleted ${data.filesDeleted || 0} files, freed ${formatBytes(data.spaceFreedBytes || 0)}.`);
        await sleep(500);
        showProgress(false);

        showResult('Cleanup Complete', renderCleanupResult(data));
        switchMode('cleanup');
    } catch (err) {
        showProgress(false);
        if (err.name === 'AbortError') {
            showError('Cleanup was cancelled.');
        } else {
            showError('Cleanup failed: ' + err.message);
        }
    } finally {
        state.abortController = null;
        state.activeOperationId = null;
    }
}

function renderCleanupResult(data) {
    let html = `
        <div class="pc-result-card">
            <div class="pc-result-label">Files Deleted</div>
            <div class="pc-result-value ok">${data.filesDeleted || 0}</div>
        </div>
        <div class="pc-result-card">
            <div class="pc-result-label">Space Freed</div>
            <div class="pc-result-value ok">${formatBytes(data.spaceFreedBytes || 0)}</div>
        </div>
    `;
    if (data.errors && data.errors.length > 0) {
        html += `<div class="pc-alert pc-alert-warn" style="margin-top:12px;">
            <strong>${data.errors.length} item(s) could not be deleted</strong> (locked or in use).</div>`;
    }
    return html;
}

// ---------------------------------------------------------------------------
// Web Cleaner (mobile/browser) — browser storage (selective, PWA-safe)
// ---------------------------------------------------------------------------
async function runWebCleaner() {
    cancelCurrentOperation();

    state.cancelRequested = false;
    state.abortController = new AbortController();
    state.activeOperationId = `PCCLEAN-WEB-${Date.now()}`;

    setProgress(0, 'Analyzing site storage...', '');
    showProgress(true);

    let siteStorage = { bytes: 0, count: 0 };
    let details = [];

    // Estimate localStorage — only WebZoneBW-prefixed keys
    try {
        const ls = window.localStorage;
        let lsBytes = 0;
        let lsCount = 0;
        const wzbwKeys = [];
        for (let i = 0; i < ls.length; i++) {
            const key = ls.key(i);
            if (key && (key.startsWith('wzbw_') || key.startsWith('webzonebw_') || key.startsWith('pc-cleaner_'))) {
                wzbwKeys.push(key);
                lsBytes += (ls.getItem(key) || '').length + key.length;
                lsCount++;
            }
        }
        siteStorage.bytes += lsBytes;
        siteStorage.count += lsCount;
        details.push({ name: 'localStorage (WebZoneBW)', items: lsCount, bytes: lsBytes, keys: wzbwKeys });
    } catch (e) {}

    // Estimate sessionStorage — only WebZoneBW-prefixed keys
    try {
        const ss = window.sessionStorage;
        let ssBytes = 0;
        let ssCount = 0;
        const wzbwSsKeys = [];
        for (let i = 0; i < ss.length; i++) {
            const key = ss.key(i);
            if (key && (key.startsWith('wzbw_') || key.startsWith('webzonebw_') || key.startsWith('pc-cleaner_'))) {
                wzbwSsKeys.push(key);
                ssBytes += (ss.getItem(key) || '').length + key.length;
                ssCount++;
            }
        }
        siteStorage.bytes += ssBytes;
        siteStorage.count += ssCount;
        details.push({ name: 'sessionStorage (WebZoneBW)', items: ssCount, bytes: ssBytes, keys: wzbwSsKeys });
    } catch (e) {}

    // Cache Storage — only WebZoneBW-related caches
    let cacheBytes = 0;
    let cacheCount = 0;
    if ('caches' in window) {
        try {
            const cacheNames = await caches.keys();
            const wzbwCaches = cacheNames.filter(name =>
                name.includes('webzonebw') || name.includes('pc-cleaner') || name.includes('wzbw')
            );
            cacheCount = wzbwCaches.length;
            for (const name of wzbwCaches) {
                const cache = await caches.open(name);
                const keys = await cache.keys();
                cacheBytes += keys.length * 500; // rough estimate
            }
            details.push({ name: 'Cache Storage (WebZoneBW)', items: cacheCount, bytes: cacheBytes, names: wzbwCaches });
        } catch (e) {}
    }

    siteStorage.bytes += cacheBytes;
    siteStorage.count += cacheCount;

    setProgress(50, 'Clearing WebZoneBW site storage...', '');

    // Clear only WebZoneBW-prefixed localStorage keys
    try {
        const ls = window.localStorage;
        const keysToRemove = [];
        for (let i = 0; i < ls.length; i++) {
            const key = ls.key(i);
            if (key && (key.startsWith('wzbw_') || key.startsWith('webzonebw_') || key.startsWith('pc-cleaner_'))) {
                keysToRemove.push(key);
            }
        }
        keysToRemove.forEach(key => ls.removeItem(key));
    } catch (e) {}

    // Clear only WebZoneBW-prefixed sessionStorage keys
    try {
        const ss = window.sessionStorage;
        const keysToRemove = [];
        for (let i = 0; i < ss.length; i++) {
            const key = ss.key(i);
            if (key && (key.startsWith('wzbw_') || key.startsWith('webzonebw_') || key.startsWith('pc-cleaner_'))) {
                keysToRemove.push(key);
            }
        }
        keysToRemove.forEach(key => ss.removeItem(key));
    } catch (e) {}

    // Delete only WebZoneBW-related caches (preserves PWA precache and other caches)
    if ('caches' in window) {
        try {
            const cacheNames = await caches.keys();
            const wzbwCaches = cacheNames.filter(name =>
                name.includes('webzonebw') || name.includes('pc-cleaner') || name.includes('wzbw')
            );
            await Promise.all(wzbwCaches.map(name => caches.delete(name)));
        } catch (e) {}
    }

    // Do NOT unregister service workers — preserves PWA offline functionality
    setProgress(100, 'Web cleaner complete', `Cleared ${siteStorage.count} WebZoneBW items (~${formatBytes(siteStorage.bytes)}).`);
    await sleep(500);
    showProgress(false);

    state.scanResult = {
        platform: state.platform,
        scanType: 'web-cleaner',
        status: 'completed',
        filesFound: siteStorage.count,
        spaceRecoverableBytes: siteStorage.bytes,
        categories: { webStorage: details },
        completedAt: new Date().toISOString()
    };

    showResult('Web Cleaner Complete', renderWebCleanerResult(details));
    switchMode('scan');
}

function renderWebCleanerResult(details) {
    let html = '<div class="pc-scan-result">';
    details.forEach(d => {
        html += `
            <div class="pc-result-card">
                <div class="pc-result-label">${d.name}</div>
                <div class="pc-result-value lava">${d.items} items</div>
                <div style="font-size:0.8rem; color:var(--text-muted);">${formatBytes(d.bytes)} cleared</div>
            </div>
        `;
    });
    html += '</div>';
    html += `<div class="pc-mode-notice ok">
        <strong>Web Cleaner mode (PWA-safe):</strong> Only WebZoneBW-prefixed site data was cleared
        (localStorage, sessionStorage, and Cache Storage entries containing 'webzonebw', 'pc-cleaner', or 'wzbw').
        PWA caches, service workers, and offline functionality are preserved. Browser-wide cache, cookies,
        and other apps' data are NOT affected by this tool. Use your browser settings for full browser cleanup.
    </div>`;
    return html;
}

// ---------------------------------------------------------------------------
// Duplicates
// ---------------------------------------------------------------------------
async function findDuplicates() {
    cancelCurrentOperation();

    state.cancelRequested = false;
    state.abortController = new AbortController();
    state.activeOperationId = `PCSCAN-${Date.now()}`;

    setProgress(0, 'Scanning for duplicates...', '');
    showProgress(true);

    try {
        const data = await apiFetch('/scan', {
            method: 'POST',
            body: { scanType: 'full', platform: state.platform, operationId: state.activeOperationId }
        });

        setProgress(100, 'Duplicate scan complete', `${data.categories?.duplicateGroups?.totalGroups || 0} groups found.`);
        await sleep(500);
        showProgress(false);

        state.scanResult = data;
        showResult('Duplicate Files', renderDuplicates(data.categories?.duplicateGroups || []));
        switchMode('duplicates');
    } catch (err) {
        showProgress(false);
        if (err.name === 'AbortError') {
            showError('Duplicate scan was cancelled.');
        } else {
            showError('Duplicate scan failed: ' + err.message);
        }
    } finally {
        state.abortController = null;
        state.activeOperationId = null;
    }
}

function renderDuplicates(groups) {
    if (!groups || groups.length === 0) {
        return '<div class="pc-alert pc-alert-success">No duplicate files found.</div>';
    }

    let html = `<p>${groups.length} duplicate group(s) found. Select files to remove.</p>`;
    groups.forEach((group, idx) => {
        const wasted = group.totalSize - group.fileSize;
        html += `
            <div class="pc-duplicate-group">
                <div class="pc-duplicate-header">
                    <div>
                        <div style="font-weight:700;">${group.fileCount} identical files</div>
                        <div class="pc-duplicate-hash">${group.fileHash}</div>
                        <div style="font-size:0.8rem; color:var(--text-muted);">${formatBytes(group.fileSize)} each, ${formatBytes(wasted)} recoverable</div>
                    </div>
                    <div style="font-size:0.78rem; color:var(--text-muted);">${formatBytes(group.totalSize)} total</div>
                </div>
                <div class="pc-duplicate-paths">
                    ${group.filePaths.map((p, pi) => `
                        <div class="pc-duplicate-path" data-idx="${idx}" data-pi="${pi}" onclick="toggleDuplicate(this)">
                            <span style="color:var(--brand-lava);">&#10003;</span> ${escapeHtml(p)}
                        </div>
                    `).join('')}
                </div>
                <div class="pc-duplicate-actions">
                    <button class="pc-btn pc-btn-sm pc-btn-outline" onclick="selectGroupDuplicates(${idx})">Select All</button>
                    <button class="pc-btn pc-btn-sm pc-btn-outline" onclick="deselectGroupDuplicates(${idx})">Select None</button>
                </div>
            </div>
        `;
    });

    html += `
        <div style="margin-top:16px;">
            <button class="pc-btn pc-btn-lava" onclick="deleteSelectedDuplicates()" id="pcBtnDeleteDups">Delete Selected Duplicates</button>
            <span id="pcDupSelection" style="font-size:0.82rem; color:var(--text-muted); margin-left:10px;"></span>
        </div>
    `;
    return html;
}

let selectedDuplicates = new Set();

function toggleDuplicate(el) {
    const idx = el.getAttribute('data-idx');
    const pi = el.getAttribute('data-pi');
    const key = `${idx}-${pi}`;
    if (selectedDuplicates.has(key)) {
        selectedDuplicates.delete(key);
        el.classList.remove('selected');
    } else {
        selectedDuplicates.add(key);
        el.classList.add('selected');
    }
    updateDupSelectionUI();
}

function selectGroupDuplicates(groupIdx) {
    const groups = state.scanResult?.categories?.duplicateGroups || [];
    const group = groups[groupIdx];
    if (!group) return;
    group.filePaths.forEach((_, pi) => {
        // Never auto-select index 0 — it is the retained copy that must be preserved.
        if (pi === 0) return;
        selectedDuplicates.add(`${groupIdx}-${pi}`);
    });
    document.querySelectorAll('.pc-duplicate-path').forEach(el => {
        const g = el.getAttribute('data-idx');
        const p = el.getAttribute('data-pi');
        if (g == groupIdx && p != '0') el.classList.add('selected');
    });
    updateDupSelectionUI();
}

function deselectGroupDuplicates(groupIdx) {
    const groups = state.scanResult?.categories?.duplicateGroups || [];
    const group = groups[groupIdx];
    if (!group) return;
    group.filePaths.forEach((_, pi) => {
        selectedDuplicates.delete(`${groupIdx}-${pi}`);
    });
    document.querySelectorAll('.pc-duplicate-path').forEach(el => {
        const g = el.getAttribute('data-idx');
        const p = el.getAttribute('data-pi');
        if (g == groupIdx) el.classList.remove('selected');
    });
    updateDupSelectionUI();
}

function updateDupSelectionUI() {
    const span = document.getElementById('pcDupSelection');
    const btn = document.getElementById('pcBtnDeleteDups');
    if (!span || !btn) return;
    span.textContent = `${selectedDuplicates.size} file(s) selected`;
    btn.disabled = selectedDuplicates.size === 0;
}

async function deleteSelectedDuplicates() {
    if (selectedDuplicates.size === 0) return;

    const groups = state.scanResult?.categories?.duplicateGroups || [];

    // Enforce duplicate retention: never allow deletion of the last remaining
    // copy of any duplicate group. Keep the first (lowest-index) path of each
    // group as the retained copy.
    const paths = [];
    const retainedPaths = new Set();
    selectedDuplicates.forEach(key => {
        const [idx, pi] = key.split('-').map(Number);
        const group = groups[idx];
        if (!group) return;
        const groupPaths = group.filePaths || [];
        if (groupPaths.length <= 1) return; // nothing safe to delete
        const firstPath = groupPaths[0];
        // The retained copy is always index 0 of each group; never select it.
        if (pi === 0) {
            retainedPaths.add(firstPath);
            return;
        }
        paths.push(groupPaths[pi]);
    });

    if (paths.length === 0 && retainedPaths.size > 0) {
        showError('At least one copy of each duplicate group must be retained. Selection would have removed the last copy.');
        return;
    }

    showConfirm('Delete Duplicates', `Delete ${paths.length} selected duplicate file(s)? This cannot be undone. At least one copy of each duplicate group will be preserved.`, async () => {
        await runCleanup('duplicates', paths);
        selectedDuplicates.clear();
        updateDupSelectionUI();
    });
}

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------
async function loadHistory() {
    try {
        const data = await apiFetch('/history');
        renderHistory(data.scans, data.cleanups);
    } catch (err) {
        showError('Failed to load history: ' + err.message);
    }
}

function renderHistory(scans, cleanups) {
    let html = '';

    html += '<div class="pc-card"><div class="pc-card-header"><span class="pc-card-icon">&#128198;</span><div><h3 class="pc-card-title">Scan History</h3><p class="pc-card-subtitle">Previous scan operations</p></div></div>';
    if (!scans || scans.length === 0) {
        html += '<p style="color:var(--text-muted); font-size:0.88rem;">No scans yet.</p>';
    } else {
        html += '<div class="pc-table-wrap"><table class="pc-table"><thead><tr><th>Scan ID</th><th>Type</th><th>Platform</th><th>Status</th><th>Files</th><th>Space</th><th>Date</th></tr></thead><tbody>';
        scans.forEach(s => {
            html += `<tr>
                <td>${escapeHtml(s.scanId)}</td>
                <td>${escapeHtml(s.scanType)}</td>
                <td>${escapeHtml(s.platform)}</td>
                <td><span class="pc-list-badge">${s.status}</span></td>
                <td>${s.filesFound || 0}</td>
                <td>${formatBytes(s.spaceRecoverableBytes || 0)}</td>
                <td>${formatDate(s.startedAt)}</td>
            </tr>`;
        });
        html += '</tbody></table></div>';
    }
    html += '</div>';

    html += '<div class="pc-card"><div class="pc-card-header"><span class="pc-card-icon">&#128465;</span><div><h3 class="pc-card-title">Cleanup History</h3><p class="pc-card-subtitle">Previous cleanup operations</p></div></div>';
    if (!cleanups || cleanups.length === 0) {
        html += '<p style="color:var(--text-muted); font-size:0.88rem;">No cleanups yet.</p>';
    } else {
        html += '<div class="pc-table-wrap"><table class="pc-table"><thead><tr><th>Cleanup ID</th><th>Operation</th><th>Status</th><th>Deleted</th><th>Freed</th><th>Date</th></tr></thead><tbody>';
        cleanups.forEach(c => {
            html += `<tr>
                <td>${escapeHtml(c.cleanupId)}</td>
                <td>${escapeHtml(c.operationType)}</td>
                <td><span class="pc-list-badge">${c.status}</span></td>
                <td>${c.filesDeleted || 0}</td>
                <td>${formatBytes(c.spaceFreedBytes || 0)}</td>
                <td>${formatDate(c.startedAt)}</td>
            </tr>`;
        });
        html += '</tbody></table></div>';
    }
    html += '</div>';

    return html;
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------
function renderSettings() {
    return `
        <div class="pc-card">
            <div class="pc-card-header">
                <span class="pc-card-icon">&#128273;</span>
                <div><h3 class="pc-card-title">Agent Settings</h3><p class="pc-card-subtitle">Local companion agent configuration</p></div>
            </div>
            <div style="font-size:0.88rem; line-height:1.6;">
                <p><strong>Agent URL:</strong> <code id="pcAgentUrl">${escapeHtml(state.agentUrl || 'Not configured')}</code></p>
                <p><strong>Agent Connected:</strong> <span style="color:${state.agentConnected ? '#22c55e' : '#ef4444'}">${state.agentConnected ? 'Yes' : 'No'}</span></p>
                <p><strong>Agent Type:</strong> ${escapeHtml(state.agentType || 'none')}</p>
                <p><strong>Health:</strong> <span style="color:${state.healthStatus === 'connected' ? '#22c55e' : state.healthStatus === 'error' ? '#ef4444' : '#f59e0b'}">${state.healthStatus}</span></p>
                <p><strong>Platform:</strong> ${escapeHtml(state.platform)}</p>
                <p><strong>Mode:</strong> ${state.isCleanerMode ? 'Web Cleaner (mobile/browser only)' : 'PC Cleaner (full system)'}</p>
                <p><strong>Last Health Check:</strong> ${state.lastHealthCheck || '—'}</p>
            </div>
            <div style="margin-top:16px;">
                <button class="pc-btn pc-btn-outline pc-btn-sm" onclick="fetchStatus()">Refresh Status</button>
                <button class="pc-btn pc-btn-outline pc-btn-sm" onclick="startHealthCheck()">Restart Health Monitor</button>
            </div>
        </div>
        <div class="pc-card">
            <div class="pc-card-header">
                <span class="pc-card-icon">&#128204;</span>
                <div><h3 class="pc-card-title">Pair Windows Agent</h3><p class="pc-card-subtitle">Required for full system cleanup on Windows</p></div>
            </div>
            <div style="font-size:0.88rem; line-height:1.6;">
                <ol>
                    <li>Install the WEBZONEBW PC Cleaner Agent (Inno Setup installer).</li>
                    <li>Open this dashboard and click "Pair Windows Device".</li>
                    <li>An 8-character pairing code is shown — provide it to the agent.</li>
                    <li>The agent registers over HTTPS and begins polling for commands.</li>
                    <li>No inbound ports are opened; the server never connects to your 127.0.0.1.</li>
                </ol>
                <div class="pc-mode-notice warn">
                    <strong>Security:</strong> Pairing codes are single-use and expire after 10 minutes.
                    Device tokens are stored as SHA-256 hashes and rotated regularly.
                    Cleanup requires your explicit confirmation — nothing is deleted silently.
                </div>
                <div style="margin-top:12px;">
                    <button class="pc-btn pc-btn-outline pc-btn-sm" onclick="switchMode('dashboard')">View Paired Devices on Dashboard</button>
                </div>
            </div>
        </div>
        ${state.platform === 'android' ? `
        <div class="pc-card">
            <div class="pc-card-header">
                <span class="pc-card-icon">&#128247;</span>
                <div><h3 class="pc-card-title">Android Agent</h3><p class="pc-card-subtitle">OS-level cleanup for Android (native agent required)</p></div>
            </div>
            <div style="font-size:0.88rem; line-height:1.6;">
                <p><strong>Status:</strong> ${state.agentConnected && state.agentType === 'android-native' ? 'Connected' : 'Not connected'}</p>
                <div class="pc-mode-notice warn">
                    <strong>Important:</strong> Web Cleaner mode on Android can only clear browser/site storage.
                    OS-level Android cleaning (app caches, system temp, downloads) requires a properly installed
                    WebZoneBW Android Agent with accessibility/storage permissions. This web tool does NOT perform
                    OS-level cleaning unless the native agent is connected.
                </div>
            </div>
        </div>
        ` : ''}
    `;
}

// ---------------------------------------------------------------------------
// UI rendering
// ---------------------------------------------------------------------------
function render() {
    const views = {
        dashboard: renderDashboard,
        scan: renderScanView,
        cleanup: renderCleanupView,
        duplicates: renderDuplicatesView,
        history: () => renderHistory([]), // populated async
        settings: renderSettings
    };

    const viewFn = views[state.mode] || renderDashboard;
    els.content.innerHTML = viewFn();

    if (state.mode === 'history') loadHistory();

    // Mobile device management panel loads on every view (non-blocking).
    if (window.loadDevices) {
        window.loadDevices().catch(() => {});
    }

    // Update nav active state
    els.navItems.forEach(item => {
        item.classList.toggle('active', item.getAttribute('data-mode') === state.mode);
    });
}

function renderDashboard() {
    const connected = state.agentConnected && (state.platform === 'windows' || state.agentType === 'android-native');
    const isMobile = state.isCleanerMode;

    return `
        <div class="pc-metric-grid">
            <div class="pc-metric">
                <div class="pc-metric-label">Platform</div>
                <div class="pc-metric-value ${connected ? 'ok' : 'warn'}">${state.platform.toUpperCase()}</div>
            </div>
            <div class="pc-metric">
                <div class="pc-metric-label">Agent</div>
                <div class="pc-metric-value ${connected ? 'ok' : 'err'}">${connected ? 'Connected' : 'Disconnected'}</div>
            </div>
            <div class="pc-metric">
                <div class="pc-metric-label">Mode</div>
                <div class="pc-metric-value">${isMobile ? 'Web' : 'PC'}</div>
            </div>
            <div class="pc-metric">
                <div class="pc-metric-label">Last Scan</div>
                <div class="pc-metric-value">${state.scanId ? state.scanId : 'None'}</div>
            </div>
        </div>

        <div class="pc-mode-notice ${connected ? 'ok' : 'warn'}">
            ${connected
                ? 'PC Cleaner is ready. Run a scan to see cleanable files.'
                : state.platform === 'windows'
                    ? 'Local agent not connected. Install pc-cleaner-agent.py for full system cleanup.'
                    : 'Web Cleaner mode — browser/site storage cleanup only.'}
        </div>

        <div class="pc-btn-group">
            ${connected
                ? `<button class="pc-btn pc-btn-lava pc-btn-full" onclick="runScan('quick')">Quick Scan</button>`
                : `<button class="pc-btn pc-btn-outline pc-btn-full" onclick="runWebCleaner()">Run Web Cleaner</button>`}
        </div>

        ${state.scanResult ? `
            <div class="pc-card">
                <div class="pc-card-header">
                    <span class="pc-card-icon">&#128269;</span>
                    <div><h3 class="pc-card-title">Last Scan Results</h3><p class="pc-card-subtitle">${state.scanResult.platform} • ${state.scanResult.scanType}</p></div>
                </div>
                <div class="pc-scan-result">
                    <div class="pc-result-card">
                        <div class="pc-result-label">Files Found</div>
                        <div class="pc-result-value lava">${state.scanResult.filesFound || 0}</div>
                    </div>
                    <div class="pc-result-card">
                        <div class="pc-result-label">Recoverable Space</div>
                        <div class="pc-result-value ok">${formatBytes(state.scanResult.spaceRecoverableBytes || 0)}</div>
                    </div>
                </div>
                <div class="pc-btn-group" style="margin-top:12px;">
                    <button class="pc-btn pc-btn-outline pc-btn-sm" onclick="switchMode('cleanup')">Review Cleanup</button>
                </div>
            </div>
        ` : ''}
    `;
}

function renderScanView() {
    return `
        <div class="pc-btn-group" style="margin-bottom:16px; flex-wrap:wrap;">
            <button class="pc-btn pc-btn-lava" onclick="runScan('quick')">Quick Scan</button>
            ${state.platform === 'windows' && state.agentConnected
                ? `<button class="pc-btn pc-btn-outline" onclick="runScan('full')">Full Scan</button>
                   <button class="pc-btn pc-btn-outline" onclick="findDuplicates()">Find Duplicates</button>`
                : `<button class="pc-btn pc-btn-lava pc-btn-outline" onclick="runWebCleaner()">Run Web Cleaner</button>`}
        </div>
        <div class="pc-mode-notice info">
            Scanning is read-only. No files are deleted during a scan. Review results before cleanup.
        </div>
        ${state.scanResult ? `<div class="pc-card">${renderScanResult(state.scanResult)}</div>` : ''}
    `;
}

function renderCleanupView() {
    if (!state.scanResult) {
        return `<div class="pc-alert pc-alert-warn">No scan results available. Run a scan first.</div>`;
    }

    const cats = state.scanResult.categories || {};
    let html = '<h3 style="font-size:1rem; margin-bottom:12px;">Select Cleanup Operation</h3>';

    // Temp files
    if (cats.tempFiles && cats.tempFiles.length > 0) {
        html += `
            <div class="pc-card" style="margin-bottom:12px;">
                <div class="pc-card-header">
                    <span class="pc-card-icon">&#128465;</span>
                    <div>
                        <h3 class="pc-card-title">Temporary Files</h3>
                        <p class="pc-card-subtitle">${cats.tempFilesSummary?.files || 0} files • ${formatBytes(cats.tempFilesSummary?.bytes || 0)}</p>
                    </div>
                </div>
                <ul class="pc-list">
                    ${cats.tempFiles.map(item => `
                        <li class="pc-list-item">
                            <div class="pc-list-item-main">
                                <div>
                                    <div style="font-weight:600;">${escapeHtml(item.path)}</div>
                                    <div style="font-size:0.8rem; color:var(--text-muted);">${item.files} files • ${formatBytes(item.bytes)}</div>
                                </div>
                                <div style="font-size:0.78rem; color:var(--brand-lava); font-weight:700;">${formatBytes(item.bytes)}</div>
                            </div>
                            <button class="pc-btn pc-btn-sm pc-btn-lava" onclick="requestCleanup('temp-files')">Clean</button>
                        </li>
                    `).join('')}
                </ul>
            </div>
        `;
    }

    // Recycle Bin
    if (cats.recycleBin && cats.recycleBin.itemCount > 0) {
        html += `
            <div class="pc-card" style="margin-bottom:12px;">
                <div class="pc-card-header">
                    <span class="pc-card-icon">&#128465;</span>
                    <div>
                        <h3 class="pc-card-title">Recycle Bin</h3>
                        <p class="pc-card-subtitle">${cats.recycleBin.itemCount} items • ${formatBytes(cats.recycleBin.sizeBytes || 0)}</p>
                    </div>
                </div>
                <button class="pc-btn pc-btn-lava pc-btn-sm" onclick="requestCleanup('recycle-bin')">Empty Recycle Bin</button>
            </div>
        `;
    }

    if (!html.includes('pc-card')) {
        html = `<div class="pc-alert pc-alert-info">No cleanup targets found. Run a scan first.</div>`;
    }

    return html;
}

function renderDuplicatesView() {
    return `<div class="pc-alert pc-alert-info">Use the "Find Duplicates" button on the Scan page.</div>`;
}

// ---------------------------------------------------------------------------
// Navigation & mode switching
// ---------------------------------------------------------------------------
function setupNavigation() {
    els.navItems.forEach(item => {
        item.addEventListener('click', (e) => {
            e.preventDefault();
            const mode = item.getAttribute('data-mode');
            switchMode(mode);
        });
    });
}

function switchMode(mode) {
    state.mode = mode;
    render();
    // Scroll to top of content
    els.content.scrollTop = 0;
}

// ---------------------------------------------------------------------------
// Modals
// ---------------------------------------------------------------------------
function setupModals() {
    // Confirm modal
    els.confirmCancel.addEventListener('click', hideConfirm);
    let confirmCallback = null;
    els.confirmProceed.addEventListener('click', () => {
        hideConfirm();
        if (confirmCallback) {
            const cb = confirmCallback;
            confirmCallback = null;
            try { cb(); } catch (err) { console.error(err); }
        }
    });
    els.confirmOverlay.querySelector('.pc-modal-close').addEventListener('click', hideConfirm);
    els.confirmOverlay.addEventListener('click', (e) => {
        if (e.target === els.confirmOverlay) hideConfirm();
    });

    // Progress modal
    els.progressCancel.addEventListener('click', async () => {
        state.cancelRequested = true;
        cancelCurrentOperation();
        if (state.activeOperationId) {
            try {
                await apiFetch('/cancel', {
                    method: 'POST',
                    body: {
                        operationId: state.activeOperationId,
                        operationType: 'cleanup',
                        csrfToken: state.csrfToken
                    }
                });
            } catch (e) {
                // Cancel is best-effort; ignore errors
            }
        }
        showProgress(false);
    });

    // Result modal
    els.resultClose.addEventListener('click', () => {
        els.resultOverlay.classList.remove('visible');
        setTimeout(() => els.resultOverlay.removeAttribute('aria-hidden'), 300);
        els.resultOverlay.setAttribute('aria-hidden', 'true');
    });
    els.resultOverlay.querySelector('.pc-modal-close').addEventListener('click', () => {
        els.resultOverlay.classList.remove('visible');
        setTimeout(() => els.resultOverlay.removeAttribute('aria-hidden'), 300);
        els.resultOverlay.setAttribute('aria-hidden', 'true');
    });
    els.resultOverlay.addEventListener('click', (e) => {
        if (e.target === els.resultOverlay) {
            els.resultOverlay.classList.remove('visible');
            setTimeout(() => els.resultOverlay.removeAttribute('aria-hidden'), 300);
            els.resultOverlay.setAttribute('aria-hidden', 'true');
        }
    });
}

function showConfirm(title, message, callback) {
    els.confirmTitle.textContent = title;
    els.confirmMessage.textContent = message;
    els.confirmDetails.style.display = 'none';
    confirmCallback = callback || null;
    els.confirmOverlay.setAttribute('aria-hidden', 'false');
    setTimeout(() => els.confirmOverlay.classList.add('visible'), 10);
}

function hideConfirm() {
    els.confirmOverlay.classList.remove('visible');
    setTimeout(() => els.confirmOverlay.setAttribute('aria-hidden', 'true'), 300);
    confirmCallback = null;
}

function showProgress(show, title = '', message = '', pct = 0) {
    if (show) {
        els.progressTitle.textContent = title || 'Operation in Progress';
        els.progressMessage.textContent = message || '';
        els.progressBar.style.width = pct + '%';
        els.progressPct.textContent = pct + '%';
        els.progressOverlay.setAttribute('aria-hidden', 'false');
        setTimeout(() => els.progressOverlay.classList.add('visible'), 10);
    } else {
        els.progressOverlay.classList.remove('visible');
        setTimeout(() => els.progressOverlay.setAttribute('aria-hidden', 'true'), 300);
    }
}

function setProgress(pct, message, log) {
    if (els.progressBar) els.progressBar.style.width = pct + '%';
    if (els.progressPct) els.progressPct.textContent = pct + '%';
    if (message && els.progressMessage) els.progressMessage.textContent = message;
    if (log && els.progressLog) {
        els.progressLog.textContent += (els.progressLog.textContent ? '\n' : '') + log;
    }
}

function showResult(title, bodyHtml) {
    els.resultTitle.textContent = title;
    els.resultBody.innerHTML = bodyHtml;
    els.resultOverlay.setAttribute('aria-hidden', 'false');
    setTimeout(() => els.resultOverlay.classList.add('visible'), 10);
}

function showError(message) {
    showAlert(message, 'error');
}

function showAlert(message, type = 'info') {
    const alert = els.platformAlert;
    alert.className = 'pc-alert pc-alert-' + type;
    els.alertMessage.textContent = message;
    alert.style.display = 'flex';
    setTimeout(() => { alert.style.display = 'none'; }, 8000);
}

// (Mobile sidebar drawer and theme toggle are handled by the global
// js/script.js shared WebZoneBW sidebar — no local duplicates here.)

// ---------------------------------------------------------------------------
// Utilities
// ---------------------------------------------------------------------------
function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

function formatDate(iso) {
    if (!iso) return '—';
    return new Date(iso).toLocaleString();
}

function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

// Expose inline handlers for HTML onclick
window.runScan = runScan;
window.runWebCleaner = runWebCleaner;
window.findDuplicates = findDuplicates;
window.requestCleanup = requestCleanup;
window.toggleDuplicate = toggleDuplicate;
window.selectGroupDuplicates = selectGroupDuplicates;
window.deselectGroupDuplicates = deselectGroupDuplicates;
window.deleteSelectedDuplicates = deleteSelectedDuplicates;
window.switchMode = switchMode;
window.loadHistory = loadHistory;
window.fetchStatus = fetchStatus;
window.startHealthCheck = startHealthCheck;
window.stopHealthCheck = stopHealthCheck;

// Start
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
} else {
    init();
}
