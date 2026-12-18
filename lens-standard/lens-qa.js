/* ==========================================================
   WEBZONEBW — ER STUDIO LENS PACKAGE QA VALIDATOR
   ==========================================================
   Runs quality checks against:
   1. lens-schema.json structure
   2. lens-catalog.js entries (duplicate IDs, missing filterId/package)
   3. Filter ID coverage in halloween.js allFilterConfigs
   4. Shader implementation coverage in halloween.js applyArtThemeShader
   5. Entitlement consistency between catalog isPremium vs server FACEFILTER_CONFIG
   Outputs QA summary JSON.
   ========================================================== */

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const CATALOG_PATH = path.join(__dirname, "lens-catalog.js");
const SCHEMA_PATH = path.join(__dirname, "lens-schema.json");
const HALLOWEEN_PATH = path.join(ROOT, "js", "halloween.js");
const PAYPAL_PATH = path.join(ROOT, "paypal-routes.js");

let problems = [];
let passes = [];

function note(category, message, level = "INFO") {
  if (level === "FAIL") problems.push(`${category}: ${message}`);
  else passes.push(`${category}: ${message}`);
}

console.log("=== WEBZONEBW ER Studio Lens QA Validator ===\n");

/* 1. Schema validation */
try {
  JSON.parse(fs.readFileSync(SCHEMA_PATH, "utf8"));
  note("SCHEMA", "lens-schema.json is valid JSON");
} catch (e) {
  note("SCHEMA", `lens-schema.json is INVALID: ${e.message}`, "FAIL");
}

/* 2. Catalog parsing & integrity */
const catalogCode = fs.readFileSync(CATALOG_PATH, "utf8");

// Extract lens entries
const entryRegex = /\{ id: "([^"]+)", filterId: "([^"]+)", name: "([^"]+)", category: "([^"]+)", package: "([^"]+)", packageOrder: (\d+), isPremium: (true|false).*?qaStatus: "([^"]+)", previewImage: "([^"]+)" \}/gs;
const entries = [];
let match;
while ((match = entryRegex.exec(catalogCode)) !== null) {
  entries.push({
    id: match[1],
    filterId: match[2],
    name: match[3],
    category: match[4],
    package: match[5],
    packageOrder: parseInt(match[6]),
    isPremium: match[7] === "true",
    qaStatus: match[8],
    previewImage: match[9]
  });
}

console.log(`Catalog entries parsed: ${entries.length}`);

const seenIds = new Set();
const seenFilterIds = new Set();

entries.forEach((entry) => {
  // ID format check
  if (!entry.id.endsWith("-lens")) {
    note("CATALOG", `${entry.id}: id does not end with "-lens"`, "FAIL");
  }
  if (!/^([a-z0-9]+-)*[a-z0-9]+$/.test(entry.id)) {
    note("CATALOG", `${entry.id}: id is not kebab-case`, "FAIL");
  }
  // Duplicate ID
  if (seenIds.has(entry.id)) {
    note("CATALOG", `${entry.id}: duplicate id`, "FAIL");
  }
  seenIds.add(entry.id);
  // Missing fields
  if (!entry.filterId) {
    note("CATALOG", `${entry.id}: missing filterId`, "FAIL");
  } else {
    if (seenFilterIds.has(entry.filterId)) {
      note("CATALOG", `${entry.id}: duplicate filterId ${entry.filterId}`, "FAIL");
    }
    seenFilterIds.add(entry.filterId);
  }
  if (!entry.category) {
    note("CATALOG", `${entry.id}: missing category`, "FAIL");
  }
  if (!entry.package) {
    note("CATALOG", `${entry.id}: missing package assignment`, "FAIL");
  }
  if (!entry.name) {
    note("CATALOG", `${entry.id}: missing name`, "FAIL");
  }
});

const activeCount = entries.filter((e) => e.qaStatus !== "pending" || true).length;
const draftCount = entries.filter((e) => e.draftStatus || false).length;
// Actually count by status field - need to re-parse status
// Re-parse status separately
const statusRegex = /status: "(active|draft|retired)"/g;
const statuses = [...catalogCode.matchAll(statusRegex)].map(m => m[1]);
const activeEntries = statuses.filter((s, i) => entries[i] && s === "active").length;
const draftEntries = statuses.filter((s, i) => entries[i] && s === "draft").length;

note("CATALOG", `${entries.length} total lenses | ${activeEntries} active | ${draftEntries} draft`);

