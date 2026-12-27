
/* ==========================================================
   WEBZONEBW — Premium Global Snow Engine v1.2.0
   Three depth layers | Gentle diagonal snowfall | Responsive
   Preserves lifecycle, accessibility and public API.
   ========================================================== */

(function (window, document) {
    "use strict";

    var win = window;
    var doc = document;
    var nav = win.navigator || {};

    var ID = "webzone-snow-overlay";
    var OVERLAY = "webzone-snow-overlay";
    var FLAKE = "webzone-snow-flake";

    var overlay = null;
    var flakes = [];
    var listeners = [];
    var reducedMotionMedia = null;
    var resizeTimer = null;
    var active = false;
    var started = false;

    function rand(min, max) {
        return Math.random() * (max - min) + min;
    }

    function getOverlay() {
        overlay = doc.getElementById(ID);
        return overlay;
    }

    function reducedMotion() {
        return !!(win.matchMedia &&
            win.matchMedia("(prefers-reduced-motion: reduce)").matches);
    }

    function connectionInfo() {
        return nav.connection || nav.mozConnection ||
            nav.webkitConnection || {};
    }

    function isLowPerf() {
        var c = connectionInfo();
        return !!(c.saveData ||
            c.effectiveType === "slow-2g" ||
            c.effectiveType === "2g");
    }

    function targetCount() {
        var w = win.innerWidth || 0;
        var mobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i
            .test(nav.userAgent || "");

        if (reducedMotion()) return 0;
        if (isLowPerf()) return 10;
        if (mobile || w < 600) return 11;
        if (w < 1024) return 21;
        return 34;
    }

    function ensureOverlay() {
        var el = getOverlay();
        if (el) return el;

        var body = doc.body || doc.documentElement;
        el = doc.createElement("div");
        el.id = ID;
        el.className = OVERLAY;
        el.setAttribute("aria-hidden", "true");

        body.insertBefore(el, body.firstChild);
        overlay = el;
        return el;
    }

    function variable(name) {
        return getComputedStyle(doc.documentElement)
            .getPropertyValue(name).trim();
    }

    function numberVar(name, fallback) {
        var n = parseFloat(variable(name));
        return isFinite(n) ? n : fallback;
    }

    function chooseLayer() {
        var r = Math.random();
        if (r < 0.30) return "bg";
        if (r < 0.80) return "mid";
        return "fg";
    }

    function createFlake() {
        var layer = chooseLayer();
        var prefix = "--webzone-snow-" + layer + "-";

        var minSize = numberVar(prefix + "min-size", layer === "bg" ? 2 : layer === "mid" ? 8 : 14);
        var maxSize = numberVar(prefix + "max-size", layer === "bg" ? 5 : layer === "mid" ? 14 : 20);

        var minDuration = numberVar(prefix + "min-duration", layer === "bg" ? 14 : layer === "mid" ? 9 : 6);
        var maxDuration = numberVar(prefix + "max-duration", layer === "bg" ? 22 : layer === "mid" ? 15 : 11);

        var minOpacity = numberVar(prefix + "opacity-min", layer === "bg" ? 0.18 : layer === "mid" ? 0.45 : 0.62);
        var maxOpacity = numberVar(prefix + "opacity-max", layer === "bg" ? 0.34 : layer === "mid" ? 0.66 : 0.88);

        var size = rand(minSize, maxSize);
        var duration = rand(minDuration, maxDuration);
        var opacity = rand(minOpacity, maxOpacity);

        var driftBase = numberVar("--webzone-snow-drift-px", 56);
        var drift = -rand(driftBase * 0.65, driftBase * 1.15);
        var rotation = rand(-12, 12);

        var glyph = Math.random() < 0.88;
        var glow = Math.random() < 0.08;

        var el = doc.createElement("span");

        el.className = FLAKE + " webzone-snow-" + layer +
            (glyph ? " webzone-snow-glyph" : " webzone-snow-dot");

        if (glow) el.classList.add("glow");

        if (glyph) {
            el.textContent = glow ? "\uD83E\uDDCA" : "\u2744\uFE0F";
            el.style.fontSize = size + "px";
            el.style.lineHeight = "1";
        } else {
            el.style.width = size + "px";
            el.style.height = size + "px";
        }

        el.style.left = rand(0, 100) + "%";
        el.style.top = rand(-12, 2) + "%";

        el.style.setProperty("--flake-opacity", opacity);
        el.style.setProperty("--drift-x", drift + "px");
        el.style.setProperty("--rotate", rotation + "deg");

        el.style.animationDuration = duration + "s";
        el.style.animationDelay = -rand(0, duration) + "s";

        return { el: el, layer: layer };
    }

    function addFlakes(count) {
        if (!overlay || count <= 0) return;

        for (var i = 0; i < count; i++) {
            var flake = createFlake();
            overlay.appendChild(flake.el);
            flakes.push(flake);
        }
    }

    function removeFlakes(count) {
        var total = Math.min(count, flakes.length);

        for (var i = 0; i < total; i++) {
            var flake = flakes.pop();
            if (flake.el && flake.el.parentNode) {
                flake.el.parentNode.removeChild(flake.el);
            }
        }
    }

    function syncDensity() {
        var target = targetCount();
        var current = flakes.length;

        if (!overlay) return;

        overlay.classList.toggle("low-perf", isLowPerf());

        if (target === 0) {
            removeFlakes(current);
            overlay.style.display = "none";
            return;
        }

        overlay.style.display = "";

        if (target > current) {
            addFlakes(target - current);
        } else if (target < current) {
            removeFlakes(current - target);
        }

        overlay.classList.toggle("paused",
            doc.visibilityState === "hidden");
    }

    function onVisibilityChange() {
        if (!getOverlay()) return;
        overlay.classList.toggle("paused",
            doc.visibilityState === "hidden");
    }

    function onResize() {
        if (resizeTimer) clearTimeout(resizeTimer);
        resizeTimer = setTimeout(function () {
            resizeTimer = null;
            syncDensity();
        }, 150);
    }

    function register(target, type, handler, options, unsubscribe) {
        try {
            target.addEventListener(type, handler, options);
        } catch (error) {
            return;
        }

        listeners.push({
            unsubscribe: unsubscribe || function () {
                target.removeEventListener(type, handler, options);
            }
        });
    }

    function removeListeners() {
        listeners.forEach(function (item) {
            try {
                item.unsubscribe();
            } catch (error) {}
        });
        listeners = [];
    }

    function bind() {
        register(doc, "visibilitychange", onVisibilityChange,
            { passive: true });

        register(win, "resize", onResize, { passive: true });

        if (win.matchMedia) {
            reducedMotionMedia =
                win.matchMedia("(prefers-reduced-motion: reduce)");

            if (reducedMotionMedia.addEventListener) {
                register(reducedMotionMedia, "change",
                    syncDensity, null);
            } else if (reducedMotionMedia.addListener) {
                reducedMotionMedia.addListener(syncDensity);

                listeners.push({
                    unsubscribe: function () {
                        reducedMotionMedia.removeListener(syncDensity);
                    }
                });
            }
        }
    }

    function init() {
        if (started) return;

        started = true;
        ensureOverlay();
        bind();
        syncDensity();
        active = true;
    }

    function destroy() {
        if (resizeTimer) {
            clearTimeout(resizeTimer);
            resizeTimer = null;
        }

        removeListeners();
        reducedMotionMedia = null;

        if (getOverlay() && overlay.parentNode) {
            overlay.parentNode.removeChild(overlay);
        }

        overlay = null;
        flakes = [];
        active = false;
        started = false;
    }

    if (doc.readyState === "loading") {
        doc.addEventListener("DOMContentLoaded", init, { once: true });
    } else {
        init();
    }

    win.WebZoneSnow = {
        version: "1.2.0",
        init: init,
        active: function () { return active; },
        pause: function () {
            if (getOverlay()) overlay.classList.add("paused");
        },
        resume: function () {
            if (getOverlay()) overlay.classList.remove("paused");
        },
        refreshDensity: syncDensity,
        destroy: destroy
    };

})(window, document);
