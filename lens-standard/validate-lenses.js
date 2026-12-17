/* ==========================================================
   WEBZONEBW — LENS STANDARD VALIDATOR
   Node-only. Run: node lens-standard/validate-lenses.js
   ========================================================== */

"use strict";

const { STANDARD_LENS_CATALOG, validateCatalog } = require("./lens-catalog.js");

const result = validateCatalog();

console.log(`[StandardLens] Validating ${STANDARD_LENS_CATALOG.length} lenses...`);

if (result.valid) {
  console.log("[StandardLens] ✓ All lenses conform to the standard schema.");
  process.exit(0);
} else {
  result.problems.forEach((problem) => console.error(`[StandardLens] ✗ ${problem}`));
  process.exit(1);
}
