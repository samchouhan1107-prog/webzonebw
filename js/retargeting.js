/* ==========================================================
   WEBZONEBW — Google Ads Remarketing v1.0
   ----------------------------------------------------------
   GDPR/ePrivacy compliant: fires only after 'advertising'
   consent is granted via the cookie consent banner.
   Integrates with existing Google Consent Mode v2.
   Reuses the already-loaded gtag.js (GA4) — no extra script.
   ========================================================== */

(function () {
    "use strict";

    // ========================================================
    // CONFIGURATION — replace AW-CONVERSION_ID with your
    // Google Ads conversion / remarketing ID (format: AW-XXXX).
    // ========================================================
    var GOOGLE_ADS_ID = "AW-6980923481"; // <-- REPLACE WITH YOUR GOOGLE ADS ID

    var CONSENT_EVENT = "webzonebw:cookie-consent";
    var CONSENT_KEY = "advertising";

    var isReady = false;
    var pendingEvents = [];

    /* ----------------------------------------------------------
       HELPERS
       ---------------------------------------------------------- */

    function isConfigured() {
        return Boolean(GOOGLE_ADS_ID) && GOOGLE_ADS_ID !== "AW-CONVERSION_ID";
    }

    function queue(eventType, params) {
        pendingEvents.push({ type: eventType, params: params || {} });
        flush();
    }

    function flush() {
        if (!isReady || !isConfigured() || typeof window.gtag !== "function") return;
        while (pendingEvents.length > 0) {
            var ev = pendingEvents.shift();
            window.gtag(ev.type, ev.params);
        }
    }

    /* ----------------------------------------------------------
       CONSENT GATE
       ---------------------------------------------------------- */

    function readStoredCategories() {
        var CK = window.WebZoneCookie;
        if (!CK) return null;
        var raw = CK.getNS("consent", "categories");
        if (!raw) return null;
        try { return JSON.parse(raw); } catch (e) { return null; }
    }

    function isAdvertisingGranted() {
        var cats = readStoredCategories();
        return Boolean(cats && cats[CONSENT_KEY] === true);
    }

    function initRemarketing() {
        if (!isConfigured()) {
            console.warn("[Retargeting] Google Ads ID not configured. Set GOOGLE_ADS_ID in js/retargeting.js");
            return;
        }

        /* Configure Google Ads tag — sends pageview to Google Ads. */
        window.gtag("config", GOOGLE_ADS_ID, {
            send_page_view: true
        });

        isReady = true;
        flush();
    }

    /* Listen for consent changes from the banner. */
    window.addEventListener(CONSENT_EVENT, function (e) {
        var detail = e.detail || {};
        var cats = detail.categories || {};
        if (cats[CONSENT_KEY] === true) {
            initRemarketing();
        } else {
            isReady = false;
        }
    });

    /* If consent was already stored on a previous visit, init now. */
    if (isAdvertisingGranted()) {
        initRemarketing();
    }

    /* ----------------------------------------------------------
       PUBLIC API — window.WebZoneRetargeting
       ---------------------------------------------------------- */

    window.WebZoneRetargeting = {

        /**
         * Track a conversion / custom event in Google Ads.
         * @param {string} action - event name (e.g. 'contact_click', 'project_click')
         * @param {object} [params] - optional { value, currency, ... }
         */
        trackEvent: function (action, params) {
            var payload = Object.assign({ event: action }, params || {});
            if (!isReady) {
                queue("event", payload);
                return;
            }
            window.gtag("event", action, params || {});
        },

        /**
         * Track a conversion with a value (e.g. quote request).
         */
        trackConversion: function (action, value, currency) {
            this.trackEvent(action, {
                value: value,
                currency: currency || "USD"
            });
        },

        /**
         * Check if advertising consent is currently granted.
         */
        isConsentGranted: function () {
            return isReady;
        }

    };

    /* ----------------------------------------------------------
       AUTO-TRACK LANDING PAGE CTAs (event delegation)
       ---------------------------------------------------------- */

    function bindLandingPageClicks() {
        document.addEventListener("click", function (e) {
            if (!isReady) return;

            var target = e.target;
            var link = target.closest && target.closest("a");
            if (!link) return;

            var href = link.getAttribute("href") || "";
            var text = (link.textContent || "").trim().replace(/\s+/g, " ");

            /* Map landing page CTAs to Google Ads event names. */
            var eventName = null;
            var params = {};

            if (href.indexOf("projects.html") !== -1) {
                eventName = "explore_projects_click";
                params.link_text = text;
                params.link_url = href;
            } else if (href.indexOf("contact.html") !== -1) {
                eventName = "contact_me_click";
                params.link_text = text;
                params.link_url = href;
            } else if (href.indexOf("paid-service.html") !== -1) {
                eventName = "paid_services_click";
                params.link_text = text;
                params.link_url = href;
            } else if (href.indexOf("er/index.html") !== -1) {
                eventName = "er_studio_click";
                params.link_text = text;
                params.link_url = href;
            } else if (href.indexOf("resume.html") !== -1) {
                eventName = "view_resume_click";
                params.link_text = text;
                params.link_url = href;
            } else if (href.indexOf("assets/resume/") !== -1) {
                eventName = "download_resume_click";
                params.link_text = text;
                params.link_url = href;
            }

            if (eventName) {
                window.gtag("event", eventName, params);
            }
        });
    }

    /* Auto-bind once DOM is ready. */
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", bindLandingPageClicks);
    } else {
        bindLandingPageClicks();
    }

    /* ----------------------------------------------------------
       AUTO-TRACK CONTACT FORM SUBMISSION (conversion)
       Fires a Google Ads conversion event when the platform's
       contact form is submitted, but only after advertising
       consent has been granted.
       ---------------------------------------------------------- */

    function bindContactForm() {
        var form = document.getElementById("contactMessageForm");
        if (!form) return;

        form.addEventListener("submit", function () {
            if (!isReady) return;
            window.gtag("event", "contact_form_submit", {
                event_category: "Conversion",
                event_label: "Contact Form",
                value: 1
            });
        });
    }

    /* Auto-bind once DOM is ready. */
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", bindContactForm);
    } else {
        bindContactForm();
    }

})();
