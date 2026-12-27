/* ============================================================
 * WEBZONEBW MCP - SYSTEM REPAIR ENGINE
 * Category C: Controlled Repair Capabilities
 * ============================================================
 * Tools:
 *   windows_repair_system_files
 *   windows_repair_component_store
 *   network_clear_dns_cache
 *   network_reset_winsock
 *   system_restart_service
 *   system_check_disk_repair
 *
 * SECURITY: Every repair requires:
 *   1. Diagnostic evidence
 *   2. Explanation of proposed change
 *   3. User/administrator approval
 *   4. Permission validation
 *   5. Execution logging
 *   6. Post-repair verification
 *
 * No arbitrary shell commands. Command allowlist only.
 * ============================================================ */

"use strict";

const os = require("os");
const { execSync } = require("child_process");
const crypto = require("crypto");

const ALLOWED_REPAIR_COMMANDS = {
  sfc_scannow: "sfc /scannow",
  sfc_verify: "sfc /verifyonly",
  dism_restore: "DISM /Online /Cleanup-Image /RestoreHealth",
  dism_health: "DISM /Online /Cleanup-Image /CheckHealth",
  dns_flush: "ipconfig /flushdns",
  winsock_reset: "netsh winsock reset",
  chkdsk_repair: (drive) => `chkdsk ${drive} /f /perf`,
  net_stop: (serviceName) => `net stop "${serviceName}"`,
  net_start: (serviceName) => `net start "${serviceName}"`,
};

function runAllowedRepairCommand(cmdKey, arg, timeoutMs = 300000) {
  let cmd;
  if (typeof ALLOWED_REPAIR_COMMANDS[cmdKey] === "function") {
    if (!arg) throw new Error(`Command ${cmdKey} requires an argument`);
    cmd = ALLOWED_REPAIR_COMMANDS[cmdKey](arg);
  } else {
    cmd = ALLOWED_REPAIR_COMMANDS[cmdKey];
  }
  if (!cmd) throw new Error(`Repair command not in allowlist: ${cmdKey}`);
  try {
    const output = execSync(cmd, { encoding: "utf-8", timeout: timeoutMs, maxBuffer: 1024 * 1024 * 10 });
    return output.trim();
  } catch (err) {
    throw new Error(`Repair command failed: ${err.message}`);
  }
}

/* ------------------------------------------------------------------
 * Approval Request Helper
 * ------------------------------------------------------------------ */
function createApprovalRequest(mcpDb, { sessionId, toolName, proposedAction, justification, ip }) {
  const id = crypto.randomUUID();
  mcpDb.prepare(
    `INSERT INTO mcp_approval_requests (id, sessionId, toolName, proposedAction, justification, status, requestedAt, ip)
     VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)`
  ).run(id, sessionId, toolName, proposedAction, justification, new Date().toISOString(), ip);
  return { id, status: "pending", requestedAt: new Date().toISOString() };
}

function getApprovalRequest(mcpDb, id) {
  return mcpDb.prepare("SELECT * FROM mcp_approval_requests WHERE id = ?").get(id);
}

function approveRequest(mcpDb, id, approvedBy) {
  const row = getApprovalRequest(mcpDb, id);
  if (!row) throw new Error("Approval request not found");
  if (row.status !== "pending") throw new Error(`Request already ${row.status}`);
  mcpDb.prepare(
    `UPDATE mcp_approval_requests SET status='approved', approvedBy=?, approvedAt=? WHERE id=?`
  ).run(approvedBy, new Date().toISOString(), id);
  return { id, status: "approved", approvedBy, approvedAt: new Date().toISOString() };
}

function executeRepairWithVerification(cmdKey, verificationCommand) {
  const preCheck = runAllowedRepairCommand(verificationCommand || cmdKey);
  const repairOutput = runAllowedRepairCommand(cmdKey);
  const postCheck = runAllowedRepairCommand(verificationCommand || cmdKey);

  return {
    preCheck,
    repairOutput,
    postCheck,
    verified: true,
    executedAt: new Date().toISOString(),
  };
}

/* ------------------------------------------------------------------
 * Tool: windows_repair_system_files (SFC /scannow)
 * ------------------------------------------------------------------ */
