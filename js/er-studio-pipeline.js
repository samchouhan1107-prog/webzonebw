/* =====================================================
   WEBZONEBW-ER STUDIO EXTENDED DATA & PIPELINE
   Feature Packs, Lenses, Articles, News, Sounds,
   Hardware Care, Remote Assistance & PayPal checkout flow.
   ===================================================== */

(function () {
  "use strict";

  window.WEBZONEBW_STUDIO_REGISTRY = {
    lenses: [
      {
        id: "neon-cyber-lens",
        name: "Neon Cyber Lens",
        thumbnail: "../assets/logo.png",
        category: "Premium",
        isPremium: true,
        filterId: "cyberpunk",
        status: "active",
        visibility: "public",
        createdAt: "2024-10-01",
        releasedAt: "2024-10-05",
        featured: true,
        description:
          "Futuristic neon particle grid, cybernetic facial matrix shaders, and glowing neon audio-reactive overlays.",
        featurePackId: "neon-cyber-pack",
        effects: ["Cyber Grid", "Neon Edge", "Matrix Particle Rain"],
      },
      {
        id: "volcanic-ember-lens",
        name: "Volcanic Ember Lens",
        thumbnail: "../assets/logo.png",
        category: "Featured",
        isPremium: false,
        filterId: "volcanic-lava",
        status: "active",
        visibility: "public",
        createdAt: "2024-10-01",
        releasedAt: "2024-10-02",
        featured: true,
        description:
          "Atmospheric volcanic embers, warm lava color grading, and organic heat shimmer shaders.",
        featurePackId: "volcanic-ember-pack",
        effects: ["Ember Drift", "Lava Grade", "Heat Shimmer"],
      },
      {
        id: "phantom-spectral-lens",
        name: "Phantom Spectral Lens",
        thumbnail: "../assets/logo.png",
        category: "New",
        isPremium: true,
        filterId: "glitch",
        status: "active",
        visibility: "public",
        createdAt: "2024-10-10",
        releasedAt: "2024-10-15",
        featured: true,
        description:
          "Ethereal ghost haunting shaders, chromatic aberration glitch trails, and spooky spectral glows.",
        featurePackId: "phantom-spectral-pack",
        effects: ["Spectral Glow", "Chromatic Glitch", "Ghostly Trail"],
      },
      {
        id: "pumpkin-patch-lens",
        name: "Pumpkin Patch Lens",
        thumbnail: "../assets/logo.png",
        category: "Free",
        isPremium: false,
        filterId: "pumpkin-pose",
        status: "active",
        visibility: "public",
        createdAt: "2024-09-15",
        releasedAt: "2024-09-20",
        featured: false,
        description:
          "Classic Halloween jack-o-lantern glowing highlights, autumn leaf particles, and cozy warmth.",
        featurePackId: "pumpkin-patch-pack",
        effects: ["Pumpkin Glow", "Autumn Leaves"],
      },
      {
        id: "cartoon-pop-lens",
        name: "Cartoon Pop Lens",
        thumbnail: "../assets/logo.png",
        category: "Creative",
        isPremium: false,
        filterId: "cartoon",
        status: "active",
        visibility: "public",
        createdAt: "2026-12-02",
        releasedAt: "2026-12-02",
        featured: true,
        description:
          "A playful, original cartoon look with color-quantized shading, bold comic framing, and action-line accents.",
        featurePackId: "cartoon-pop-pack",
        effects: ["Cartoon Cel shading", "Bold comic outlines"],
      },
    ],

    featurePacks: [
      {
        id: "neon-cyber-pack",
        name: "Neon Cyber Feature Pack",
        lensId: "neon-cyber-lens",
        description:
          "Complete cybernetic enhancement suite including the Neon Cyber Lens, custom synthwave audio-reactive tunes, cyberpunk HUD overlays, and exclusive maintenance guides.",
        assets: ["cyber-hud-overlay.png", "synthwave-loop.mp3"],
        effects: ["Cyber Grid", "Neon Edge", "Matrix Particle Rain"],
        sounds: ["synthwave-loop.mp3", "cyber-chime.wav"],
        articles: ["neon-cyber-getting-started", "cyber-hardware-care"],
        isPremium: true,
        createdAt: "2024-10-05",
        updatedAt: "2024-10-20",
      },
      {
        id: "volcanic-ember-pack",
        name: "Volcanic Ember Feature Pack",
        lensId: "volcanic-ember-lens",
        description:
          "Volcanic atmospheric bundle featuring ember shaders, warm tone grading, and thermal camera setup tips.",
        assets: ["ember-overlay.png"],
        effects: ["Ember Drift", "Lava Grade"],
        sounds: ["volcanic-ambient.mp3"],
        articles: ["volcanic-lens-guide"],
        isPremium: false,
        createdAt: "2024-10-02",
        updatedAt: "2024-10-10",
      },
      {
        id: "phantom-spectral-pack",
        name: "Phantom Spectral Feature Pack",
        lensId: "phantom-spectral-lens",
        description:
          "Spooky spectral package with haunting ghost shaders, chromatic glitch filters, and audio resonance packs.",
        assets: ["spectral-overlay.png"],
        effects: ["Spectral Glow", "Chromatic Glitch"],
        sounds: ["ghostly-whisper.mp3"],
        articles: ["phantom-spectral-masterclass"],
        isPremium: true,
        createdAt: "2024-10-15",
        updatedAt: "2024-10-22",
      },
      {
        id: "pumpkin-patch-pack",
        name: "Pumpkin Patch Feature Pack",
        lensId: "pumpkin-patch-lens",
        description:
          "Seasonal autumn patch essentials for family-friendly Halloween photos and recordings.",
        assets: ["pumpkin-badge.png"],
        effects: ["Pumpkin Glow", "Autumn Leaves"],
        sounds: [],
        articles: [],
        isPremium: false,
        createdAt: "2024-09-20",
        updatedAt: "2024-09-20",
      },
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
          { id: "behind-a-lens", title: "Behind the Creation of a WebZoneBW Lens", lensId: "neon-cyber-lens", featurePackId: "neon-cyber-pack" },
          { id: "new-premium-effects", title: "New Premium Effects & Creative Updates", lensId: "phantom-spectral-lens", featurePackId: "phantom-spectral-pack" },
          { id: "best-camera-filters", title: "Best Ways to Use WebZoneBW Camera Filters", lensId: "volcanic-ember-lens", featurePackId: "volcanic-ember-pack" },
          { id: "halloween-studio-releases", title: "Halloween Studio: New Experiences & Releases", lensId: "pumpkin-patch-lens", featurePackId: "pumpkin-patch-pack" },
          { id: "sounds-tunes-effects", title: "WebZoneBW Sounds, Tunes & Visual Effects", lensId: "neon-cyber-lens", featurePackId: "neon-cyber-pack" },
          { id: "lens-setup-hardware-care", title: "Lens Setup, Camera Tips & Hardware Care", lensId: null, featurePackId: null },
          { id: "studio-troubleshooting", title: "WebZoneBW Studio Troubleshooting Guide", lensId: null, featurePackId: null },
          { id: "upcoming-lenses", title: "Upcoming Lenses, Features & Experiments", lensId: null, featurePackId: null },
        ],
      },
      {
        id: "neon-cyber-getting-started",
        title: "Getting Started with Neon Cyber Lens",
        slug: "getting-started-neon-cyber-lens",
        excerpt:
          "Learn how to configure your camera lighting and calibrate facial mesh tracking for optimal cyberpunk shader performance.",
        content:
          "Welcome to the Neon Cyber Feature Pack! To achieve the most vibrant neon particle and grid response, ensure your face is evenly lit with balanced ambient lighting. Utilize the WebZoneBW Studio camera tilt controls to precisely position the cybernetic HUD overlays. Calibrate your facial mesh tracking in a well-lit environment to maximize shader responsiveness.",
        thumbnail: "../assets/logo.png",
        category: "Tutorial",
        contentType: "ARTICLE",
        lensId: "neon-cyber-lens",
        featurePackId: "neon-cyber-pack",
        publishedAt: "2024-10-06",
        updatedAt: "2024-10-18",
        status: "published",
        visibility: "owned",
        isPremium: true,
        isOwnedContent: true,
        featured: true,
      },
      {
        id: "volcanic-lens-guide",
        title: "Mastering Volcanic Ember Shaders",
        slug: "mastering-volcanic-ember-shaders",
        excerpt:
          "Discover tips and tricks for creating cinematic fiery portraits using the Volcanic Ember Lens.",
        content:
          "Volcanic embers react in real-time to your camera motion. For best results, try gentle, fluid panning to watch the particle drift synchronize perfectly with your frame rate and facial expressions. This effect is optimized for high-contrast environments.",
        thumbnail: "../assets/logo.png",
        category: "Getting Started",
        contentType: "TUTORIAL",
        lensId: "volcanic-ember-lens",
        featurePackId: "volcanic-ember-pack",
        publishedAt: "2024-10-03",
        updatedAt: "2024-10-03",
        status: "published",
        visibility: "public",
        isPremium: false,
        isOwnedContent: false,
        featured: false,
      },
      {
        id: "phantom-spectral-masterclass",
        title: "Phantom Spectral Glitch Masterclass",
        slug: "phantom-spectral-glitch-masterclass",
        excerpt:
          "Advanced guide to chromatic aberration and ghostly veil shaders in WebZoneBW-ER Studio.",
        content:
          "Unlock eerie spectral dimensions with these high-performance chromatic glitch filters. Perfect for atmospheric Halloween storytelling, cinematic reels, and immersive digital photography. Follow our guide to fine-tune your tracking settings for the best glitch synchronization.",
        thumbnail: "../assets/logo.png",
        category: "Studio Updates",
        contentType: "ARTICLE",
        lensId: "phantom-spectral-lens",
        featurePackId: "phantom-spectral-pack",
        publishedAt: "2024-10-16",
        updatedAt: "2024-10-22",
        status: "published",
        visibility: "owned",
        isPremium: true,
        isOwnedContent: true,
        featured: true,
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
        id: "news-101",
        title: "Neon Cyber Lens v1.2 Update Released",
        excerpt:
          "Enhanced neon particle shader efficiency and new audio reactivity controls.",
        category: "LENS_UPDATE",
        lensId: "neon-cyber-lens",
        featurePackId: "neon-cyber-pack",
        status: "UPDATED",
        date: "2024-10-20",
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
      {
        id: "news-103",
        title: "Phantom Spectral Lens Now Available in Feature Packs",
        excerpt:
          "New ghostly shaders and chromatic aberration tools added for all Pro Studio members.",
        category: "NEW",
        lensId: "phantom-spectral-lens",
        featurePackId: "phantom-spectral-pack",
        status: "NEW",
        date: "2024-10-15",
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
      {
        id: "hc-cyber-setup",
        title: "Cyber Lens Sensor & Lighting Setup",
        excerpt:
          "Optimal hardware placement and lighting guidelines for high-framerate AR tracking.",
        content:
          "Ensure stable desk mounts or tripod stands when running intensive GPU shaders. Maintain ambient lighting above 300 lux to eliminate sensor noise and frame jitter.",
        category: "Hardware Setup",
        lensId: "neon-cyber-lens",
        featurePackId: "neon-cyber-pack",
      },
    ],

    sounds: [
      {
        id: "sound-synth",
        name: "Synthwave Cyber Pulse",
        type: "tune",
        category: "Ambient",
        duration: "0:45",
        isPremium: true,
        lensId: "neon-cyber-lens",
        featurePackId: "neon-cyber-pack",
      },
      {
        id: "sound-volcanic",
        name: "Volcanic Rumle & Embers",
        type: "sound",
        category: "Effects",
        duration: "0:30",
        isPremium: false,
        lensId: "volcanic-ember-lens",
        featurePackId: "volcanic-ember-pack",
      },
    ],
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

      if (strengthRange && strengthVal) {
        strengthRange.addEventListener("input", function (e) {
          var val = e.target.value;
          strengthVal.textContent = val + "%";
          if (canvas) {
            canvas.style.opacity = (parseFloat(val) / 100).toFixed(2);
          }
        });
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
            var filterTarget = lens && lens.filterId ? lens.filterId : "studiohd";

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

            if (window.WEBZONEBW_STUDIO_UI && window.WEBZONEBW_STUDIO_UI.showToast) {
              window.WEBZONEBW_STUDIO_UI.showToast("⚡ Activated " + lid.replace(/-/g, " ").toUpperCase() + " in Studio!");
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
