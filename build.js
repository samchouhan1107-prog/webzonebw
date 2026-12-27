/* ============================================================
 * WEBZONEBW Asset Build Script
 * Bundles and minifies JavaScript entry points with esbuild.
 * Outputs to dist/js/ with source maps for debugging.
 * ============================================================ */

const esbuild = require("esbuild");
const fs = require("fs");
const path = require("path");

const ENTRY_POINTS = [
  "js/script.js",
  "js/beatles-playlists.js",
  "js/cookie-utils.js",
  "js/cookie-consent.js",
  "js/soundbox-app.js",
  "js/root-pwa.js",
  "js/er-license-premium.js",
  "js/er-gallery.js",
  "js/halloween.js",
  "js/er-studio-accessibility.js",
  "js/er-studio.js",
  "js/er-studio-pipeline.js",
  // "js/er-studio-enhanced.js" — not referenced in any HTML; removed from build entry points (UPGRADE_REPORT remaining issue #2)
  // "js/er-studio-controls.js" — not referenced in any HTML; removed from build entry points (UPGRADE_REPORT remaining issue #2)
  "js/er-pwa.js",
  "js/consent-bootstrap.js",
];

const OUT_DIR = path.join(__dirname, "dist", "js");

async function build() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const results = await esbuild.build({
    entryPoints: ENTRY_POINTS.map((f) => path.join(__dirname, f)),
    outdir: OUT_DIR,
    bundle: true,
    minify: true,
    sourcemap: "external",
    format: "esm",
    target: ["es2020"],
    metafile: true,
    logLevel: "info",
    packages: "external",
  });

  // Write a manifest mapping original -> bundled path
  const manifest = {};
  for (const entry of ENTRY_POINTS) {
    const base = path.basename(entry, ".js");
    manifest[entry] = `dist/js/${base}.js`;
  }

  fs.writeFileSync(
    path.join(__dirname, "dist", "asset-manifest.json"),
    JSON.stringify(manifest, null, 2)
  );

  console.log("\n[WEBZONEBW BUILD] Complete. Bundled", results.metafile.inputs.length, "entry points.");
  console.log("[WEBZONEBW BUILD] Output:", OUT_DIR);
}

build().catch((err) => {
  console.error("[WEBZONEBW BUILD] Failed:", err);
  process.exit(1);
});