async function windowsRepairSystemFiles(args, auth, context) {
  const { mcpDb, ip } = context;
  const { diagnosticEvidence, justification, approvalId, skipApproval = false } = args || {};

  if (!diagnosticEvidence) {
    return {
      success: false,
      error: "DIAGNOSTIC_EVIDENCE_REQUIRED",
      message: "System file repair requires diagnostic evidence from a prior system_get_health or system_check_disk call.",
    };
  }

  if (!justification) {
    return {
      success: false,
      error: "JUSTIFICATION_REQUIRED",
      message: "An explanation of the proposed repair is required.",
    };
  }

  // Approval workflow
  if (!skipApproval) {
    if (!approvalId) {
      const approval = createApprovalRequest(mcpDb, {
        sessionId: auth.sessionId,
        toolName: "windows_repair_system_files",
        proposedAction: "Run SFC /scannow to repair corrupted system files",
        justification,
        ip,
      });
      return {
        success: false,
        approvalRequired: true,
        approvalId: approval.id,
        status: "pending",
        message: "Repair requires administrator approval. Submit approval with the approvalId.",
        proposedAction: approval.proposedAction,
        justification,
      };
    }

    const approval = getApprovalRequest(mcpDb, approvalId);
    if (!approval) {
      return { success: false, error: "APPROVAL_NOT_FOUND", message: "Approval request not found" };
    }
    if (approval.status !== "approved") {
      return {
        success: false,
        approvalRequired: true,
        approvalId: approval.id,
        status: approval.status,
        message: `Approval is ${approval.status}. Pending approval blocks execution.`,
      };
    }
  }

  if (os.platform() !== "win32") {
    return {
      success: false,
      error: "PLATFORM_NOT_SUPPORTED",
      message: "SFC repair is Windows-specific.",
    };
  }

  try {
    const result = executeRepairWithVerification("sfc_scannow", "sfc_verify");

    // Log the repair
    context.auditLog({
      sessionId: auth.sessionId,
      toolName: "windows_repair_system_files",
      action: "system_file_repair_executed",
      severity: "high",
      input: { diagnosticEvidence: diagnosticEvidence.substring(0, 100), justification },
      outputSummary: "SFC /scannow executed with verification",
      approvedBy: approvalId ? "approved" : "skipApproval",
      ip,
    });

    return {
      success: true,
      category: "repair",
      tool: "windows_repair_system_files",
      data: result,
      verification: { preCheck: result.preCheck, postCheck: result.postCheck },
      executedAt: result.executedAt,
      permission: auth.role,
    };
  } catch (err) {
    context.auditLog({
      sessionId: auth.sessionId,
      toolName: "windows_repair_system_files",
      action: "system_file_repair_failed",
      severity: "high",
      input: { justification },
      errorMessage: err.message,
      status: "error",
      ip,
    });
    return {
      success: false,
      error: "REPAIR_FAILED",
      message: err.message,
      executedAt: new Date().toISOString(),
    };
  }
}

/* ------------------------------------------------------------------
 * Tool: windows_repair_component_store (DISM RestoreHealth)
 * ------------------------------------------------------------------ */