/* 3. Filter ID coverage in allFilterConfigs */
const halloweenCode = fs.readFileSync(HALLOWEEN_PATH, "utf8");
const configFilterIds = new Set();
const configRegex = /id: "([a-z0-9-]+)"/g;
let configMatch;
while ((configMatch = configRegex.exec(halloweenCode)) !== null) {
  configFilterIds.add(configMatch[1]);
}

entries.forEach((entry) => {
  if (entry.filterId && !configFilterIds.has(entry.filterId)) {
    note("COVERAGE", `${entry.id}: filterId "${entry.filterId}" not found in allFilterConfigs`, "FAIL");
  }
});
note("COVERAGE", `Checked ${entries.length} filterIds against allFilterConfigs (${configFilterIds.size} configs)`);

/* 4. Shader implementation coverage */
const shaderCaseRegex = /case "([a-z0-9-]+)":/g;
const shaderIds = new Set();
let shaderMatch;
while ((shaderMatch = shaderCaseRegex.exec(halloweenCode)) !== null) {
  shaderIds.add(shaderMatch[1]);
}

entries.forEach((entry) => {
  if (entry.filterId && entry.qaStatus !== "pending" && !shaderIds.has(entry.filterId)) {
    // Only flag active lenses without shaders
    const statusMatch = catalogCode.slice(0, entryRegex.lastIndex).match(/status: "(active|draft|retired)"/g);
    const lensStatus = statusMatch ? statusMatch[entries.indexOf(entry)] : "draft";
    if (lensStatus === "active") {
      note("SHADER", `${entry.id}: status=active but no shader case for filterId "${entry.filterId}"`, "FAIL");
    }
  }
});
note("SHADER", `Checked ${entries.length} lenses against ${shaderIds.size} shader cases`);

/* 5. Entitlement consistency: catalog isPremium vs server FACEFILTER_CONFIG */
const paypalCode = fs.readFileSync(PAYPAL_PATH, "utf8");
const offerRegex = /'([a-z0-9-]+)': \{ name: '([^']+)', price: ([\d.]+), currency: 'USD', duration: 24 \},/g;
const serverOffers = new Map();
let offerMatch;
while ((offerMatch = offerRegex.exec(paypalCode)) !== null) {
  serverOffers.set(offerMatch[1], { name: offerMatch[2], price: parseFloat(offerMatch[3]) });
}

entries.forEach((entry) => {
  if (!entry.filterId) return;
  const catalogPremium = entry.isPremium;
  const hasServerOffer = serverOffers.has(entry.filterId);
  const isActive = entries.indexOf(entry) < statuses.length ? statuses[entries.indexOf(entry)] === "active" : false;

  if (catalogPremium && !hasServerOffer && isActive) {
    note("ENTITLEMENT", `${entry.id}: catalog=premium but no server 24-hour offer for ${entry.filterId}`, "FAIL");
  }
  if (!catalogPremium && hasServerOffer && isActive) {
    note("ENTITLEMENT", `${entry.id}: catalog=free but server HAS 24-hour offer for ${entry.filterId} ($${serverOffers.get(entry.filterId).price})`, "FAIL");
  }
});

const premiumCatalog = entries.filter((e) => e.isPremium && e.filterId);
const premiumWithOffers = premiumCatalog.filter((e) => serverOffers.has(e.filterId));
note("ENTITLEMENT", `${premiumWithOffers.length}/${premiumCatalog.length} active premium lenses have server 24-hour offers`);

/* Output summary */
const summary = {
  qaRunAt: new Date().toISOString(),
  catalogPath: CATALOG_PATH,
  schemaPath: SCHEMA_PATH,
  totalLenses: entries.length,
  activeLenses: activeEntries,
  draftLenses: draftEntries,
  problems,
  passes: passes.length,
  status: problems.length === 0 ? "PASS" : "FAIL"
};

console.log(`\n=== QA SUMMARY ===`);
console.log(`Total lenses: ${summary.totalLenses}`);
console.log(`Active: ${summary.activeLenses} | Draft: ${summary.draftLenses}`);
console.log(`Passes: ${summary.passes} | Problems: ${problems.length}`);
console.log(`Overall: ${summary.status}`);

if (problems.length > 0) {
  console.log("\n=== PROBLEMS ===");
  problems.forEach((p) => console.log(`  ✗ ${p}`));
}

// Write summary JSON
const summaryPath = path.join(__dirname, "qa-summary.json");
fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2));
console.log(`\nQA summary written to: ${summaryPath}`);

process.exit(problems.length > 0 ? 1 : 0);
