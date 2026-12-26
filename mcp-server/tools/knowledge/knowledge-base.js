/* ============================================================
 * WEBZONEBW MCP - KNOWLEDGE BASE TOOLS
 * Category D: WebZoneBW Knowledge Base
 * ============================================================
 * Tools:
 *   knowledge_search
 *
 * Searches verified technical documentation from the
 * WebZoneBW articles directory.
 * ============================================================ */

"use strict";

const fs = require("fs");
const path = require("path");

const ARTICLES_DIR = path.join(__dirname, "../../../articles");

const KNOWLEDGE_INDEX = [
  {
    slug: "windows-network-troubleshooting",
    title: "Windows Network Troubleshooting: A Practical Field Guide",
    category: "Networking",
    description: "Diagnose connectivity in a safe, repeatable order with built-in Windows tools: adapters, DHCP, DNS, routes, VPNs, and service ports.",
    keywords: ["windows", "network", "troubleshooting", "dhcp", "dns", "connectivity", "adapter", "vpn", "ping", "tracert"],
  },
  {
    slug: "hardware-troubleshooting",
    title: "Hardware Troubleshooting",
    category: "Hardware",
    description: "Step-by-step hardware diagnostics and repair procedures for common PC and server issues.",
    keywords: ["hardware", "pc", "server", "diagnostics", "repair", "components"],
  },
  {
    slug: "network-infrastructure-fundamentals",
    title: "Network Infrastructure Fundamentals",
    category: "Networking",
    description: "Core networking concepts: TCP/IP, DNS, DHCP, routing, and switching.",
    keywords: ["tcp/ip", "dns", "dhcp", "routing", "switching", "networking", "fundamentals"],
  },
  {
    slug: "network-monitoring-observability",
    title: "Network Monitoring & Observability",
    category: "Networking",
    description: "Monitoring, logging, tracing, and alerting for distributed systems.",
    keywords: ["monitoring", "observability", "logging", "tracing", "alerting"],
  },
  {
    slug: "server-security-hardening",
    title: "Server Security Hardening",
    category: "Security",
    description: "Securing Linux servers: SSH, firewalls, SELinux, and kernel hardening.",
    keywords: ["security", "linux", "ssh", "firewall", "selinux", "hardening", "kernel"],
  },
  {
    slug: "powershell-it-automation",
    title: "PowerShell IT Automation",
    category: "Automation",
    description: "Automating Windows and Linux administration with PowerShell scripts and modules.",
    keywords: ["powershell", "automation", "windows", "linux", "administration", "scripts"],
  },
  {
    slug: "cybersecurity-incident-response",
    title: "Cybersecurity Incident Response",
    category: "Security",
    description: "A comprehensive guide to handling security incidents, from detection to post-incident review.",
    keywords: ["cybersecurity", "incident", "response", "security", "detection", "post-incident"],
  },
  {
    slug: "identity-and-access-management",
    title: "Identity and Access Management",
    category: "Security",
    description: "Best practices for authentication, authorization, and identity governance in modern infrastructure.",
    keywords: ["iam", "authentication", "authorization", "identity", "governance", "access"],
  },
  {
    slug: "systems-integration-guide",
    title: "Systems Integration Guide",
    category: "Integration",
    description: "Connecting disparate systems: APIs, message queues, ETL, and event-driven architectures.",
    keywords: ["integration", "api", "message queue", "etl", "event-driven", "systems"],
  },
  {
    slug: "web-performance-optimization",
    title: "Web Performance Optimization",
    category: "Performance",
    description: "Core Web Vitals, lazy loading, code splitting, and rendering performance.",
    keywords: ["web", "performance", "optimization", "core web vitals", "lazy loading"],
  },
  {
    slug: "modern-css-layout-techniques",
    title: "Modern CSS Layout Techniques",
    category: "CSS",
    description: "CSS Grid, Flexbox, and container queries for responsive, future-proof layouts.",
    keywords: ["css", "grid", "flexbox", "layout", "responsive"],
  },
  {
    slug: "webzonebw-studio-lenses-creative-experience",
    title: "WebZoneBW Studio: Lenses, Feature Packs, Updates & the Creative Experience",
    category: "Studio Guide",
    description: "The complete guide to WebZoneBW Studio — lenses, Feature Packs, updates, mobile and desktop experience, hardware care and ownership benefits.",
    keywords: ["studio", "lenses", "feature packs", "webzonebw", "creative", "updates"],
  },
];

function searchArticles(query) {
  const q = query.toLowerCase();
  const results = [];

  for (const article of KNOWLEDGE_INDEX) {
    let score = 0;
    const haystack = `${article.title} ${article.description} ${article.keywords.join(" ")}`.toLowerCase();

    if (haystack.includes(q)) score += 10;
    for (const keyword of article.keywords) {
      if (q.includes(keyword.toLowerCase()) || keyword.toLowerCase().includes(q)) score += 5;
    }

    if (score > 0) {
      results.push({ ...article, score });
    }
  }

  results.sort((a, b) => b.score - a.score);
  return results.slice(0, 10);
}

function readArticleMarkdown(slug) {
  const articlePath = path.join(ARTICLES_DIR, slug, "index.md");
  if (!fs.existsSync(articlePath)) return null;
  return fs.readFileSync(articlePath, "utf-8");
}

/* ------------------------------------------------------------------
 * Tool: knowledge_search
 * ------------------------------------------------------------------ */
async function knowledgeSearch(args, auth) {
  const { query, limit = 5, includeContent = false } = args || {};

  if (!query || typeof query !== "string" || query.trim().length < 2) {
    return {
      success: false,
      error: "INVALID_QUERY",
      message: "Search query is required (minimum 2 characters).",
    };
  }

  const results = searchArticles(query);

  const output = {
    query,
    totalResults: results.length,
    results: results.slice(0, limit).map((r) => ({
      slug: r.slug,
      title: r.title,
      category: r.category,
      description: r.description,
      score: r.score,
      url: `/articles/${r.slug}/`,
    })),
    searchedAt: new Date().toISOString(),
  };

  if (includeContent && results.length > 0) {
    const top = results[0];
    const content = readArticleMarkdown(top.slug);
    if (content) {
      output.topContent = {
        slug: top.slug,
        title: top.title,
        content: content.substring(0, 5000),
        truncated: content.length > 5000,
      };
    }
  }

  return {
    success: true,
    category: "knowledge",
    tool: "knowledge_search",
    data: output,
    permission: auth.role,
    executedAt: new Date().toISOString(),
  };
}

/* ------------------------------------------------------------------
 * Tool registration
 * ------------------------------------------------------------------ */

module.exports = {
  register: (registerTool) => {
    registerTool(
      "knowledge_search",
      "knowledge",
      {
        type: "object",
        properties: {
          query: { type: "string", minLength: 2, maxLength: 200 },
          limit: { type: "integer", minimum: 1, maximum: 20, default: 5 },
          includeContent: { type: "boolean", default: false },
        },
        required: ["query"],
        additionalProperties: false,
      },
      knowledgeSearch,
      "viewer"
    );
  },
};