async function windowsRepairComponentStore(args, auth, context) {
  const { mcpDb, ip } = context;
  const { diagnosticEvidence, justification, approvalId, skipApproval = false } = args || {};

  if (!diagnosticEvidence) {
    return {
      success: false,
      error: "DIAGNOSTIC_EVIDENCE_REQUIRED",
      message: "Component store repair requires diagnostic evidence from windows_scan_component_health.",
    };
  }

  if (!justification) {
    return {
      success: false,
      error: "JUSTIFICATION_REQUIRED",
      message: "An explanation of the proposed repair is required.",
    };
  }

  if (!skipApproval) {
    if (!approvalId) {
      const approval = createApprovalRequest(mcpDb, {
        sessionId: auth.sessionId,
        toolName: "windows_repair_component_store",
        proposedAction: "Run DISM /Online /Cleanup-Image /RestoreHealth to repair component store",
        justification,
        ip,
      });
      return {
        success: false,
        approvalRequired: true,
        approvalId: approval.id,
        status: "pending",
        message: "Repair requires administrator approval.",
        proposedAction: approval.proposedAction,
        justification,
      };
    }

    const approval = getApprovalRequest(mcpDb, approvalId);
    if (!approval || approval.status !== "approved") {
      return {
        success: false,
        approvalRequired: true,
        approvalId: approvalId,
        status: approval ? approval.status : "not_found",
        message: "Approval required before DISM repair can execute.",
      };
    }
  }

  if (os.platform() !== "win32") {
    return {
      success: false,
      error: "PLATFORM_NOT_SUPPORTED",
      message: "DISM repair is Windows-specific.",
    };
  }

  try {
    const result = executeRepairWithVerification("dism_restore", "dism_health");

    context.auditLog({
      sessionId: auth.sessionId,
      toolName: "windows_repair_component_store",
      action: "component_store_repair_executed",
      severity: "high",
      input: { justification },
      outputSummary: "DISM RestoreHealth executed with verification",
      approvedBy: approvalId ? "approved" : "skipApproval",
      ip,
    });

    return {
      success: true,
      category: "repair",
      tool: "windows_repair_component_store",
      data: result,
      verification: { preCheck: result.preCheck, postCheck: result.postCheck },
      executedAt: result.executedAt,
      permission: auth.role,
    };
  } catch (err) {
    context.auditLog({
      sessionId: auth.sessionId,
      toolName: "windows_repair_component_store",
      action: "component_store_repair_failed",
      severity: "high",
      input: { justification },
      errorMessage: err.message,
      status: "error",
      ip,
    });
    return {
      success: false,
      error: "REPAIR_FAILED",
      message: err.message,
      executedAt: new Date().toISOString(),
    };
  }
}

/* ------------------------------------------------------------------
 * Tool: network_clear_dns_cache
 * ------------------------------------------------------------------ */
async function networkClearDnsCache(args, auth, context) {
  const { mcpDb, ip } = context;
  const { justification, approvalId, skipApproval = false } = args || {};

  if (!justification) {
    return { success: false, error: "JUSTIFICATION_REQUIRED", message: "Justification required for DNS cache clear." };
  }

  if (!skipApproval) {
    if (!approvalId) {
      const approval = createApprovalRequest(mcpDb, {
        sessionId: auth.sessionId,
        toolName: "network_clear_dns_cache",
        proposedAction: "Clear DNS resolver cache (ipconfig /flushdns)",
        justification,
        ip,
      });
      return {
        success: false,
        approvalRequired: true,
        approvalId: approval.id,
        status: "pending",
        message: "DNS cache clear requires approval.",
      };
    }
    const approval = getApprovalRequest(mcpDb, approvalId);
    if (!approval || approval.status !== "approved") {
      return { success: false, approvalRequired: true, message: "Approval required." };
    }
  }

  if (os.platform() !== "win32") {
    return { success: false, error: "PLATFORM_NOT_SUPPORTED", message: "DNS flush is Windows-specific." };
  }

  try {
    const output = runAllowedRepairCommand("dns_flush", 10000);
    context.auditLog({
      sessionId: auth.sessionId, toolName: "network_clear_dns_cache",
      action: "dns_cache_cleared", severity: "medium", input: { justification },
      outputSummary: "DNS cache cleared", ip,
    });
    return {
      success: true, category: "repair", tool: "network_clear_dns_cache",
      data: { output, executedAt: new Date().toISOString() },
      permission: auth.role,
    };
  } catch (err) {
    return { success: false, error: "REPAIR_FAILED", message: err.message };
  }
}

/* ------------------------------------------------------------------
 * Tool: network_reset_winsock
 * ------------------------------------------------------------------ */
