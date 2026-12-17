/* ==========================================================
   WEBZONEBW — STANDARD LENS CATALOG (SINGLE SOURCE OF NAMES)
   ER Studio canonical lens naming + registration contract.
   ==========================================================
   Every lens entry follows the standard schema:
     id          : kebab-case, MUST end with "-lens"
     filterId    : runtime filter id in js/halloween.js (allFilterConfigs)
     name        : display name shown in hub cards and lens tray
     category    : face | scene | pose | magazine
   This module is the standard call target for the Studio:
     window.WebZoneBW.StandardLens.get(lensId)
     window.WebZoneBW.StandardLens.register(filterManager)
   ========================================================== */

"use strict";

const STANDARD_LENS_CATALOG = [
  // ---- FACE ----
  { id: "sunglasses-lens", filterId: "sunglasses", name: "Aviators", icon: "🕶️", category: "face", isPremium: false, featured: false, status: "active", strength: 1.0, description: "Ray-Ban aviator sunglasses with reflective lens shimmer", featurePackId: null, effects: ["Face ER", "Sunglasses"] },
  { id: "halo-lens", filterId: "halo", name: "Angel Halo", icon: "👑", category: "face", isPremium: true, featured: false, status: "active", strength: 1.0, description: "Floating neon gold angelic halo with sacred geometry", featurePackId: null, effects: ["Face ER", "Halo"] },
  { id: "goldenhour-lens", filterId: "goldenhour", name: "Golden Hour", icon: "🌟", category: "face", isPremium: false, featured: false, status: "active", strength: 1.0, description: "Warm California sunset rim light and golden skin glow", featurePackId: null, effects: ["Face ER", "Lighting"] },
  { id: "cartoon-pop-lens", filterId: "cartoon", name: "Anime Cel", icon: "🎨", category: "face", isPremium: false, featured: true, status: "active", strength: 1.0, description: "High-contrast comic outline with vibrant cel shading", featurePackId: "cartoon-pop-pack", effects: ["Cartoon Cel shading", "Bold comic outlines"] },

  // ---- SCENE ----
  { id: "noir-lens", filterId: "noir", name: "Leica Noir", icon: "🖤", category: "scene", isPremium: false, featured: false, status: "active", strength: 0.9, description: "High-contrast silver gelatin black-and-white 35mm film", featurePackId: null, effects: ["Scene", "Black & White"] },
  { id: "vintage90s-lens", filterId: "vintage90s", name: "Retro 90s", icon: "🎞️", category: "scene", isPremium: false, featured: false, status: "active", strength: 0.8, description: "Warm Kodak Portra analog grain with soft vignette", featurePackId: null, effects: ["Scene", "Retro"] },
  { id: "cinematic-lens", filterId: "cinematic", name: "35mm Film", icon: "🎬", category: "scene", isPremium: false, featured: false, status: "active", strength: 0.8, description: "Anamorphic widescreen teal & orange color grade", featurePackId: null, effects: ["Scene", "Film Grain"] },
  { id: "volcanic-lava-lens", filterId: "volcanic-lava", name: "Volcanic Lava", icon: "🌋", category: "scene", isPremium: false, featured: false, status: "active", strength: 1.0, description: "Warm lava color grade with drifting ember sparks and heat shimmer", featurePackId: null, effects: ["Scene", "Lava"] },
  { id: "glitch-lens", filterId: "glitch", name: "Glitch FX", icon: "⚡", category: "scene", isPremium: false, featured: false, status: "active", strength: 1.0, description: "Digital glitch and chromatic aberration scene effect", featurePackId: null, effects: ["Scene", "Glitch"] },

  // ---- POSE ----
  { id: "ghost-pose-lens", filterId: "ghost-pose", name: "Ghost Aura", icon: "👻", category: "pose", isPremium: false, featured: false, status: "active", strength: 1.0, description: "Pose-reactive spectral aura with body tracking trails", featurePackId: null, effects: ["Pose", "Spectral"] },
  { id: "pose-frame-lens", filterId: "pose-frame", name: "Pose Align", icon: "📸", category: "pose", isPremium: false, featured: false, status: "active", strength: 1.0, description: "Body pose alignment guide for perfect framing", featurePackId: null, effects: ["Pose", "Alignment"] },
  { id: "pumpkin-pose-lens", filterId: "pumpkin-pose", name: "Pumpkin Pose", icon: "🎃", category: "pose", isPremium: false, featured: false, status: "active", strength: 1.0, description: "Halloween pumpkin pose-reactive face tracking", featurePackId: null, effects: ["Pose", "Halloween"] }
];

/* ---------- Standard call API ---------- */

function getLens(lensId) {
  return STANDARD_LENS_CATALOG.find((lens) => lens.id === lensId) || null;
}

function getLensByFilter(filterId) {
  return STANDARD_LENS_CATALOG.find((lens) => lens.filterId === filterId) || null;
}

function listLenses(category) {
  if (!category) return STANDARD_LENS_CATALOG.slice();
  return STANDARD_LENS_CATALOG.filter((lens) => lens.category === category);
}

function validateCatalog() {
  const problems = [];
  const seenIds = new Set();
  for (const lens of STANDARD_LENS_CATALOG) {
    if (!/^([a-z0-9]+-)*[a-z0-9]+$/.test(lens.id)) problems.push(`${lens.id}: id is not kebab-case`);
    if (!lens.id.endsWith("-lens")) problems.push(`${lens.id}: standard ids must end with "-lens"`);
    if (seenIds.has(lens.id)) problems.push(`${lens.id}: duplicate id`);
    seenIds.add(lens.id);
    if (!lens.filterId) problems.push(`${lens.id}: missing filterId`);
    if (!lens.name) problems.push(`${lens.id}: missing standard name`);
  }
  return { valid: problems.length === 0, problems };
}

/* Standard registration contract (filter-manager compatible) */
function registerStandardLensFilters(filterManager) {
  if (!filterManager || typeof filterManager.registerFilter !== "function") {
    console.warn("[StandardLens] Filter manager not available");
    return false;
  }
  STANDARD_LENS_CATALOG.forEach((lens) => {
    filterManager.registerFilter({
      id: lens.filterId,
      name: lens.name,
      icon: lens.icon,
      category: lens.category,
      strength: lens.strength,
      description: lens.description
    });
    console.log(`[StandardLens] Registered: ${lens.name} (${lens.id} → ${lens.filterId})`);
  });
  return true;
}

/* ---------- Exports ---------- */

if (typeof module !== "undefined" && module.exports) {
  module.exports = { STANDARD_LENS_CATALOG, getLens, getLensByFilter, listLenses, validateCatalog, registerStandardLensFilters };
}

if (typeof window !== "undefined") {
  window.WebZoneBW = window.WebZoneBW || {};
  window.WebZoneBW.StandardLens = {
    catalog: STANDARD_LENS_CATALOG,
    get: getLens,
    getByFilter: getLensByFilter,
    list: listLenses,
    validate: validateCatalog,
    register: registerStandardLensFilters
  };
}
