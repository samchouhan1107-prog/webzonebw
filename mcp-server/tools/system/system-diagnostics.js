/* ============================================================
 * WEBZONEBW MCP - SYSTEM DIAGNOSTICS TOOLS
 * Category A: Windows System Diagnostics (Read-Only)
 * ============================================================
 * Tools:
 *   system_get_information
 *   system_get_health
 *   system_check_disk
 *
 * All tools are read-only. No modifications to the system.
 * ============================================================ */

"use strict";

const os = require("os");
const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

/* ------------------------------------------------------------------
 * Command allowlist (read-only diagnostics only)
 * ------------------------------------------------------------------ */
const ALLOWED_COMMANDS = {
  systeminfo: "systeminfo",
  ver: "ver",
  wmic_cpu: "wmic cpu get name,numberofcores,numberoflogicalprocessors,loadpercentage /format:list",
  wmic_mem: "wmic computersystem get totalphysicalmemory /format:list",
  wmic_os: "wmic os get name,version,buildnumber,osarchitecture /format:list",
  wmic_disk: "wmic logicaldisk get size,freespace,caption,filesystem /format:list",
  wmic_service: "wmic service where state='running' get name,displayname,startmode,state /format:list",
  event_log: "wevtutil qe System /c:20 /f:text /rd:true",
  sfc_verify: "sfc /verifyonly",
  dism_health: "DISM /Online /Cleanup-Image /CheckHealth",
  chkdsk_status: "chkdsk C: /scan /perf",
};

function runAllowedCommand(cmdKey, timeoutMs = 15000) {
  const cmd = ALLOWED_COMMANDS[cmdKey];
  if (!cmd) throw new Error(`Command not in allowlist: ${cmdKey}`);
  try {
    const output = execSync(cmd, { encoding: "utf-8", timeout: timeoutMs, maxBuffer: 1024 * 1024 });
    return output.trim();
  } catch (err) {
    return `Command execution failed: ${err.message}`;
  }
}

function parseKeyValue(output) {
  const result = {};
  const lines = output.split(/\r?\n/);
  for (const line of lines) {
    const match = line.match(/^([^:]+):\s*(.*)$/);
    if (match) {
      result[match[1].trim()] = match[2].trim();
    }
  }
  return result;
}

/* ------------------------------------------------------------------
 * Tool: system_get_information
 * ------------------------------------------------------------------ */
async function systemGetInformation(args, auth) {
  const { detailLevel = "standard" } = args || {};

  const info = {
    platform: os.platform(),
    arch: os.arch(),
    hostname: os.hostname(),
    uptime: Math.floor(os.uptime()),
    totalMemory: os.totalmem(),
    freeMemory: os.freemem(),
    cpus: os.cpus().length,
    cpuModel: os.cpus()[0] ? os.cpus()[0].model : "unknown",
    nodeVersion: process.version,
    mcpVersion: "1.0.0",
    timestamp: new Date().toISOString(),
  };

  if (detailLevel === "detailed" || detailLevel === "full") {
    const systeminfo = runAllowedCommand("systeminfo");
    const osInfo = runAllowedCommand("wmic_os");
    const cpuInfo = runAllowedCommand("wmic_cpu");
    const memInfo = runAllowedCommand("wmic_mem");

    info.systeminfo = systeminfo;
    info.os = parseKeyValue(osInfo);
    info.cpu = parseKeyValue(cpuInfo);
    info.memory = parseKeyValue(memInfo);
  }

  return {
    success: true,
    category: "system",
    tool: "system_get_information",
    data: info,
    permission: auth.role,
    executedAt: new Date().toISOString(),
  };
}

/* ------------------------------------------------------------------
 * Tool: system_get_health
 * ------------------------------------------------------------------ */