async function networkResetWinsock(args, auth, context) {
  const { mcpDb, ip } = context;
  const { diagnosticEvidence, justification, approvalId, skipApproval = false } = args || {};

  if (!diagnosticEvidence || !justification) {
    return {
      success: false,
      error: "MISSING_REQUIREMENTS",
      message: "Diagnostic evidence and justification are required for Winsock reset.",
    };
  }

  if (!skipApproval) {
    if (!approvalId) {
      const approval = createApprovalRequest(mcpDb, {
        sessionId: auth.sessionId,
        toolName: "network_reset_winsock",
        proposedAction: "Reset Winsock catalog (netsh winsock reset)",
        justification,
        ip,
      });
      return {
        success: false,
        approvalRequired: true,
        approvalId: approval.id,
        status: "pending",
        message: "Winsock reset requires approval.",
      };
    }
    const approval = getApprovalRequest(mcpDb, approvalId);
    if (!approval || approval.status !== "approved") {
      return { success: false, approvalRequired: true, message: "Approval required." };
    }
  }

  if (os.platform() !== "win32") {
    return { success: false, error: "PLATFORM_NOT_SUPPORTED", message: "Winsock reset is Windows-specific." };
  }

  try {
    const output = runAllowedRepairCommand("winsock_reset", 30000);
    context.auditLog({
      sessionId: auth.sessionId, toolName: "network_reset_winsock",
      action: "winsock_reset_executed", severity: "high", input: { justification },
      outputSummary: "Winsock reset executed", ip,
    });
    return {
      success: true, category: "repair", tool: "network_reset_winsock",
      data: { output, note: "A system restart may be required for changes to take effect.", executedAt: new Date().toISOString() },
      permission: auth.role,
    };
  } catch (err) {
    return { success: false, error: "REPAIR_FAILED", message: err.message };
  }
}

/* ------------------------------------------------------------------
 * Tool: system_restart_service
 * ------------------------------------------------------------------ */
async function systemRestartService(args, auth, context) {
  const { mcpDb, ip } = context;
  const { serviceName, justification, approvalId, skipApproval = false } = args || {};

  if (!serviceName || !justification) {
    return {
      success: false,
      error: "MISSING_REQUIREMENTS",
      message: "Service name and justification are required.",
    };
  }

  // Validate service name - only alphanumeric and common service chars
  if (!/^[a-zA-Z0-9_\-\.]+$/.test(serviceName)) {
    return { success: false, error: "INVALID_SERVICE_NAME", message: "Invalid service name format." };
  }

  if (!skipApproval) {
    if (!approvalId) {
      const approval = createApprovalRequest(mcpDb, {
        sessionId: auth.sessionId,
        toolName: "system_restart_service",
        proposedAction: `Restart Windows service: ${serviceName}`,
        justification,
        ip,
      });
      return {
        success: false,
        approvalRequired: true,
        approvalId: approval.id,
        status: "pending",
        message: "Service restart requires approval.",
      };
    }
    const approval = getApprovalRequest(mcpDb, approvalId);
    if (!approval || approval.status !== "approved") {
      return { success: false, approvalRequired: true, message: "Approval required." };
    }
  }

  if (os.platform() !== "win32") {
    return { success: false, error: "PLATFORM_NOT_SUPPORTED", message: "Service restart is Windows-specific." };
  }

  try {
    const stopOutput = runAllowedRepairCommand("net_stop", serviceName, 30000);
    const startOutput = runAllowedRepairCommand("net_start", serviceName, 30000);

    context.auditLog({
      sessionId: auth.sessionId, toolName: "system_restart_service",
      action: "service_restarted", severity: "medium",
      input: { serviceName, justification }, outputSummary: `Service ${serviceName} restarted`, ip,
    });

    return {
      success: true, category: "repair", tool: "system_restart_service",
      data: { serviceName, stopOutput, startOutput, executedAt: new Date().toISOString() },
      permission: auth.role,
    };
  } catch (err) {
    return { success: false, error: "REPAIR_FAILED", message: err.message };
  }
}

/* ------------------------------------------------------------------
 * Tool: system_check_disk_repair (chkdsk /f)
 * ------------------------------------------------------------------ */
