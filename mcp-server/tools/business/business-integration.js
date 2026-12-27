/* ============================================================
 * WEBZONEBW MCP - BUSINESS INTEGRATION TOOLS
 * Category E: WebZoneBW Business Integration
 * ============================================================
 * Tools:
 *   services_get_catalog
 *   support_create_enquiry
 *
 * Controlled access to paid service catalogue and support.
 * No customer records exposed without authentication.
 * ============================================================ */

"use strict";

const crypto = require("crypto");
const uuidv4 = () => crypto.randomUUID();

const SERVICE_CATALOG = [
  {
    id: "computer-repair",
    name: "Computer/Laptop Repair",
    description: "Hardware and software diagnostics, repairs, and optimization for computers and laptops.",
    category: "Repair",
    priceType: "quote-based",
    requiresApproval: true,
  },
  {
    id: "software-setup",
    name: "Windows/Software Setup",
    description: "Installation, configuration, and setup of Windows and applications.",
    category: "Setup",
    priceType: "quote-based",
    requiresApproval: true,
  },
  {
    id: "windows-network-repair",
    name: "Windows & Network Repair Toolkit",
    description: "Practical Windows system maintenance and network troubleshooting. DISM, SFC, DNS, Winsock, CHKDSK.",
    category: "Repair",
    priceType: "quote-based",
    requiresApproval: true,
  },
  {
    id: "wifi-router",
    name: "Wi-Fi / Router Support",
    description: "Network connectivity, router configuration, and wireless signal issues.",
    category: "Network",
    priceType: "quote-based",
    requiresApproval: true,
  },
  {
    id: "router-switch",
    name: "Router / Switch Troubleshooting",
    description: "Professional network troubleshooting and configuration for home and business environments.",
    category: "Network",
    priceType: "quote-based",
    requiresApproval: true,
  },
  {
    id: "printer-network",
    name: "Printer / Network Setup",
    description: "Printer installation, network sharing, and peripheral setup.",
    category: "Setup",
    priceType: "quote-based",
    requiresApproval: true,
  },
  {
    id: "remote-assistance",
    name: "Remote Technical Assistance",
    description: "Remote desktop support and guided technical help.",
    category: "Support",
    priceType: "quote-based",
    requiresApproval: true,
  },
  {
    id: "appointment-followup",
    name: "Appointment / Follow-Up",
    description: "Scheduled service appointments and post-service follow-up.",
    category: "Support",
    priceType: "quote-based",
    requiresApproval: true,
  },
  {
    id: "er-studio",
    name: "ER Studio Premium",
    description: "Lifetime license unlocking all VR scenes, 3D body pose tracking, and premium lenses.",
    category: "Product",
    price: "$5.99 USD (one-time)",
    requiresApproval: false,
  },
];

async function servicesGetCatalog(args, auth) {
  const { category, includePricing = false } = args || {};

  let services = SERVICE_CATALOG;

  if (category) {
    services = services.filter(s => s.category.toLowerCase() === category.toLowerCase());
  }

  if (!includePricing) {
    services = services.map(({ price, ...rest }) => rest);
  }

  return {
    success: true,
    category: "business",
    tool: "services_get_catalog",
    data: {
      services,
      total: services.length,
      note: "Pricing is quote-based unless a fixed price is shown. No paid work begins before customer approval.",
    },
    permission: auth.role,
    executedAt: new Date().toISOString(),
  };
}

async function supportCreateEnquiry(args, auth) {
  const { name, email, subject, message, service, contactMethod = "email" } = args || {};

  if (!name || typeof name !== "string" || name.trim().length < 2) {
    return { success: false, error: "INVALID_NAME", message: "Name is required (min 2 characters)." };
  }
  if (!email || typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return { success: false, error: "INVALID_EMAIL", message: "Valid email address is required." };
  }
  if (!subject || typeof subject !== "string" || subject.trim().length < 3) {
    return { success: false, error: "INVALID_SUBJECT", message: "Subject is required (min 3 characters)." };
  }
  if (!message || typeof message !== "string" || message.trim().length < 10) {
    return { success: false, error: "INVALID_MESSAGE", message: "Message is required (min 10 characters)." };
  }

  const validServices = SERVICE_CATALOG.map(s => s.id);
  if (service && !validServices.includes(service)) {
    return { success: false, error: "INVALID_SERVICE", message: "Invalid service selection." };
  }

  const enquiryId = `ENQ-${uuidv4().substring(0, 8).toUpperCase()}`;
  const now = new Date().toISOString();

  const enquiry = {
    id: enquiryId,
    name: name.trim(),
    email: email.trim().toLowerCase(),
    subject: subject.trim(),
    message: message.trim(),
    service: service || null,
    contactMethod,
    status: "new",
    createdAt: now,
    sessionId: auth.sessionId,
    userEmail: auth.userEmail,
  };

  return {
    success: true,
    category: "business",
    tool: "support_create_enquiry",
    data: {
      enquiryId,
      status: "new",
      message: "Support enquiry received. We will review and send a quote for your approval before any paid work begins.",
      createdAt: now,
      requiresQuoteApproval: true,
    },
    permission: auth.role,
    executedAt: now,
  };
}

module.exports = {
  register: (registerTool) => {
    registerTool(
      "services_get_catalog",
      "business",
      {
        type: "object",
        properties: {
          category: { type: "string", description: "Filter by category (Repair, Setup, Network, Support, Product)" },
          includePricing: { type: "boolean", default: false },
        },
        additionalProperties: false,
      },
      servicesGetCatalog,
      "viewer"
    );

    registerTool(
      "support_create_enquiry",
      "business",
      {
        type: "object",
        properties: {
          name: { type: "string", minLength: 2 },
          email: { type: "string", format: "email" },
          subject: { type: "string", minLength: 3 },
          message: { type: "string", minLength: 10 },
          service: { type: "string", description: "Service ID from catalogue" },
          contactMethod: { type: "string", enum: ["email", "phone"], default: "email" },
        },
        required: ["name", "email", "subject", "message"],
        additionalProperties: false,
      },
      supportCreateEnquiry,
      "viewer"
    );
  },
};
