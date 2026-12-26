/* ============================================================
 * WEBZONEBW MCP - NETWORK INFRASTRUCTURE DIAGNOSTICS
 * Category B: Network Diagnostics (Read-Only)
 * ============================================================
 * Tools:
 *   network_get_ip_configuration
 *   network_test_connectivity
 *   network_test_dns
 *   network_trace_route
 *   network_get_adapter_status
 *
 * All tools are read-only. No modifications to network config.
 * ============================================================ */

"use strict";

const os = require("os");
const dns = require("dns");
const net = require("net");
const { execSync } = require("child_process");

const ALLOWED_COMMANDS = {
  ipconfig: "ipconfig /all",
  ping: (host) => `ping -n 4 ${host}`,
  tracert: (host) => `tracert -h 15 -w 3000 ${host}`,
  netstat: "netstat -e",
  nslookup: (host) => `nslookup ${host}`,
  dhcp_status: "ipconfig /all | findstr /i dhcp",
  adapter_status: "wmic nicadapter get name,netconnectionstatus,netconnectionid,speed,macaddress /format:list",
};

function runAllowedCommand(cmdKey, arg, timeoutMs = 20000) {
  let cmd;
  if (typeof ALLOWED_COMMANDS[cmdKey] === "function") {
    if (!arg) throw new Error(`Command ${cmdKey} requires an argument`);
    cmd = ALLOWED_COMMANDS[cmdKey](arg);
  } else {
    cmd = ALLOWED_COMMANDS[cmdKey];
  }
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

function parseIPv4(text) {
  const regex = /\b(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})\b/g;
  const matches = [];
  let m;
  while ((m = regex.exec(text)) !== null) {
    matches.push(m[1]);
  }
  return matches;
}

/* ------------------------------------------------------------------
 * Tool: network_get_ip_configuration
 * ------------------------------------------------------------------ */
async function networkGetIpConfiguration(args, auth) {
  const result = {
    platform: os.platform(),
    timestamp: new Date().toISOString(),
  };

  if (os.platform() !== "win32") {
    const ifaces = os.networkInterfaces();
    result.interfaces = {};
    for (const [name, addrs] of Object.entries(ifaces)) {
      result.interfaces[name] = addrs.filter(a => a.family === "IPv4").map(a => ({
        address: a.address,
        netmask: a.netmask,
        mac: a.mac,
      }));
    }
    return { success: true, category: "network", tool: "network_get_ip_configuration", data: result, permission: auth.role, executedAt: new Date().toISOString() };
  }

  try {
    const ipconfig = runAllowedCommand("ipconfig");
    result.raw = ipconfig;
    result.ipv4Addresses = parseIPv4(ipconfig);

    const adapters = [];
    const sections = ipconfig.split(/\r?\n\r?\n(?:Windows IP Configuration|Ethernet|Wireless|PPP|Tunnel)/);
    const sections2 = ipconfig.split(/\r?\n(?=\S.*adapter)/i);
    for (const section of sections2) {
      if (section.includes("adapter")) {
        const kv = parseKeyValue(section);
        if (kv["Connection-specific DNS Suffix"] || kv["IPv4 Address"]) {
          adapters.push(kv);
        }
      }
    }
    result.adapters = adapters;

    const dhcp = runAllowedCommand("dhcp_status");
    result.dhcpInfo = dhcp;
  } catch (e) {
    result.error = e.message;
  }

  return { success: true, category: "network", tool: "network_get_ip_configuration", data: result, permission: auth.role, executedAt: new Date().toISOString() };
}

/* ------------------------------------------------------------------
 * Tool: network_test_connectivity
 * ------------------------------------------------------------------ */
async function networkTestConnectivity(args, auth) {
  const { host = "1.1.1.1", count = 4 } = args || {};

  validateHost(host);

  const result = {
    target: host,
    count,
    timestamp: new Date().toISOString(),
    platform: os.platform(),
  };

  if (os.platform() !== "win32") {
    result.info = "Ping test is Windows-specific";
    return { success: true, category: "network", tool: "network_test_connectivity", data: result, permission: auth.role, executedAt: new Date().toISOString() };
  }

  try {
    const pingOutput = runAllowedCommand("ping", host);
    result.raw = pingOutput;

    const lines = pingOutput.split(/\r?\n/);
    let successCount = 0;
    let failCount = 0;
    let avgMs = null;

    for (const line of lines) {
      if (line.includes("Reply from")) successCount++;
      if (line.includes("Request timed out") || line.includes("Destination host unreachable")) failCount++;
      const avgMatch = line.match(/Average = (\d+)ms/);
      if (avgMatch) avgMs = parseInt(avgMatch[1], 10);
    }

    result.results = { success: successCount, failed: failCount, total: count };
    result.averageMs = avgMs;
    result.status = failCount === 0 ? "reachable" : (successCount > 0 ? "partial" : "unreachable");
  } catch (e) {
    result.error = e.message;
    result.status = "error";
  }

  return { success: true, category: "network", tool: "network_test_connectivity", data: result, permission: auth.role, executedAt: new Date().toISOString() };
}

