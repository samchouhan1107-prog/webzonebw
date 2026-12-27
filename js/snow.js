/* ==========================================================
   WEBZONEBW — Snow Engine (shared, reusable)
   Gentle continuous falling snow. Single source of truth:
   css/snow.css + js/snow.js.

   Features:
   - Auto-initialises once per page load
   - Fully idempotent initialisation (safe to call repeatedly)
   - Existing-overlay detection always re-queries the DOM so the
     public API references the correct overlay
   - Mixed ❄️ snowflake glyphs + subtle white particles
   - Occasional ice-blue glowing flakes
   - pointer-events: none / position: fixed (never blocks interaction)
   - Respects prefers-reduced-motion, including dynamic changes
   - Pauses when the browser tab is hidden; resumes on return
   - Density adjusts on viewport resize without flicker
   - destroy() removes overlay + all listeners; safe to reinitialise
   - Never touches theme switching, navigation, auth, payments or ER Studio
   ========================================================== */

(function (window, document) {
    "use strict";

    var OVERLAY_ID = "webzone-snow-overlay";
    var CLASS_OVERLAY = "webzone-snow-overlay";
    var CLASS_FLAKE = "webzone-snow-flake";
    var CLASS_GLYPH = "webzone-snow-glyph";
    var CLASS_DOT = "webzone-snow-dot";
    var CLASS_GLOW = "webzone-snow-glow";
    var CLASS_PAUSED = "webzone-snow-paused";
    var CLASS_LOW_PERF = "webzone-snow-low-perf";

    var win = window;
    var doc = document;
    var nav = win.navigator || {};

    var overlay = null;        // cached reference, always re-synced from DOM
    var flakes = [];           // [{ el, type }]
    var listeners = [];        // registered listeners for teardown
    var reducedMotionMedia = null;
    var resizeTimer = null;
    var active = false;
    var started = false;

    function rand(min, max) {
        return Math.random() * (max - min) + min;
    }

    function isReducedMotion() {
        return !!(win.matchMedia &&
            win.matchMedia("(prefers-reduced-motion: reduce)").matches);
    }

    function targetCount() {
        var w = win.innerWidth || doc.documentElement.clientWidth || 0;
        var connection = nav.connection || nav.mozConnection || nav.webkitConnection;
        var lowPerf = !!(connection &&
            (connection.saveData ||
                connection.effectiveType === "slow-2g" ||
                connection.effectiveType === "2g"));
        var isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
            nav.userAgent || ""
        );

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

    // Always re-sync the cached overlay from the DOM so the public API
    // references the correct overlay even after destroy/reinit.
    function getOverlay() {
        overlay = doc.getElementById(OVERLAY_ID);
        return overlay;
    }

    function ensureOverlay() {
        var el = getOverlay();
        if (el) {
            return el;
        }
        var body = doc.body || doc.documentElement;
        el = doc.createElement("div");
        el.id = OVERLAY_ID;
        el.className = CLASS_OVERLAY;
        el.setAttribute("aria-hidden", "true");
        // First child of <body> so later content paints on top;
        // pointer-events: none keeps it out of every interaction.
        body.insertBefore(el, body.firstChild);
        overlay = el;
        return el;
    }

    function createFlake() {
        var type = Math.random() < 0.6 ? "glyph" : "dot";
        var size = rand(2, 7);
        var duration = rand(7, 16);
        var delay = rand(0, 16);
        var left = rand(0, 100);
        var top = rand(-14, 2);
        var drift = rand(-26, 26);
        var opacity = rand(0.55, 0.88);
        var glow = Math.random() < 0.10; // occasional ice-blue glow

        var flake = doc.createElement("span");
        flake.className = CLASS_FLAKE + " " + (type === "glyph" ? CLASS_GLYPH : CLASS_DOT);
        if (glow) {
            flake.classList.add(CLASS_GLOW);
        }

        if (type === "glyph") {
            flake.textContent = "\u2744\uFE0F"; // ❄️
            flake.style.fontSize = size + "px";
            flake.style.lineHeight = "1";
        } else {
            flake.style.width = size + "px";
            flake.style.height = size + "px";
            flake.style.borderRadius = "50%";
            flake.style.background = "var(--webzone-snow-color)";
        }

        flake.style.left = left + "%";
        flake.style.top = top + "%";
        flake.style.setProperty("--flake-opacity", opacity);
        flake.style.setProperty("--drift-x", drift + "px");
        flake.style.animationDuration = duration + "s";
        flake.style.animationDelay = delay + "s";

        return { el: flake, type: type };
    }

    function addFlakes(n) {
        if (!overlay || n <= 0) {
            return;
        }
        for (var i = 0; i < n; i++) {
            var f = createFlake();
            overlay.appendChild(f.el);
            flakes.push(f);
        }
    }

    function removeFlakes(n) {
        if (n <= 0) {
            return;
        }
        var toRemove = Math.min(n, flakes.length);
        for (var i = 0; i < toRemove; i++) {
            var f = flakes.pop();
            if (f.el && f.el.parentNode === overlay) {
                overlay.removeChild(f.el);
            }
        }
    }

    function syncDensity() {
        var target = targetCount();
        var current = flakes.length;

        if (target === 0) {
            removeFlakes(current);
            if (overlay) {
                overlay.style.display = "none";
            }
        } else {
            if (overlay) {
                overlay.style.display = "";
            }
            if (target > current) {
                addFlakes(target - current);
            } else if (target < current) {
                removeFlakes(current - target);
            }
        }

        var connection = nav.connection || nav.mozConnection || nav.webkitConnection;
        var lowPerf = !!(connection &&
            (connection.saveData ||
                connection.effectiveType === "slow-2g" ||
                connection.effectiveType === "2g"));
        if (overlay) {
            overlay.classList.toggle(CLASS_LOW_PERF, lowPerf);
        }
    }

    function onVisibilityChange() {
        if (!getOverlay()) {
            return;
        }
        overlay.classList.toggle(CLASS_PAUSED, doc.visibilityState === "hidden");
    }

    function onReducedMotionChange() {
        syncDensity();
    }

    function onResize() {
        if (resizeTimer) {
            clearTimeout(resizeTimer);
        }
        resizeTimer = setTimeout(syncDensity, 150);
    }

    function register(target, type, handler, opts, unsubscribe) {
        try {
            target.addEventListener(type, handler, opts);
        } catch (error) {
            // Legacy fallbacks handled by callers.
        }
        listeners.push({
            target: target,
            type: type,
            handler: handler,
            opts: opts,
            unsubscribe: unsubscribe || function () {
                try {
                    target.removeEventListener(type, handler, opts);
                } catch (error) {
                    // ignore teardown failures
                }
            },
        });
    }

    function removeAllListeners() {
        listeners.forEach(function (item) {
            try {
                if (typeof item.unsubscribe === "function") {
                    item.unsubscribe();
                } else {
                    item.target.removeEventListener(item.type, item.handler, item.opts);
                }
            } catch (error) {
                // ignore teardown failures
            }
        });
        listeners = [];
    }

    function bind() {
        if (doc) {
            register(doc, "visibilitychange", onVisibilityChange, { passive: true });
        }
        if (win.matchMedia) {
            reducedMotionMedia = win.matchMedia("(prefers-reduced-motion: reduce)");
            var handler = onReducedMotionChange;
            if (typeof reducedMotionMedia.addEventListener === "function") {
                register(reducedMotionMedia, "change", handler, null);
            } else if (typeof reducedMotionMedia.addListener === "function") {
                reducedMotionMedia.addListener(handler);
                listeners.push({
                    target: reducedMotionMedia,
                    type: "change",
                    handler: handler,
                    opts: null,
                    unsubscribe: function () {
                        try {
                            reducedMotionMedia.removeListener(handler);
                        } catch (error) {
                            // ignore
                        }
                    },
                });
            }
        }
        register(win, "resize", onResize, { passive: true });
    }

    function start() {
        if (started) {
            return;
        }
        started = true;
        ensureOverlay();
        bind();
        syncDensity();
        active = true;
    }

    function init() {
        if (started) {
            return;
        }
        if (getOverlay()) {
            // Overlay already exists (e.g. injected directly into HTML) but
            // the engine has not started — bind lifecycle handlers only.
            started = true;
            bind();
            syncDensity();
            active = true;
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

    function destroy() {
        if (resizeTimer) {
            clearTimeout(resizeTimer);
            resizeTimer = null;
        }
        removeAllListeners();
        reducedMotionMedia = null;
        if (overlay && overlay.parentNode) {
            overlay.parentNode.removeChild(overlay);
        }
        overlay = null;
        flakes = [];
        active = false;
        started = false;
    }

    // Public API
    win.WebZoneSnow = {
        version: "1.1.0",
        init: init,
        active: function () {
            return active;
        },
        pause: function () {
            getOverlay();
            if (overlay) {
                overlay.classList.add(CLASS_PAUSED);
            }
        },
        resume: function () {
            getOverlay();
            if (overlay) {
                overlay.classList.remove(CLASS_PAUSED);
            }
        },
        refreshDensity: syncDensity,
        destroy: destroy,
    };
})(window, document);
