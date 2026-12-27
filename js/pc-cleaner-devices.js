/* ============================================================
 * WEBZONEBW PC CLEANER — DEVICE MANAGEMENT (web client)
 * Phase 5: device pairing UI + command routing for native agents.
 *
 * Separation of modes is preserved:
 *   - Windows: local agent (unchanged path)
 *   - Android / iOS native agents: via device pairing + polling
 *   - Web Cleaner: browser-only (unchanged)
 * ============================================================ */

"use strict";

const PC_DEVICES_API = "/api/pc-cleaner";

const deviceState = {
    devices: [],
    pairingCode: null,
    pairingExpiresAt: null,
    selectedDeviceId: null,
    pollTimer: null
};

function esc(text) {
    const div = document.createElement("div");
    div.textContent = text == null ? "" : String(text);
    return div.innerHTML;
}

async function deviceApiFetch(path, options = {}) {
    const config = {
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        ...options
    };
    if (config.method === "POST" && window.pcCsrfToken) {
        config.headers["X-PC-CLEANER-CSRF"] = window.pcCsrfToken;
    }
    const res = await fetch(PC_DEVICES_API + path, config);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
    }
    return data;
}

/* ------------------------------------------------------------
 * Pairing
 * ------------------------------------------------------------ */

async function startPairing() {
    try {
        const data = await deviceApiFetch("/pairing/create", { method: "POST" });
        deviceState.pairingCode = data.pairingCode;
        deviceState.pairingExpiresAt = data.expiresAt;
        renderPairingPanel(data);
    } catch (err) {
        alert("Pairing failed: " + err.message);
    }
}

function renderPairingPanel(data) {
    const panel = document.getElementById("pcDevicePanel");
    if (!panel) return;
    panel.innerHTML = `
        <div class="pc-card">
            <div class="pc-card-header">
                <span class="pc-card-icon">&#128241;</span>
                <div>
                    <h3 class="pc-card-title">Pair a Mobile Device</h3>
                    <p class="pc-card-subtitle">Scan this code with the WebZoneBW agent app</p>
                </div>
            </div>
            <div class="pc-pairing-code">${esc(data.pairingCode)}</div>
            <p style="font-size:0.85rem; color:var(--text-muted);">
                Open the agent app, choose <strong>Pair device</strong>, and scan.
                This code expires at ${new Date(data.expiresAt).toLocaleTimeString()}
                and can only be used once.
            </p>
            <div class="pc-mode-notice info">
                The paired device talks to WebZoneBW over HTTPS and polls for
                commands. No local port is opened on your phone and no data
                is shared without your action.
            </div>
        </div>
    `;
}

/* ------------------------------------------------------------
 * Device list + capability display
 * ------------------------------------------------------------ */

const PLATFORM_LABELS = {
    android: "Android Native Agent",
    ios: "iOS Native Agent"
};

function deviceCapabilityLabel(cap) {
    const map = {
        "storage-analysis": "Storage analysis",
        "scan-saf": "Scan (user-picked folders)",
        "cleanup-saf": "Cleanup (user-picked folders)",
        "duplicates-saf": "Duplicate finder (picked folders)",
        "cache-inspect": "App cache inspection",
        "media-store": "Media inventory (read-only)",
        "app-storage-report": "App storage report",
        "user-approved-delete": "User-approved deletion",
        "app-cache": "App cache clean"
    };
    return map[cap] || cap;
}

async function loadDevices() {
    try {
        const data = await deviceApiFetch("/devices");
        deviceState.devices = data.devices || [];
        renderDeviceList();
    } catch (err) {
        const panel = document.getElementById("pcDevicePanel");
        if (panel) {
            panel.innerHTML = `<div class="pc-alert pc-alert-warn">Cannot load devices: ${esc(err.message)}</div>`;
        }
    }
}

function renderDeviceList() {
    const panel = document.getElementById("pcDevicePanel");
    if (!panel) return;

    if (deviceState.devices.length === 0) {
        panel.innerHTML = `
            <div class="pc-card">
                <div class="pc-card-header">
                    <span class="pc-card-icon">&#128241;</span>
                    <div>
                        <h3 class="pc-card-title">Mobile Devices</h3>
                        <p class="pc-card-subtitle">No devices paired yet</p>
                    </div>
                </div>
                <button class="pc-btn pc-btn-lava" onclick="startPairing()">Pair a device</button>
                <div class="pc-mode-notice info" style="margin-top:12px;">
                    Pair an Android or iOS device to enable native-agent features.
                    Mobile agents only access storage the OS lets them — nothing
                    is claimed beyond that.
                </div>
            </div>
        `;
        return;
    }

    let html = '<div class="pc-card"><div class="pc-card-header"><span class="pc-card-icon">&#128241;</span><div><h3 class="pc-card-title">Paired Devices</h3><p class="pc-card-subtitle">Native agents connected to your account</p></div></div>';
    html += '<div class="pc-device-list">';
    for (const d of deviceState.devices) {
        const status = d.online ? "online" : "offline";
        html += `
            <div class="pc-device-row" data-device="${esc(d.deviceId)}">
                <div class="pc-device-info">
                    <div class="pc-device-name">${esc(d.deviceName || d.deviceId)}</div>
                    <div class="pc-device-meta">
                        ${esc(PLATFORM_LABELS[d.platform] || d.platform)}
                        · ${esc(d.model || "unknown model")}
                        · ${esc(d.osVersion || "?")}
                        <span class="pc-device-status ${status}">${status}</span>
                    </div>
                    <div class="pc-device-caps">
                        ${(d.capabilities || []).map(c =>
                            `<span class="pc-cap-chip">${esc(deviceCapabilityLabel(c))}</span>`
                        ).join("")}
                    </div>
                </div>
                <div class="pc-device-actions">
                    <button class="pc-btn pc-btn-sm pc-btn-outline" onclick="runDeviceAnalysis('${esc(d.deviceId)}')">Analyze</button>
                    <button class="pc-btn pc-btn-sm pc-btn-lava" onclick="runDeviceScan('${esc(d.deviceId)}')">Scan</button>
                    <button class="pc-btn pc-btn-sm pc-btn-outline pc-btn-danger" onclick="revokeDevice('${esc(d.deviceId)}')">Revoke</button>
                </div>
            </div>
        `;
    }
    html += "</div>";
    html += '<div style="margin-top:12px;"><button class="pc-btn pc-btn-outline pc-btn-sm" onclick="startPairing()">Pair another device</button></div>';
    html += "</div>";
    panel.innerHTML = html;
}