function validateHost(host) {
  if (!host || typeof host !== "string") throw new Error("Host is required");
  if (host.length > 253) throw new Error("Host too long");
  if (/[;&|`$(){}\[\]]/.test(host)) throw new Error("Host contains invalid characters");
  const ipv4Regex = /^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/;
  const hostnameRegex = /^[a-zA-Z0-9]([a-zA-Z0-9\-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9\-]{0,61}[a-zA-Z0-9])?)*$/;
  if (!ipv4Regex.test(host) && !hostnameRegex.test(host)) {
    throw new Error("Invalid host format");
  }
}

/* ------------------------------------------------------------------
 * Tool: network_test_dns
 * ------------------------------------------------------------------ */
async function networkTestDns(args, auth) {
  const { host = "google.com", recordType = "A" } = args || {};

  validateHost(host);

  const result = {
    target: host,
    recordType,
    timestamp: new Date().toISOString(),
    platform: os.platform(),
  };

  try {
    const start = Date.now();
    const addresses = await dnsPromisesResolve(host, recordType);
    const duration = Date.now() - start;

    result.addresses = addresses;
    result.durationMs = duration;
    result.status = addresses.length > 0 ? "resolved" : "failed";

    const nslookup = runAllowedCommand("nslookup", host);
    result.raw = nslookup;
  } catch (e) {
    result.error = e.message;
    result.status = "error";
  }

  return { success: true, category: "network", tool: "network_test_dns", data: result, permission: auth.role, executedAt: new Date().toISOString() };
}

function dnsPromisesResolve(host, type) {
  return new Promise((resolve, reject) => {
    dns.resolve(host, type, (err, addresses) => {
      if (err) reject(err);
      else resolve(addresses || []);
    });
  });
}

/* ------------------------------------------------------------------
 * Tool: network_trace_route
 * ------------------------------------------------------------------ */
async function networkTraceRoute(args, auth) {
  const { host = "1.1.1.1" } = args || {};

  validateHost(host);

  const result = {
    target: host,
    timestamp: new Date().toISOString(),
    platform: os.platform(),
  };

  if (os.platform() !== "win32") {
    result.info = "Traceroute is Windows-specific";
    return { success: true, category: "network", tool: "network_trace_route", data: result, permission: auth.role, executedAt: new Date().toISOString() };
  }

  try {
    const tracertOutput = runAllowedCommand("tracert", host);
    result.raw = tracertOutput;

    const hops = [];
    const lines = tracertOutput.split(/\r?\n/);
    for (const line of lines) {
      const hopMatch = line.match(/^\s*(\d+)\s+/);
      if (hopMatch) {
        const ips = parseIPv4(line);
        hops.push({ hop: parseInt(hopMatch[1], 10), line: line.trim(), ips });
      }
    }
    result.hops = hops;
    result.totalHops = hops.length;
  } catch (e) {
    result.error = e.message;
  }

  return { success: true, category: "network", tool: "network_trace_route", data: result, permission: auth.role, executedAt: new Date().toISOString() };
}

/* ------------------------------------------------------------------
 * Tool: network_get_adapter_status
 * ------------------------------------------------------------------ */
async function networkGetAdapterStatus(args, auth) {
  const result = {
    platform: os.platform(),
    timestamp: new Date().toISOString(),
  };

  if (os.platform() !== "win32") {
    const ifaces = os.networkInterfaces();
    result.interfaces = [];
    for (const [name, addrs] of Object.entries(ifaces)) {
      result.interfaces.push({ name, addresses: addrs });
    }
    return { success: true, category: "network", tool: "network_get_adapter_status", data: result, permission: auth.role, executedAt: new Date().toISOString() };
  }

  try {
    const adapterOutput = runAllowedCommand("adapter_status");
    result.raw = adapterOutput;
    const adapters = parseAdapterList(adapterOutput);
    result.adapters = adapters;
    result.totalAdapters = adapters.length;
    result.activeAdapters = adapters.filter(a => a.NetConnectionStatus && a.NetConnectionStatus !== "0").length;
  } catch (e) {
    result.error = e.message;
  }

  return { success: true, category: "network", tool: "network_get_adapter_status", data: result, permission: auth.role, executedAt: new Date().toISOString() };
}

function parseAdapterList(output) {
  const adapters = [];
  const blocks = output.split(/\r?\n\r?\n/);
  for (const block of blocks) {
    const kv = parseKeyValue(block);
    if (kv.Name) {
      adapters.push(kv);
    }
  }
  return adapters;
}

/* ------------------------------------------------------------------
 * Tool registration
 * ------------------------------------------------------------------ */

module.exports = {
  register: (registerTool) => {
    registerTool(
      "network_get_ip_configuration",
      "network",
      {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      networkGetIpConfiguration,
      "viewer"
    );

    registerTool(
      "network_test_connectivity",
      "network",
      {
        type: "object",
        properties: {
          host: { type: "string", pattern: "^[a-zA-Z0-9][a-zA-Z0-9\\-._]*$", default: "1.1.1.1" },
          count: { type: "integer", minimum: 1, maximum: 10, default: 4 },
        },
        additionalProperties: false,
      },
      networkTestConnectivity,
      "viewer"
    );

    registerTool(
      "network_test_dns",
      "network",
      {
        type: "object",
        properties: {
          host: { type: "string", pattern: "^[a-zA-Z0-9][a-zA-Z0-9\\-._]*$", default: "google.com" },
          recordType: { type: "string", enum: ["A", "AAAA", "CNAME", "MX"], default: "A" },
        },
        additionalProperties: false,
      },
      networkTestDns,
      "viewer"
    );

    registerTool(
      "network_trace_route",
      "network",
      {
        type: "object",
        properties: {
          host: { type: "string", pattern: "^[a-zA-Z0-9][a-zA-Z0-9\\-._]*$", default: "1.1.1.1" },
        },
        additionalProperties: false,
      },
      networkTraceRoute,
      "technician"
    );

    registerTool(
      "network_get_adapter_status",
      "network",
      {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      networkGetAdapterStatus,
      "viewer"
    );
  },
};
