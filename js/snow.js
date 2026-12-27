
/* ==========================================================
   WEBZONEBW — Snow Engine (shared, reusable)
   Gentle continuous falling snow. Single source of truth:
   css/snow.css + js/snow.js.
   
   Features:
   - Auto-initialises once per page load
   - No duplicate overlays (idempotent)
   - pointer-events: none / position: fixed
   - Respects prefers-reduced-motion (no snow)
   - Pauses when the browser tab is hidden
   - Lower density on mobile / low-performance / data-saver
   - Never breaks existing navigation, theme, or interactions
   ========================================================== */

(function (window, document) {
    "use strict";

    var OVERLAY_ID = "webzone-snow-overlay";
    var ENGINE_ID = "webzone-snow-js";
    var CLASS_OVERLAY = "webzone-snow-overlay";
    var CLASS_FLAKE = "webzone-snow-flake";
    var CLASS_GLOW = "glow";
    var CLASS_PAUSED = "paused";
    var CLASS_LOW_PERF = "low-perf";

    var win = window;
    var doc = document;
    var nav = win.navigator || {};

    var overlay = null;
    var flakes = [];
    var active = false;
    var started = false;

    if (win.WebZoneSnow) {
        // Already defined (e.g. loaded twice). Keep the first instance.
        return;
    }

    function rand(min, max) {
        return Math.random() * (max - min) + min;
    }

    function isReducedMotion() {
        return !!(win.matchMedia &&
            win.matchMedia("(prefers-reduced-motion: reduce)").matches);
    }

    function particleCount() {
        var w = win.innerWidth || doc.documentElement.clientWidth || 0;
        var connection = nav.connection || nav.mozConnection || nav.webkitConnection;
        var lowPerf = !!(connection &&
            (connection.saveData ||
                connection.effectiveType === "slow-2g" ||
                connection.effectiveType === "2g"));
        var isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
            nav.userAgent || ""
        );

        // Respect reduced motion: no particles.
        if (isReducedMotion()) {
            return 0;
        }

        if (lowPerf) {
            return 10;
        }
        if (isMobile || w < 600) {
            return 11;   // mobile: ~8–15
        }
        if (w < 1024) {
            return 21;   // tablet: ~15–25
        }
        return 34;       // desktop: ~25–40
    }

    function ensureOverlay() {
        var existing = doc.getElementById(OVERLAY_ID);
        if (existing) {
            return existing;
        }
        var el = doc.createElement("div");
        el.id = OVERLAY_ID;
        el.className = CLASS_OVERLAY;
        el.setAttribute("aria-hidden", "true");
        // position: fixed full viewport; stays behind content by DOM order
        var body = doc.body || doc.documentElement;
        body.insertBefore(el, body.firstChild);
        return el;
    }

    function createFlake() {
        var flake = doc.createElement("span");
        flake.className = CLASS_FLAKE;

        var size = rand(2, 7);
        var duration = rand(7, 16);
        var delay = rand(0, 16);
        var left = rand(0, 100);
        var top = rand(-14, 2);
        var drift = rand(-26, 26);
        var opacity = rand(0.55, 0.88);
        var glow = Math.random() < 0.10; // occasional ice-blue glow

        flake.style.width = size + "px";
        flake.style.height = size + "px";
        flake.style.left = left + "%";
        flake.style.top = top + "%";
        flake.style.setProperty("--flake-opacity", opacity);
        flake.style.setProperty("--drift-x", drift + "px");
        flake.style.animationDuration = duration + "s";
        flake.style.animationDelay = delay + "s";

        if (glow) {
            flake.classList.add(CLASS_GLOW);
        }
        return flake;
    }

    function start() {
        if (started) {
            return;
        }
        started = true;

        if (isReducedMotion()) {
            active = true; // honoured (snow suppressed via CSS)
            return;
        }

        overlay = ensureOverlay();
        var count = particleCount();

        // Apply low-perf class so CSS can simplify if desired.
        var connection = nav.connection || nav.mozConnection || nav.webkitConnection;
        var lowPerf = !!(connection &&
            (connection.saveData ||
                connection.effectiveType === "slow-2g" ||
                connection.effectiveType === "2g"));
        if (lowPerf && overlay) {
            overlay.classList.add(CLASS_LOW_PERF);
        }

        for (var i = 0; i < count; i++) {
            overlay.appendChild(createFlake());
        }

        active = true;
        bindVisibility();
    }

    function bindVisibility() {
        var onVisibilityChange = function () {
            if (!overlay) {
                return;
            }
            if (doc.visibilityState === "hidden") {
                overlay.classList.add(CLASS_PAUSED);
            } else {
                overlay.classList.remove(CLASS_PAUSED);
            }
        };
        try {
            doc.addEventListener("visibilitychange", onVisibilityChange, {
                passive: true,
            });
        } catch (error) {
            // Ignore listener failures; snow still works.
        }
    }

    function init() {
        if (doc.getElementById(OVERLAY_ID)) {
            active = true;
            started = true;
            return;
        }
        start();
    }

    // Self-initialise when this script executes.
    if (doc.readyState === "loading") {
        doc.addEventListener("DOMContentLoaded", init, { once: true });
    } else {
        init();
    }

    // Public API (read-only-ish)
    win.WebZoneSnow = {
        version: "1.0.0",
        init: init,
        active: function () {
            return active;
        },
        pause: function () {
            if (overlay) {
                overlay.classList.add(CLASS_PAUSED);
            }
        },
        resume: function () {
            if (overlay) {
                overlay.classList.remove(CLASS_PAUSED);
            }
        },
        destroy: function () {
            if (overlay && overlay.parentNode) {
                overlay.parentNode.removeChild(overlay);
            }
            overlay = null;
            flakes = [];
            active = false;
            started = false;
        },
    };
})(window, document);