/* ------------------------------------------------------------
 * Device commands
 * ------------------------------------------------------------ */

function pollCommandResult(commandId, onDone) {
    let attempts = 0;
    const timer = setInterval(async () => {
        attempts++;
        try {
            const data = await deviceApiFetch(`/device/command/${encodeURIComponent(commandId)}`);
            if (data.status === "completed" || data.status === "failed" ||
                data.status === "expired" || data.status === "cancelled") {
                clearInterval(timer);
                onDone(data);
            }
        } catch (err) {
            clearInterval(timer);
            onDone({ status: "failed", result: { error: err.message } });
        }
        if (attempts > 120) {  // 2 minutes max
            clearInterval(timer);
            onDone({ status: "failed", result: { error: "Timed out waiting for device." } });
        }
    }, 1000);
    deviceState.pollTimer = timer;
}

async function runDeviceAnalysis(deviceId) {
    try {
        const data = await deviceApiFetch("/device/command", {
            method: "POST",
            body: JSON.stringify({ deviceId, type: "storage-analysis" })
        });
        pollCommandResult(data.commandId, (res) => {
            if (res.status === "completed") {
                showResult("Storage Analysis", renderStorageAnalysis(res.result));
            } else {
                showError("Analysis failed: " + (res.result?.error || res.status));
            }
        });
    } catch (err) {
        showError("Command failed: " + err.message);
    }
}

async function runDeviceScan(deviceId) {
    try {
        const data = await deviceApiFetch("/device/command", {
            method: "POST",
            body: JSON.stringify({ deviceId, type: "scan" })
        });
        pollCommandResult(data.commandId, (res) => {
            if (res.status === "completed") {
                showResult("Device Scan", renderDeviceScanResult(res.result));
            } else {
                showError("Scan failed: " + (res.result?.error || res.status));
            }
        });
    } catch (err) {
        showError("Command failed: " + err.message);
    }
}

async function revokeDevice(deviceId) {
    if (!confirm("Revoke this device? Its agent will immediately lose access.")) return;
    try {
        await deviceApiFetch("/device/revoke", {
            method: "POST",
            body: JSON.stringify({ deviceId })
        });
        loadDevices();
    } catch (err) {
        showError("Revoke failed: " + err.message);
    }
}

/* ------------------------------------------------------------
 * Result renderers
 * ------------------------------------------------------------ */

function fmtBytes(bytes) {
    if (!bytes || bytes <= 0) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB", "TB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
}

function renderStorageAnalysis(result) {
    let html = '<div class="pc-scan-result">';
    const sandbox = result.appSandbox || {};
    html += `
        <div class="pc-result-card">
            <div class="pc-result-label">App cache</div>
            <div class="pc-result-value lava">${fmtBytes(sandbox.cacheBytes)}</div>
        </div>
        <div class="pc-result-card">
            <div class="pc-result-label">App files</div>
            <div class="pc-result-value">${fmtBytes(sandbox.filesBytes)}</div>
        </div>
    `;
    for (const v of result.volumes || []) {
        html += `
            <div class="pc-result-card">
                <div class="pc-result-label">Volume ${esc(v.path)}</div>
                <div class="pc-result-value">${fmtBytes(v.freeBytes)} free</div>
                <div style="font-size:0.8rem; color:var(--text-muted);">of ${fmtBytes(v.totalBytes)}</div>
            </div>
        `;
    }
    html += "</div>";
    html += '<div class="pc-mode-notice info">Numbers come from the connected device. Mobile agents can only report what their OS allows.</div>';
    return html;
}

function renderDeviceScanResult(result) {
    let html = `
        <div class="pc-scan-result">
            <div class="pc-result-card">
                <div class="pc-result-label">Items found</div>
                <div class="pc-result-value lava">${result.filesFound || 0}</div>
            </div>
            <div class="pc-result-card">
                <div class="pc-result-label">Recoverable</div>
                <div class="pc-result-value ok">${fmtBytes(result.spaceRecoverableBytes)}</div>
            </div>
        </div>
    `;
    const needsInput = result.categories?.duplicates?.status === "needs-user-input" ||
        result.needsUserInput;
    if (needsInput) {
        html += '<div class="pc-mode-notice warn">Some actions need you to pick folders in the agent app first.</div>';
    }
    return html;
}

window.startPairing = startPairing;
window.loadDevices = loadDevices;
window.runDeviceAnalysis = runDeviceAnalysis;
window.runDeviceScan = runDeviceScan;
window.revokeDevice = revokeDevice;
