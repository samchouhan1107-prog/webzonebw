/* =====================================================
   WEBZONEBW-ER STUDIO EXTENDED DATA & PIPELINE
   Feature Packs, Lenses, Articles, News, Sounds,
   Hardware Care, Remote Assistance & PayPal checkout flow.
   ===================================================== */

(function () {
  "use strict";

  /* STANDARD LENS CALL —
   * Resolve lens entries through the standard lens package
   * (lens-standard/lens-catalog.js) when it is loaded, so ids,
   * names and filterIds always come from the canonical catalog. */
  function getStandardLens(lensId) {
    if (
      window.WebZoneBW &&
      window.WebZoneBW.StandardLens &&
      typeof window.WebZoneBW.StandardLens.get === "function"
    ) {
      return window.WebZoneBW.StandardLens.get(lensId) || null;
    }
    return null;
  }

  function getStandardLensByFilter(filterId) {
    if (
      window.WebZoneBW &&
      window.WebZoneBW.StandardLens &&
      typeof window.WebZoneBW.StandardLens.getByFilter === "function"
    ) {
      return window.WebZoneBW.StandardLens.getByFilter(filterId) || null;
    }
    return null;
  }

  window.WEBZONEBW_STUDIO_REGISTRY = {
    lenses: [
      {
        id: "sunglasses-lens",
        name: "Aviators",
        thumbnail: "../assets/logo.png",
        category: "Face",
        isPremium: false,
        filterId: "sunglasses",
        status: "active",
        visibility: "public",
        createdAt: "2026-12-02",
        releasedAt: "2026-12-02",
        featured: false,
        description: "Classic aviator sunglasses face effect with tinted lenses and metallic frames.",
        featurePackId: null,
        effects: ["Face ER", "Sunglasses"],
      },
      {
        id: "halo-lens",
        name: "Angel Halo",
        thumbnail: "../assets/logo.png",
        category: "Face",
        isPremium: true,
        filterId: "halo",
        status: "active",
        visibility: "public",
        createdAt: "2026-12-02",
        releasedAt: "2026-12-02",
        featured: false,
        description: "Premium golden angel halo effect that hovers above the user's head.",
        featurePackId: null,
        effects: ["Face ER", "Halo"],
      },
      {
        id: "goldenhour-lens",
        name: "Golden Hour",
        thumbnail: "../assets/logo.png",
        category: "Face",
        isPremium: false,
        filterId: "goldenhour",
        status: "active",
        visibility: "public",
        createdAt: "2026-12-02",
        releasedAt: "2026-12-02",
        featured: false,
        description: "Warm golden hour lighting effect that adds soft sunlight glow to the face.",
        featurePackId: null,
        effects: ["Face ER", "Lighting"],
      },
      {
        id: "cartoon-pop-lens",
        name: "Anime Cel",
        thumbnail: "../assets/logo.png",
        category: "Face",
        isPremium: false,
        filterId: "cartoon",
        status: "active",
        visibility: "public",
        createdAt: "2026-12-02",
        releasedAt: "2026-12-02",
        featured: true,
        description: "A playful, original cartoon look with color-quantized shading, bold comic framing, and action-line accents.",
        featurePackId: "cartoon-pop-pack",
        effects: ["Cartoon Cel shading", "Bold comic outlines"],
      },
      {
        id: "noir-lens",
        name: "Leica Noir",
        thumbnail: "../assets/logo.png",
        category: "Scene",
        isPremium: false,
        filterId: "noir",
        status: "active",
        visibility: "public",
        createdAt: "2026-12-02",
        releasedAt: "2026-12-02",
        featured: false,
        description: "High-contrast black and white scene effect inspired by classic Leica noir photography.",
        featurePackId: null,
        effects: ["Scene", "Black & White"],
      },
      {
        id: "vintage90s-lens",
        name: "Retro 90s",
        thumbnail: "../assets/logo.png",
        category: "Scene",
        isPremium: false,
        filterId: "vintage90s",
        status: "active",
        visibility: "public",
        createdAt: "2026-12-02",
        releasedAt: "2026-12-02",
        featured: false,
        description: "VHS-style retro 90s scene effect with color bleed and scanline texture.",
        featurePackId: null,
        effects: ["Scene", "Retro"],
      },
      {
        id: "cinematic-lens",
        name: "35mm Film",
        thumbnail: "../assets/logo.png",
        category: "Scene",
        isPremium: false,
        filterId: "cinematic",
        status: "active",
        visibility: "public",
        createdAt: "2026-12-02",
        releasedAt: "2026-12-02",
        featured: false,
        description: "Cinematic 35mm film grain and color grading for a classic movie look.",
        featurePackId: null,
        effects: ["Scene", "Film Grain"],
      },
      {
        id: "volcanic-lava-lens",
        name: "Volcanic Lava",
        thumbnail: "../assets/logo.png",
        category: "Scene",
        isPremium: false,
        filterId: "volcanic-lava",
        status: "active",
        visibility: "public",
        createdAt: "2026-12-02",
        releasedAt: "2026-12-02",
        featured: false,
        description: "Fiery volcanic lava scene effect with glowing embers and heat distortion.",
        featurePackId: null,
        effects: ["Scene", "Lava"],
      },
      {
        id: "glitch-lens",
        name: "Glitch FX",
        thumbnail: "../assets/logo.png",
        category: "Scene",
        isPremium: false,
        filterId: "glitch",
        status: "active",
        visibility: "public",
        createdAt: "2026-12-02",
        releasedAt: "2026-12-02",
        featured: false,
        description: "Digital glitch and chromatic aberration scene effect for a corrupted data look.",
        featurePackId: null,
        effects: ["Scene", "Glitch"],
      },
      {
        id: "ghost-pose-lens",
        name: "Ghost Pose",
        thumbnail: "../assets/logo.png",
        category: "Pose",
        isPremium: false,
        filterId: "ghost-pose",
        status: "active",
        visibility: "public",
        createdAt: "2026-12-02",
        releasedAt: "2026-12-02",
        featured: false,
        description: "Spooky ghost pose-reactive effect that tracks body movement with spectral trails.",
        featurePackId: null,
        effects: ["Pose", "Spectral"],
      },
      {
        id: "pose-frame-lens",
        name: "Pose Align",
        thumbnail: "../assets/logo.png",
        category: "Pose",
        isPremium: false,
        filterId: "pose-frame",
        status: "active",
        visibility: "public",
        createdAt: "2026-12-02",
        releasedAt: "2026-12-02",
        featured: false,
        description: "Body pose alignment guide that helps users frame themselves perfectly in shot.",
        featurePackId: null,
        effects: ["Pose", "Alignment"],
      },
      {
        id: "pumpkin-pose-lens",
        name: "Pumpkin Pose",
        thumbnail: "../assets/logo.png",
        category: "Pose",
        isPremium: false,
        filterId: "pumpkin-pose",
        status: "active",
        visibility: "public",
        createdAt: "2026-12-02",
        releasedAt: "2026-12-02",
        featured: false,
        description: "Halloween pumpkin pose-reactive effect with jack-o'-lantern face tracking.",
        featurePackId: null,
        effects: ["Pose", "Halloween"],
      },
    ],

    featurePacks: [
      {
        id: "cartoon-pop-pack",
        name: "Cartoon Pop Feature Pack",
        lensId: "cartoon-pop-lens",
        description:
          "A camera-ready cartoon treatment built on the existing Anime Cel filter, with no external assets or character likenesses.",
        assets: [],
        effects: ["Cartoon Cel shading", "Bold comic outlines"],
        sounds: [],
        articles: [],
        isPremium: false,
        createdAt: "2026-12-02",
        updatedAt: "2026-12-02",
      },
    ],

    articles: [
      {
        id: "webzonebw-studio-overview",
        title:
          "WebZoneBW Studio: Lenses, Feature Packs, Updates & the Creative Experience",
        slug: "webzonebw-studio-lenses-creative-experience",
        excerpt:
          "The complete guide to WebZoneBW Studio — lenses, Feature Packs, updates, mobile and desktop experience, hardware care and ownership benefits.",
        url: "https://webzonebw.in/articles/webzonebw-studio-lenses-creative-experience/",
        thumbnail: "../assets/logo.png",
        category: "Studio Guide",
        contentType: "ARTICLE",
        lensId: null,
        featurePackId: null,
        publishedAt: "2026-10-27",
        updatedAt: "2026-10-27",
        status: "published",
        visibility: "public",
        isPremium: false,
        isOwnedContent: false,
        featured: true,
        /* Future topic pipeline — each topic connects to the relevant
           Lens / Feature Pack through existing metadata. */
        futureTopics: [
          { id: "whats-new-studio", title: "What's New in WebZoneBW Studio", lensId: null, featurePackId: null },
          { id: "feature-packs-explained", title: "How WebZoneBW Lens Feature Packs Work", lensId: null, featurePackId: null },
          { id: "behind-a-lens", title: "Behind the Creation of a WebZoneBW Lens", lensId: null, featurePackId: null },
          { id: "new-premium-effects", title: "New Premium Effects & Creative Updates", lensId: null, featurePackId: null },
          { id: "best-camera-filters", title: "Best Ways to Use WebZoneBW Camera Filters", lensId: null, featurePackId: null },
          { id: "halloween-studio-releases", title: "Halloween Studio: New Experiences & Releases", lensId: null, featurePackId: null },
          { id: "sounds-tunes-effects", title: "WebZoneBW Sounds, Tunes & Visual Effects", lensId: null, featurePackId: null },
          { id: "lens-setup-hardware-care", title: "Lens Setup, Camera Tips & Hardware Care", lensId: null, featurePackId: null },
          { id: "studio-troubleshooting", title: "WebZoneBW Studio Troubleshooting Guide", lensId: null, featurePackId: null },
          { id: "upcoming-lenses", title: "Upcoming Lenses, Features & Experiments", lensId: null, featurePackId: null },
        ],
      },
    ],

    news: [
      {
        id: "news-104",
        title: "New Guide: Lenses, Feature Packs & the Creative Experience",
        excerpt:
          "A complete WebZoneBW Studio overview — how lenses, Feature Packs, updates and ownership benefits fit together.",
        category: "NEW",
        url: "https://webzonebw.in/articles/webzonebw-studio-lenses-creative-experience/",
        lensId: null,
        featurePackId: null,
        status: "NEW",
        date: "2026-10-27",
      },
      {
        id: "news-102",
        title: "WebZoneBW-ER Studio Halloween Maintenance Notice",
        excerpt:
          "Scheduled routine server-side entitlement verification and CDN optimization.",
        category: "MAINTENANCE",
        lensId: null,
        featurePackId: null,
        status: "MAINTENANCE",
        date: "2024-10-25",
      },
    ],

    hardwareCare: [
      {
        id: "hc-camera-care",
        title: "Webcam & Mobile Camera Lens Care Guide",
        excerpt:
          "Safely clean your camera glass and maintain optimal autofocus and clarity for ER tracking.",
        content:
          "Use a microfiber cloth with electronics-safe optical cleaning solution. Avoid abrasive paper towels or harsh chemical sprays which can strip anti-reflective coatings on mobile and laptop camera lenses.",
        category: "Camera Care",
        lensId: null,
        featurePackId: null,
      },
    ],

    sounds: [],
  };

  /* Server-Side Entitlement & Ownership Authority
   *
   * Premium ownership is granted ONLY through a verified
   * WebZoneBW ER Studio license ($5.99 USD purchase). The old
   * localStorage "owned lenses" path could unlock premium
   * content without payment and is now license-gated.
   */
  window.WEBZONEBW_ENTITLEMENT_MANAGER = {
    isLensOwned: function (lensId) {
      var lens = window.WEBZONEBW_STUDIO_REGISTRY.lenses.find(function (l) {
        return l.id === lensId;
      });
      if (lens && !lens.isPremium) return true;

      // Premium lenses require an active verified license
      if (
        window.WEBZONEBW_LICENSE &&
        typeof window.WEBZONEBW_LICENSE.hasActiveLicense === "function"
      ) {
        return window.WEBZONEBW_LICENSE.hasActiveLicense();
      }

      return false;
    },
  };

  /* Real PayPal Secure Payment Flow & Verification
   *
   * The previous implementation simulated a payment with a
   * setTimeout and granted ownership locally — that was a fake
   * payment and has been removed. All purchases now go through
   * WEBZONEBW_LICENSE (real PayPal checkout + server-side
   * payment verification + license activation).
   */
  window.WEBZONEBW_PAYMENT_GATEWAY = {
    initiatePayPalCheckout: function (
      lensId,
      featurePackId,
      onSuccess,
      onError,
    ) {
      if (
        window.WEBZONEBW_LICENSE &&
        typeof window.WEBZONEBW_LICENSE.openCheckout === "function"
      ) {
        window.WEBZONEBW_LICENSE.openCheckout();

        if (typeof onSuccess === "function") {
          if (
            window.WEBZONEBW_LICENSE &&
            typeof window.WEBZONEBW_LICENSE.onStateChange === "function"
          ) {
            var handler = function () {
              if (window.WEBZONEBW_LICENSE.hasActiveLicense()) {
                onSuccess({ lensId: lensId, featurePackId: featurePackId, status: "LICENSE_ACTIVE" });
              }
            };
            window.WEBZONEBW_LICENSE.onStateChange(handler);
          }
        }
      } else if (typeof onError === "function") {
        onError("LICENSE_MODULE_UNAVAILABLE");
      }
    },
  };

  /* Comprehensive Studio UI Controller */
  window.WEBZONEBW_STUDIO_UI = {
    /* STANDARD LENS CALL exposed for all studio modules */
    getStandardLens: getStandardLens,
    getStandardLensByFilter: getStandardLensByFilter,

    showToast: function (msg) {
      var toast = document.getElementById("canvasSwipeToast");
      if (toast) {
        var textEl = document.getElementById("canvasSwipeText");
        if (textEl) textEl.textContent = msg;
        toast.style.display = "flex";
        setTimeout(function () {
          toast.style.display = "none";
        }, 3500);
      }
    },

    refresh: function () {
      // Re-render UI components if mounted
      console.log("[WEBZONEBW ER] Studio UI refreshed with entitlement state.");
    },

    openFeaturePackModal: function (lensId) {
      var lens = window.WEBZONEBW_STUDIO_REGISTRY.lenses.find(function (l) {
        return l.id === lensId;
      });
      var pack = window.WEBZONEBW_STUDIO_REGISTRY.featurePacks.find(
        function (p) {
          return p.lensId === lensId;
        },
      );
      if (!lens) return;

      var isOwned = window.WEBZONEBW_ENTITLEMENT_MANAGER.isLensOwned(lensId);

      var effectsHtml = lens.effects
        .map(function (e) {
          return `<span class="er-badge-pill">✨ ${e}</span>`;
        })
        .join("");
      var articles = window.WEBZONEBW_STUDIO_REGISTRY.articles.filter(
        function (a) {
          return a.lensId === lensId;
        },
      );
      var articlesHtml =
        articles
          .map(function (a) {
            return `<div class="er-pack-article-card">
                    <h4>${a.title}</h4>
                    <p>${a.excerpt}</p>
                    <span class="er-tag">${a.category}</span>
                </div>`;
          })
          .join("") ||
        "<p style='color:#94a3b8; font-size:13px;'>No specific articles yet. Content pipeline active.</p>";

      var hardwareCareItems =
        window.WEBZONEBW_STUDIO_REGISTRY.hardwareCare.filter(function (h) {
          return !h.lensId || h.lensId === lensId;
        });
      var hardwareHtml = hardwareCareItems
        .map(function (h) {
          return `<div class="er-hardware-card">
                    <h5>🛠️ ${h.title}</h5>
                    <p>${h.excerpt}</p>
                </div>`;
        })
        .join("");

      var modalHtml = `
                <div class="er-modal-backdrop" id="featurePackModal">
                    <div class="er-modal-card er-modal-large">
                        <div class="er-modal-header">
                            <div>
                                <span class="er-badge-category">${lens.category}</span>
                                <h3>${lens.name} & Feature Pack</h3>
                            </div>
                            <button class="er-modal-close" id="fpCloseBtn">&times;</button>
                        </div>
                        <div class="er-modal-body er-scrollable">
                            <div class="er-pack-hero">
                                <div class="er-pack-desc">
                                    <p><strong>Description:</strong> ${lens.description}</p>
                                    ${pack ? `<p><strong>Feature Pack Suite:</strong> ${pack.description}</p>` : ""}
                                    <div class="er-pack-effects-row">
                                        <strong>Included Effects:</strong>
                                        <div class="er-effects-pills">${effectsHtml}</div>
                                    </div>
                                </div>
                                <div class="er-pack-status-box">
                                    <div class="er-ownership-badge ${isOwned ? "owned" : "locked"}">
                                        ${isOwned ? "✅ OWNED & ACTIVE" : "🔒 LOCKED PREMIUM"}
                                    </div>
                                    ${!isOwned ? `<button class="btn btn-primary" id="buyLensBtn" style="width:100%; margin-top:15px;">Purchase Lens ($5.99)</button><button type="button" class="btn btn-link" id="fpActivateKeyBtn" style="width:100%; margin-top:8px; font-size:12px; color:var(--brand-cyan, #06b6d4); background:none; border:none; cursor:pointer; text-decoration:underline;">🔑 Already have a License Key or Promo Code?</button>` : `<button class="btn btn-secondary" id="activateLensBtn" style="width:100%; margin-top:15px;">Launch in Live Studio</button>`}
                                </div>
                            </div>

                            <hr class="er-divider">

                            <div class="er-pack-section">
                                <h4>📚 Content Pipeline & Articles</h4>
                                <div class="er-pack-articles-grid">${articlesHtml}</div>
                            </div>

                            <div class="er-pack-section" style="margin-top:20px;">
                                <h4>🛠️ Hardware Care & Setup Guidance</h4>
                                <div class="er-hardware-grid">${hardwareHtml}</div>
                            </div>

                            <div class="er-pack-section" style="margin-top:20px;">
                                <h4>💬 Remote Assistance & Support</h4>
                                <p style="font-size:13px; color:#94a3b8;">Eligible owners have access to scoped technical setup guidance and hardware care support.</p>
                                <a class="btn btn-secondary" id="requestAssistanceBtn" href="../contact.html">Contact WebZoneBW support</a>
                            </div>
                        </div>
                    </div>
                </div>
            `;

      var container = document.getElementById("erStudioOverlayContainer");
      if (container) {
        container.innerHTML = modalHtml;
        container.style.display = "block";

        document
          .getElementById("fpCloseBtn")
          .addEventListener("click", function () {
            container.style.display = "none";
            container.innerHTML = "";
          });

        var buyBtn = document.getElementById("buyLensBtn");
        if (buyBtn) {
          buyBtn.addEventListener("click", function () {
            container.style.display = "none";
            window.WEBZONEBW_PAYMENT_GATEWAY.initiatePayPalCheckout(
              lensId,
              pack ? pack.id : null,
              function () {
                window.WEBZONEBW_STUDIO_UI.openFeaturePackModal(lensId);
              },
            );
          });
        }

        var fpKeyBtn = document.getElementById("fpActivateKeyBtn");
        if (fpKeyBtn) {
          fpKeyBtn.addEventListener("click", function () {
            container.style.display = "none";
            if (window.WEBZONEBW_LICENSE && typeof window.WEBZONEBW_LICENSE.openCheckout === "function") {
              window.WEBZONEBW_LICENSE.openCheckout();
            }
          });
        }

        var activateBtn = document.getElementById("activateLensBtn");
        if (activateBtn) {
          activateBtn.addEventListener("click", function () {
            container.style.display = "none";
            var cameraNavigation = document.querySelector('[data-er-nav="camera"]');
            if (cameraNavigation) cameraNavigation.click();
            if (window.WEBZONEBW_ER && typeof window.WEBZONEBW_ER.applyFilter === "function") {
              window.WEBZONEBW_ER.applyFilter(lens.filterId || "studiohd", "lens");
              window.WEBZONEBW_STUDIO_UI.showToast("🚀 " + lens.name + " active in Live Studio!");
            } else {
              window.WEBZONEBW_STUDIO_UI.showToast("Live lens controls are unavailable. Please reload Studio.");
            }
          });
        }
      }
    },

    setupStudioControls: function () {
      var strengthRange = document.getElementById("eliteStrengthRange");
      var strengthVal = document.getElementById("eliteStrengthValue");
      var autoEnhance = document.getElementById("eliteAutoEnhance");
      var resetBtn = document.getElementById("eliteResetBtn");
      var canvas = document.getElementById("cameraCanvas");
      var video = document.getElementById("cameraVideo");

      // Per-lens intensity via ER_LENS_INTEL (defined in halloween.js)
      function applyLensIntensity() {
        if (!window.ER_LENS_INTEL) return;
        var currentFilter = (window.WEBZONEBW_ER && window.WEBZONEBW_ER.currentFilter) || "cartoon";
        var val = window.ER_LENS_INTEL.getIntensity(currentFilter);
        if (strengthRange) strengthRange.value = val;
        if (strengthVal) strengthVal.textContent = val + "%";
        if (canvas) {
          canvas.style.opacity = (val / 100).toFixed(2);
        }
      }

      if (strengthRange && strengthVal) {
        strengthRange.addEventListener("input", function (e) {
          var val = e.target.value;
          strengthVal.textContent = val + "%";
          if (canvas) {
            canvas.style.opacity = (parseFloat(val) / 100).toFixed(2);
          }
          // Persist per-lens intensity
          if (window.ER_LENS_INTEL && window.WEBZONEBW_ER) {
            var currentFilter = window.WEBZONEBW_ER.currentFilter || "cartoon";
            window.ER_LENS_INTEL.setIntensity(currentFilter, val);
          }
        });
        // Initialize with per-lens saved intensity
        applyLensIntensity();
      }

      if (autoEnhance && video) {
        autoEnhance.addEventListener("change", function (e) {
          if (e.target.checked) {
            video.style.filter = "contrast(1.08) brightness(1.04) saturate(1.15)";
            if (window.WEBZONEBW_STUDIO_UI && window.WEBZONEBW_STUDIO_UI.showToast) {
              window.WEBZONEBW_STUDIO_UI.showToast("✨ AI Auto-Enhance Active");
            }
          } else {
            video.style.filter = "none";
            if (window.WEBZONEBW_STUDIO_UI && window.WEBZONEBW_STUDIO_UI.showToast) {
              window.WEBZONEBW_STUDIO_UI.showToast("Auto-Enhance Disabled");
            }
          }
        });
      }

      if (resetBtn) {
        resetBtn.addEventListener("click", function () {
          if (strengthRange && strengthVal) {
            strengthRange.value = 75;
            strengthVal.textContent = "75%";
          }
          if (canvas) {
            canvas.style.opacity = "0.75";
          }
          if (video) {
            video.style.filter = autoEnhance && autoEnhance.checked ? "contrast(1.08) brightness(1.04) saturate(1.15)" : "none";
          }
          document.querySelectorAll(".effect-card.active").forEach(function (c) {
            c.classList.remove("active");
            c.setAttribute("aria-pressed", "false");
          });
          if (window.WEBZONEBW_ER && typeof window.WEBZONEBW_ER.applyFilter === "function") {
            window.WEBZONEBW_ER.applyFilter("normal", "effect");
          }
          if (window.WEBZONEBW_STUDIO_UI && window.WEBZONEBW_STUDIO_UI.showToast) {
            window.WEBZONEBW_STUDIO_UI.showToast("↺ All Studio Effects & Strength Reset");
          }
        });
      }
    },

    renderHubSections: function () {
      // Inject dynamic hubs into er/index.html if placeholders exist, or append to main content
      var mainContainer =
        document.querySelector(".er-layout-container main") || document.body;
      if (!document.getElementById("webzoneStudioHubSections")) {
        var hubDiv = document.createElement("div");
        hubDiv.id = "webzoneStudioHubSections";
        hubDiv.className = "er-hub-sections-wrap";

        // Build Lenses Discovery & Marketplace Slabs with Wise Layout
        var lensesHtml = window.WEBZONEBW_STUDIO_REGISTRY.lenses
          .map(function (lens) {
            /* STANDARD NAME LOOKUP — prefer canonical name/id from the
               standard lens package, fall back to the registry entry. */
            var standardLens = getStandardLens(lens.id) || {};
            var lensName = standardLens.name || lens.name;
            var lensCategory = standardLens.category || lens.category;
            var lens = Object.assign({}, lens, {
              name: lensName,
              category: lensCategory
            });
            var owned = window.WEBZONEBW_ENTITLEMENT_MANAGER.isLensOwned(
              lens.id,
            );
            var pack = window.WEBZONEBW_STUDIO_REGISTRY.featurePacks.find(function (p) {
              return p.id === lens.featurePackId || p.lensId === lens.id;
            });
            var effects = lens.effects || (pack ? pack.effects : []) || [];
            var tagsHtml = effects.slice(0, 3).map(function (eff) {
              return `<span class="er-pack-tag">⚡ ${eff}</span>`;
            }).join("");

            if (pack && pack.sounds && pack.sounds.length > 0) {
              tagsHtml += `<span class="er-pack-tag sound-tag">🎵 Sound Loop</span>`;
            }

            var icon = "✨";
            if (lens.id.includes("cyber")) icon = "⚡";
            else if (lens.id.includes("volcanic")) icon = "🌋";
            else if (lens.id.includes("spectral") || lens.id.includes("phantom")) icon = "👻";
            else if (lens.id.includes("pumpkin")) icon = "🎃";
            else if (lens.id.includes("cartoon")) icon = "🎨";

            var categoryClass = lens.isPremium ? "cat-premium" : "cat-free";

            return `
                        <div class="er-hub-card ${lens.isPremium ? "premium-card" : "standard-card"} ${categoryClass}" data-lens-id="${lens.id}">
                            <div class="er-hub-card-topbar">
                                <span class="er-hub-badge ${lens.isPremium ? "badge-premium" : "badge-included"}">
                                    ${lens.category} ${lens.isPremium ? "💎" : "✨"}
                                </span>
                                <span class="er-owner-status ${owned ? "status-owned" : "status-locked"}">
                                    ${owned ? "✅ Included / Active" : "🔒 Pro Pack · $5.99"}
                                </span>
                            </div>

                            <div class="er-hub-card-title-row">
                                <span class="er-lens-icon" aria-hidden="true">${icon}</span>
                                <div>
                                    <h4>${lens.name}</h4>
                                    <span class="er-pack-name">${pack ? pack.name : "Feature Suite"}</span>
                                </div>
                            </div>

                            <p class="er-hub-card-desc">${lens.description}</p>

                            <div class="er-pack-tags-strip">
                                ${tagsHtml}
                            </div>

                            <div class="er-hub-card-footer">
                                <button type="button" class="btn btn-sm er-try-lens-btn" data-lens-id="${lens.id}" title="Activate this lens on live camera">
                                    ⚡ Try Live in Studio
                                </button>
                                <button type="button" class="btn btn-sm view-pack-btn" data-lens-id="${lens.id}" title="Inspect full feature pack assets and sounds">
                                    📦 View Feature Pack
                                </button>
                            </div>
                        </div>
                    `;
          })
          .join("");

        // Build News & Updates
        var newsHtml = window.WEBZONEBW_STUDIO_REGISTRY.news
          .map(function (n) {
            var titleHtml = n.url
              ? `<a href="${n.url}" target="_blank" rel="noopener"><h5>${n.title}</h5></a>`
              : `<h5>${n.title}</h5>`;
            return `
                        <div class="er-news-item">
                            <div class="er-news-item-header">
                                <span class="er-badge-pill ${n.status.toLowerCase()}">${n.status}</span>
                                <small class="er-news-date">${n.date}</small>
                            </div>
                            <div class="er-news-body">
                                ${titleHtml}
                                <p>${n.excerpt}</p>
                            </div>
                        </div>
                    `;
          })
          .join("");

        var allLensCount = window.WEBZONEBW_STUDIO_REGISTRY.lenses.length;
        var freeLensCount = window.WEBZONEBW_STUDIO_REGISTRY.lenses.filter(function (lens) {
          return !lens.isPremium;
        }).length;
        var premiumLensCount = allLensCount - freeLensCount;

        hubDiv.innerHTML = `
                    <section class="er-section-block" id="lensDiscoveryHub">
                        <div class="er-section-header">
                            <div class="er-section-title-wrap">
                                <span class="er-section-sparkle" aria-hidden="true">🔮</span>
                                <div>
                                    <h2>Lens Discovery & Feature Packs</h2>
                                    <p class="er-section-desc">Modular AR lenses, shaders, soundscapes, and feature packs crafted for WebZoneBW-ER Studio.</p>
                                </div>
                            </div>

                            <div class="er-hub-filter-tabs" role="tablist" aria-label="Filter Lens Packs">
                                <button type="button" class="er-hub-tab active" data-filter="all">All Packs (${allLensCount})</button>
                                <button type="button" class="er-hub-tab" data-filter="free">Free Included (${freeLensCount})</button>
                                <button type="button" class="er-hub-tab" data-filter="premium">Premium Pro 💎 (${premiumLensCount})</button>
                            </div>
                        </div>

                        <div class="er-hub-grid" id="erHubGrid">${lensesHtml}</div>
                    </section>

                    <section class="er-section-block" id="newsUpdatesHub">
                        <div class="er-section-header">
                            <div class="er-section-title-wrap">
                                <span class="er-section-sparkle" aria-hidden="true">📰</span>
                                <div>
                                    <h2>Lens News & Updates Pipeline</h2>
                                    <p class="er-section-desc">Real-time releases, shader maintenance notices, and new effect announcements for active studio users.</p>
                                </div>
                            </div>
                        </div>
                        <div class="er-news-list">${newsHtml}</div>
                    </section>
                `;

        mainContainer.appendChild(hubDiv);

        // Bind filter tabs
        hubDiv.querySelectorAll(".er-hub-tab").forEach(function (tab) {
          tab.addEventListener("click", function () {
            hubDiv.querySelectorAll(".er-hub-tab").forEach(function (t) {
              t.classList.remove("active");
            });
            tab.classList.add("active");
            var filter = tab.getAttribute("data-filter");
            var cards = hubDiv.querySelectorAll(".er-hub-card");
            cards.forEach(function (card) {
              if (filter === "all") {
                card.style.display = "flex";
              } else if (filter === "free") {
                card.style.display = card.classList.contains("cat-free") ? "flex" : "none";
              } else if (filter === "premium") {
                card.style.display = card.classList.contains("cat-premium") ? "flex" : "none";
              }
            });
          });
        });

        // Bind Try Live Lens buttons
        hubDiv.querySelectorAll(".er-try-lens-btn").forEach(function (btn) {
          btn.addEventListener("click", function () {
            var lid = btn.getAttribute("data-lens-id");
            var lens = window.WEBZONEBW_STUDIO_REGISTRY.lenses.find(function (item) {
              return item.id === lid;
            });
            /* STANDARD CALL — resolve filterId via the standard lens package */
            var standardLens = getStandardLens(lid);
            var filterTarget = (standardLens && standardLens.filterId) ||
              (lens && lens.filterId) || "studiohd";

            var cameraNavigation = document.querySelector('[data-er-nav="camera"]');
            if (cameraNavigation) {
              cameraNavigation.click();
            } else {
              var camera = document.getElementById("cameraViewport");
              if (camera) camera.scrollIntoView({ behavior: "smooth", block: "center" });
            }

            if (window.WEBZONEBW_ER && typeof window.WEBZONEBW_ER.applyFilter === "function") {
              window.WEBZONEBW_ER.applyFilter(filterTarget, "lens");
            } else {
              var effCard = document.querySelector('.effect-card[data-filter="' + filterTarget + '"]');
              if (effCard) effCard.click();
            }

            /* STANDARD NAME — canonical name from the lens package */
            if (window.WEBZONEBW_STUDIO_UI && window.WEBZONEBW_STUDIO_UI.showToast) {
              var toastLens = getStandardLens(lid);
              var toastName = (toastLens && toastLens.name) || lid.replace(/-/g, " ").toUpperCase();
              window.WEBZONEBW_STUDIO_UI.showToast("⚡ Activated " + toastName + " in Studio!");
            }
          });
        });

        // Bind view pack click events
        hubDiv.querySelectorAll(".view-pack-btn").forEach(function (btn) {
          btn.addEventListener("click", function () {
            var lid = btn.getAttribute("data-lens-id");
            window.WEBZONEBW_STUDIO_UI.openFeaturePackModal(lid);
          });
        });
      }
    },

    // Updates the "✅ Included / Active" vs "🔒 Pro Pack" badges on the
    // already-rendered marketplace hub cards in place, so a successful
    // checkout unlocks a lens immediately without a full re-render/reload.
    refreshHubOwnership: function () {
      document.querySelectorAll(".er-hub-card[data-lens-id]").forEach(function (card) {
        var lensId = card.getAttribute("data-lens-id");
        var owned = window.WEBZONEBW_ENTITLEMENT_MANAGER.isLensOwned(lensId);
        var statusEl = card.querySelector(".er-owner-status");
        if (statusEl) {
          statusEl.classList.toggle("status-owned", owned);
          statusEl.classList.toggle("status-locked", !owned);
          statusEl.textContent = owned ? "✅ Included / Active" : "🔒 Pro Pack · $5.99";
        }
      });
    },
  };

  function initStudioPipeline() {
    window.WEBZONEBW_STUDIO_UI.renderHubSections();
    window.WEBZONEBW_STUDIO_UI.setupStudioControls();

    if (
      window.WEBZONEBW_LICENSE &&
      typeof window.WEBZONEBW_LICENSE.onStateChange === "function"
    ) {
      window.WEBZONEBW_LICENSE.onStateChange(function () {
        window.WEBZONEBW_STUDIO_UI.refreshHubOwnership();
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initStudioPipeline);
  } else {
    initStudioPipeline();
  }
})();