async function systemGetHealth(args, auth) {
  const { includeServices = true } = args || {};

  const health = {
    timestamp: new Date().toISOString(),
    platform: os.platform(),
    uptime: Math.floor(os.uptime()),
    memory: {
      total: os.totalmem(),
      free: os.freemem(),
      used: os.totalmem() - os.freemem(),
      usagePercent: Math.round(((os.totalmem() - os.freemem()) / os.totalmem()) * 100),
    },
    cpu: {
      count: os.cpus().length,
      model: os.cpus()[0] ? os.cpus()[0].model : "unknown",
      loadAvg: os.loadavg(),
    },
    status: "healthy",
  };

  const memUsagePercent = health.memory.usagePercent;
  const cpuLoad = health.cpu.loadAvg[0] || 0;

  if (memUsagePercent > 90 || cpuLoad > os.cpus().length * 2) {
    health.status = "warning";
  }
  if (memUsagePercent > 98 || cpuLoad > os.cpus().length * 4) {
    health.status = "critical";
  }

  if (includeServices && os.platform() === "win32") {
    try {
      const svcOutput = runAllowedCommand("wmic_service");
      const services = parseServiceList(svcOutput);
      health.services = {
        running: services.filter(s => s.State === "Running").length,
        stopped: services.filter(s => s.State !== "Running").length,
        total: services.length,
      };
    } catch (e) {
      health.services = { error: "Unable to retrieve service status" };
    }
  }

  return {
    success: true,
    category: "system",
    tool: "system_get_health",
    data: health,
    permission: auth.role,
    executedAt: new Date().toISOString(),
  };
}

function parseServiceList(output) {
  const services = [];
  const blocks = output.split(/\r?\n\r?\n/);
  for (const block of blocks) {
    const kv = parseKeyValue(block);
    if (kv.Name) {
      services.push(kv);
    }
  }
  return services;
}

/* ------------------------------------------------------------------
 * Tool: system_check_disk
 * ------------------------------------------------------------------ */
async function systemCheckDisk(args, auth) {
  const { drive = "C:" } = args || {};

  const result = {
    drive,
    timestamp: new Date().toISOString(),
    platform: os.platform(),
  };

  if (os.platform() !== "win32") {
    result.info = "Disk check is Windows-specific";
    return { success: true, category: "system", tool: "system_check_disk", data: result, permission: auth.role, executedAt: new Date().toISOString() };
  }

  try {
    const diskOutput = runAllowedCommand("wmic_disk");
    const disks = parseDiskList(diskOutput);
    const target = disks.find(d => d.Caption && d.Caption.toLowerCase() === drive.toLowerCase()) || disks[0];

    result.disks = disks;
    result.target = target;

    if (target) {
      const size = parseInt(target.Size, 10) || 0;
      const free = parseInt(target.FreeSpace, 10) || 0;
      const used = size - free;
      result.usage = {
        totalBytes: size,
        freeBytes: free,
        usedBytes: used,
        usagePercent: size > 0 ? Math.round((used / size) * 100) : 0,
      };

      if (result.usage.usagePercent > 90) {
        result.status = "warning";
        result.recommendation = "Disk space is low. Consider cleanup.";
      } else {
        result.status = "healthy";
      }
    }
  } catch (e) {
    result.error = e.message;
    result.status = "error";
  }

  return {
    success: true,
    category: "system",
    tool: "system_check_disk",
    data: result,
    permission: auth.role,
    executedAt: new Date().toISOString(),
  };
}

function parseDiskList(output) {
  const disks = [];
  const blocks = output.split(/\r?\n\r?\n/);
  for (const block of blocks) {
    const kv = parseKeyValue(block);
    if (kv.Caption) {
      disks.push(kv);
    }
  }
  return disks;
}

/* ------------------------------------------------------------------
 * Tool registration
 * ------------------------------------------------------------------ */

module.exports = {
  register: (registerTool) => {
    registerTool(
      "system_get_information",
      "system",
      {
        type: "object",
        properties: {
          detailLevel: { type: "string", enum: ["standard", "detailed", "full"], default: "standard" },
        },
        additionalProperties: false,
      },
      systemGetInformation,
      "viewer"
    );

    registerTool(
      "system_get_health",
      "system",
      {
        type: "object",
        properties: {
          includeServices: { type: "boolean", default: true },
        },
        additionalProperties: false,
      },
      systemGetHealth,
      "viewer"
    );

    registerTool(
      "system_check_disk",
      "system",
      {
        type: "object",
        properties: {
          drive: { type: "string", pattern: "^[A-Z]:$", default: "C:" },
        },
        additionalProperties: false,
      },
      systemCheckDisk,
      "viewer"
    );
  },
};