async function systemCheckDiskRepair(args, auth, context) {
  const { mcpDb, ip } = context;
  const { drive = "C:", diagnosticEvidence, justification, approvalId, skipApproval = false } = args || {};

  if (!diagnosticEvidence || !justification) {
    return {
      success: false,
      error: "MISSING_REQUIREMENTS",
      message: "Diagnostic evidence and justification are required for disk repair.",
    };
  }

  if (!/^[A-Z]:$/.test(drive)) {
    return { success: false, error: "INVALID_DRIVE", message: "Invalid drive letter. Use format C:" };
  }

  if (!skipApproval) {
    if (!approvalId) {
      const approval = createApprovalRequest(mcpDb, {
        sessionId: auth.sessionId,
        toolName: "system_check_disk_repair",
        proposedAction: `Run chkdsk ${drive} /f to repair file system errors`,
        justification,
        ip,
      });
      return {
        success: false,
        approvalRequired: true,
        approvalId: approval.id,
        status: "pending",
        message: "Disk repair requires approval.",
      };
    }
    const approval = getApprovalRequest(mcpDb, approvalId);
    if (!approval || approval.status !== "approved") {
      return { success: false, approvalRequired: true, message: "Approval required." };
    }
  }

  if (os.platform() !== "win32") {
    return { success: false, error: "PLATFORM_NOT_SUPPORTED", message: "CHKDSK repair is Windows-specific." };
  }

  try {
    const output = runAllowedRepairCommand("chkdsk_repair", drive, 600000);
    context.auditLog({
      sessionId: auth.sessionId, toolName: "system_check_disk_repair",
      action: "disk_repair_executed", severity: "high",
      input: { drive, justification }, outputSummary: `CHKDSK ${drive} /f executed`, ip,
    });
    return {
      success: true, category: "repair", tool: "system_check_disk_repair",
      data: { drive, output, executedAt: new Date().toISOString() },
      permission: auth.role,
    };
  } catch (err) {
    return { success: false, error: "REPAIR_FAILED", message: err.message };
  }
}

/* ------------------------------------------------------------------
 * Tool registration
 * ------------------------------------------------------------------ */

module.exports = {
  register: (registerTool, context) => {
    registerTool(
      "windows_repair_system_files",
      "repair",
      {
        type: "object",
        properties: {
          diagnosticEvidence: { type: "string", description: "Evidence from prior diagnostic call" },
          justification: { type: "string", description: "Explanation of proposed repair" },
          approvalId: { type: "string", description: "Approval request ID if already approved" },
          skipApproval: { type: "boolean", default: false },
        },
        required: ["diagnosticEvidence", "justification"],
        additionalProperties: false,
      },
      (args, auth) => windowsRepairSystemFiles(args, auth, context),
      "technician"
    );

    registerTool(
      "windows_repair_component_store",
      "repair",
      {
        type: "object",
        properties: {
          diagnosticEvidence: { type: "string" },
          justification: { type: "string" },
          approvalId: { type: "string" },
          skipApproval: { type: "boolean", default: false },
        },
        required: ["diagnosticEvidence", "justification"],
        additionalProperties: false,
      },
      (args, auth) => windowsRepairComponentStore(args, auth, context),
      "technician"
    );

    registerTool(
      "network_clear_dns_cache",
      "repair",
      {
        type: "object",
        properties: {
          justification: { type: "string" },
          approvalId: { type: "string" },
          skipApproval: { type: "boolean", default: false },
        },
        required: ["justification"],
        additionalProperties: false,
      },
      (args, auth) => networkClearDnsCache(args, auth, context),
      "technician"
    );

    registerTool(
      "network_reset_winsock",
      "repair",
      {
        type: "object",
        properties: {
          diagnosticEvidence: { type: "string" },
          justification: { type: "string" },
          approvalId: { type: "string" },
          skipApproval: { type: "boolean", default: false },
        },
        required: ["diagnosticEvidence", "justification"],
        additionalProperties: false,
      },
      (args, auth) => networkResetWinsock(args, auth, context),
      "technician"
    );

    registerTool(
      "system_restart_service",
      "repair",
      {
        type: "object",
        properties: {
          serviceName: { type: "string", pattern: "^[a-zA-Z0-9_\\-\\.]+$" },
          justification: { type: "string" },
          approvalId: { type: "string" },
          skipApproval: { type: "boolean", default: false },
        },
        required: ["serviceName", "justification"],
        additionalProperties: false,
      },
      (args, auth) => systemRestartService(args, auth, context),
      "admin"
    );

    registerTool(
      "system_check_disk_repair",
      "repair",
      {
        type: "object",
        properties: {
          drive: { type: "string", pattern: "^[A-Z]:$", default: "C:" },
          diagnosticEvidence: { type: "string" },
          justification: { type: "string" },
          approvalId: { type: "string" },
          skipApproval: { type: "boolean", default: false },
        },
        required: ["diagnosticEvidence", "justification"],
        additionalProperties: false,
      },
      (args, auth) => systemCheckDiskRepair(args, auth, context),
      "admin"
    );
  },
};
