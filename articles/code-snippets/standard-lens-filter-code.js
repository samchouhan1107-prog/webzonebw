/* ==========================================================
   WEBZONEBW — STANDARD LENS FILTER CODE TEMPLATE
   ER Studio Face Filter Implementation
   ========================================================== */

// Standard lens filter registration pattern for WebZoneBW-ER Studio
// Use this template when adding new lens filters to the studio.

const STANDARD_LENS_FILTERS = [
  {
    id: "example-filter",
    name: "Example Filter",
    icon: "✨",
    category: "face",
    target: "face",
    description: "A standard face filter example",
    strength: 1.0,
    environment: {
      background: "studio",
      atmosphere: { fog: 0, particles: "none", lighting: "studio" },
      frame: "soft",
      animation: "subtle-glow"
    }
  },
  {
    id: "vintage-film",
    name: "Vintage Film",
    icon: "🎞️",
    category: "scene",
    target: "scene",
    description: "Vintage film grain and color grading effect",
    strength: 0.8,
    environment: {
      background: "cinema",
      atmosphere: { fog: 0.1, particles: "dust", lighting: "warm" },
      frame: "film",
      animation: "film-grain"
    }
  }
];

// Register filter with the ER Studio system
function registerStandardLensFilters(filterManager) {
  if (!filterManager || typeof filterManager.registerFilter !== 'function') {
    console.warn('[StandardLens] Filter manager not available');
    return;
  }

  STANDARD_LENS_FILTERS.forEach(filter => {
    filterManager.registerFilter(filter);
    console.log(`[StandardLens] Registered: ${filter.name} (${filter.id})`);
  });
}

// Export for module systems
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { STANDARD_LENS_FILTERS, registerStandardLensFilters };
}

// Expose globally for browser usage
if (typeof window !== 'undefined') {
  window.WebZoneBW = window.WebZoneBW || {};
  window.WebZoneBW.StandardLensFilters = {
    filters: STANDARD_LENS_FILTERS,
    register: registerStandardLensFilters
  };
}