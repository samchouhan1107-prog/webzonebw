/* ============================================================
 * WEBZONEBW - CHATBOX COMPONENT
 * ------------------------------------------------------------
 * Website chatbox aware of the Paid Access Services section.
 * Provides accurate info from the existing service catalog.
 * Links visitors to the dedicated Paid Services tab.
 * Does not invent prices, features, discounts or payments.
 * Preserves existing chatbox functionality and API integrations.
 * ============================================================ */

(function () {
    "use strict";

    const SERVICE_CATALOG = [
        {
            id: "computer-laptop-troubleshooting",
            name: "Computer/Laptop Repair",
            description: "Hardware and software diagnostics, repairs, and optimization."
        },
        {
            id: "windows-software-setup",
            name: "Windows/Software Setup",
            description: "Installation, configuration, and setup of Windows and applications."
        },
        {
            id: "wifi-router-support",
            name: "Wi-Fi / Router Support",
            description: "Network connectivity, router configuration, and wireless signal issues."
        },
        {
            id: "printer-network-setup",
            name: "Printer / Network Setup",
            description: "Printer installation, network sharing, and peripheral setup."
        },
        {
            id: "remote-technical-assistance",
            name: "Remote Technical Assistance",
            description: "Remote desktop support and guided technical help."
        },
        {
            id: "appointment-follow-up",
            name: "Appointment / Follow-Up",
            description: "Scheduled service appointments and post-service follow-up."
        }
    ];

    /*
     * Build root-relative URLs for internal links so they work from ANY page
     * depth (/, /er/, /articles/<slug>/...). Previously these were plain
     * relative paths, which broke on nested pages and dropped users onto the
     * unstyled 404 fallback after a few chat queries.
     */
    function siteUrl(file) {
        const segments = location.pathname.split("/").filter(Boolean);
        // The last segment is usually the current page (e.g. index.html);
        // directory-style URLs already end with a slash so no segment is dropped.
        const isFile = /\.html?$/i.test(segments[segments.length - 1] || "");
        const depth = Math.max(0, segments.length - (isFile ? 1 : 0));
        return "../".repeat(depth) + file;
    }

    const PAID_SERVICE_URL = siteUrl("paid-service.html");
    const CONTACT_URL = siteUrl("contact.html");

    // State
    let isOpen = false;
    let container = null;

    // ---------- Helpers ----------
    function escapeHTML(value) {
        return String(value == null ? "" : value).replace(/[&<>"']/g, function (character) {
            return {
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#39;"
            }[character];
        });
    }

    function normalize(text) {
        return String(text || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
    }

    function matchService(query) {
        const q = normalize(query);
        for (const service of SERVICE_CATALOG) {
            const name = normalize(service.name);
            const desc = normalize(service.description);
            if (q === name || q.includes(name) || name.includes(q)) return service;
            if (q.includes("computer") || q.includes("laptop")) {
                if (service.id === "computer-laptop-troubleshooting") return service;
            }
            if (q.includes("window") || q.includes("software")) {
                if (service.id === "windows-software-setup") return service;
            }
            if (q.includes("wifi") || q.includes("wi-fi") || q.includes("router")) {
                if (service.id === "wifi-router-support") return service;
            }
            if (q.includes("printer") || q.includes("network")) {
                if (service.id === "printer-network-setup") return service;
            }
            if (q.includes("remote")) {
                if (service.id === "remote-technical-assistance") return service;
            }
            if (q.includes("appointment") || q.includes("follow")) {
                if (service.id === "appointment-follow-up") return service;
            }
        }
        return null;
    }

    // ---------- Responses ----------
    function buildResponse(message) {
        const m = normalize(message);

        // Greeting
        if (/^(hi|hello|hey|greetings|good (morning|afternoon|evening))$/.test(m)) {
            return {
                text: "Hello. I'm the WebZoneBW support assistant. I can help with Paid Access Services, pricing, and how to request a quote. What would you like to know?",
                suggestions: ["Paid services", "Pricing", "Request a quote"]
            };
        }

        // Paid services / service catalog
        if (/\b(paid service|paid access|services|what (do you|does webzone) offer|service catalog|it assistance|technical assistance)\b/.test(m)) {
            const svc = matchService(message);
            if (svc) {
                return {
                    text: svc.name + ": " + svc.description + " This is a paid access service. For a quote, visit the Paid Services page or submit a request via the Contact page.",
                    suggestions: ["Pricing", "Request a quote", "View all services"],
                    link: { url: PAID_SERVICE_URL, label: "Paid Services page" }
                };
            }
            const list = SERVICE_CATALOG.map(function (s) { return "• " + s.name + " — " + s.description; }).join("\n");
            return {
                text: "WebZoneBW offers request-based paid access services:\n" + list + "\n\nPricing is quoted per request after you describe what you need. No paid work begins before you approve a quote.",
                suggestions: ["Pricing", "Request a quote", "Contact us"],
                link: { url: PAID_SERVICE_URL, label: "Paid Services page" }
            };
        }

        // Pricing / cost
        if (/\b(price|pricing|cost|how much|fee|charge|quote|estimate)\b/.test(m)) {
            return {
                text: "WebZoneBW paid services are quote-based. Pricing depends on your specific request. After you submit a request through the Contact page, we recommend the right service and provide a quote for your approval before any paid work begins. No fixed prices are published.",
                suggestions: ["Request a quote", "Paid services", "Contact us"],
                link: { url: CONTACT_URL, label: "Contact page" }
            };
        }

        // Subscription / recurring
        if (/\b(subscription|recurring|monthly|annual|membership|renew)\b/.test(m)) {
            return {
                text: "WebZoneBW paid access services are request-based (one-time quotes), not subscriptions. Each service is quoted individually before work begins. For premium software access (ER Studio Premium lifetime license, $5.99 USD one-time via PayPal), see the ER Studio section.",
                suggestions: ["ER Studio Premium", "Paid services", "Request a quote"]
            };
        }

        // Request / contact
        if (/\b(request|contact|quote|how to|order|buy|purchase|get started|start)\b/.test(m)) {
            return {
                text: "To request a paid service, go to the Contact page and submit a request describing what you need. We'll recommend the right service and send a quote for your approval. No paid work begins before you approve the quote.",
                suggestions: ["Paid services", "Pricing", "Contact us"],
                link: { url: CONTACT_URL, label: "Contact page" }
            };
        }

        // ER Studio premium (preserve existing integration)
        if (/\b(er studio|premium|license|5\.99|paypal|lifetime|vr|3d pose)\b/.test(m)) {
            return {
                text: "ER Studio Premium is a lifetime license for $5.99 USD (one-time) via PayPal. It unlocks all VR scenes, 3D body pose tracking, and premium lenses. Payment is verified server-side — premium stays unlocked only after PayPal confirmation.",
                suggestions: ["Paid services", "Request a quote"]
            };
        }

        // Free vs paid distinction
        if (/\b(free|unlock|locked|access|premium access)\b/.test(m)) {
            return {
                text: "WebZoneBW distinguishes free services, paid services and premium access. Paid access services are request-based and quoted before work. ER Studio Premium ($5.99 USD one-time) unlocks premium features. Nothing is shown as unlocked without server-side payment verification.",
                suggestions: ["Paid services", "Pricing", "ER Studio Premium"]
            };
        }

        // Fallback
        return {
            text: "I can help with questions about WebZoneBW Paid Access Services, pricing, and how to request a quote. Ask about a specific service or visit the Paid Services page.",
            suggestions: ["Paid services", "Pricing", "Request a quote"],
            link: { url: PAID_SERVICE_URL, label: "Paid Services page" }
        };
    }

    // ---------- UI ----------
    function createChatbox() {
        if (document.getElementById("webzonebw-chatbox")) return;

        const html =
            '<div id="webzonebw-chatbox" class="webzonebw-chatbox" aria-label="WebZoneBW support chatbox">' +
            '  <div class="webzonebw-chatbox-toggle" id="webzonebw-chatbox-toggle" aria-expanded="false" aria-controls="webzonebw-chatbox-body" aria-label="Open chat">' +
            '    <span class="webzonebw-chatbox-icon">💬</span>' +
            '    <span class="webzonebw-chatbox-label">Support</span>' +
            '    <span class="webzonebw-chatbox-badge" id="webzonebw-chatbox-badge" aria-hidden="true">?</span>' +
            '  </div>' +
            '  <div class="webzonebw-chatbox-body" id="webzonebw-chatbox-body" hidden>' +
            '    <div class="webzonebw-chatbox-header">' +
            '      <button type="button" class="webzonebw-chatbox-close" id="webzonebw-chatbox-close" aria-label="Close chat">✕</button>' +
            '      <h3 class="webzonebw-chatbox-title">WebZoneBW Support</h3>' +
            '    </div>' +
            '    <div class="webzonebw-chatbox-messages" id="webzonebw-chatbox-messages" role="log" aria-live="polite"></div>' +
            '    <div class="webzonebw-chatbox-input-area">' +
            '      <input type="text" id="webzonebw-chatbox-input" placeholder="Ask about paid services..." aria-label="Type your question" autocomplete="off" />' +
            '      <button type="button" id="webzonebw-chatbox-send" aria-label="Send message">➤</button>' +
            '    </div>' +
            '  </div>' +
            '</div>';

        const wrapper = document.createElement("div");
        wrapper.innerHTML = html;
        container = wrapper.firstElementChild;

        const installBtn = document.getElementById("installWebZoneAppBtn");
        const headerUtils = document.querySelector(".header-utilities");
        if (installBtn && installBtn.parentNode) {
            // Top-right corner: place Support right before the Install app button
            container.classList.add("webzonebw-chatbox--inline");
            installBtn.parentNode.insertBefore(container, installBtn);
        } else if (headerUtils) {
            // Fallback: top-right corner of the header utilities bar
            container.classList.add("webzonebw-chatbox--inline");
            headerUtils.appendChild(container);
        } else {
            document.body.appendChild(container);
        }

        bindEvents();
        injectStyles();
    }

    function bindEvents() {
        const toggle = document.getElementById("webzonebw-chatbox-toggle");
        const close = document.getElementById("webzonebw-chatbox-close");
        const input = document.getElementById("webzonebw-chatbox-input");
        const send = document.getElementById("webzonebw-chatbox-send");
        const body = document.getElementById("webzonebw-chatbox-body");

        toggle.addEventListener("click", function () {
            isOpen = !isOpen;
            body.hidden = !isOpen;
            toggle.setAttribute("aria-expanded", String(isOpen));
            // Visual minimized/restored state for the floating toggle
            container.classList.toggle("webzonebw-chatbox--open", isOpen);
            // Swap the toggle icon between open/closed states
            const icon = toggle.querySelector(".webzonebw-chatbox-icon");
            if (icon) icon.textContent = isOpen ? "✕" : "💬";
            if (isOpen) {
                input.focus();
                document.getElementById("webzonebw-chatbox-badge").textContent = "";
                // Bring the panel to the front when opened
                body.style.zIndex = "1160";
                toggle.style.zIndex = "1170";
            } else {
                body.style.zIndex = "";
                toggle.style.zIndex = "";
            }
        });

        close.addEventListener("click", function (e) {
            e.stopPropagation();
            isOpen = false;
            body.hidden = true;
            toggle.setAttribute("aria-expanded", "false");
            container.classList.remove("webzonebw-chatbox--open");
            body.style.zIndex = "";
            toggle.style.zIndex = "";
        });

        function sendMessage() {
            const text = input.value.trim();
            if (!text) return;
            addMessage(text, "user");
            input.value = "";

            setTimeout(function () {
                const response = buildResponse(text);
                addMessage(response.text, "bot", response.suggestions, response.link);
            }, 400);
        }

        send.addEventListener("click", sendMessage);
        input.addEventListener("keydown", function (e) {
            if (e.key === "Enter") {
                e.preventDefault();
                sendMessage();
            }
        });
    }

    function addMessage(text, sender, suggestions, link) {
        const messages = document.getElementById("webzonebw-chatbox-messages");
        const bubble = document.createElement("div");
        bubble.className = "webzonebw-chatbox-bubble webzonebw-chatbox-" + sender;

        let content = escapeHTML(text);

        if (link) {
            content += ' <a href="' + escapeHTML(link.url) + '" class="webzonebw-chatbox-link" target="_blank" rel="noopener noreferrer">→ ' + escapeHTML(link.label) + '</a>';
        }

        bubble.innerHTML = content;
        messages.appendChild(bubble);

        if (suggestions && suggestions.length) {
            const chips = document.createElement("div");
            chips.className = "webzonebw-chatbox-chips";
            suggestions.forEach(function (s) {
                const chip = document.createElement("button");
                chip.type = "button";
                chip.className = "webzonebw-chatbox-chip";
                chip.textContent = s; /* textContent is already safe — no HTML escaping needed */
                chip.addEventListener("click", function () {
                    addMessage(s, "user");
                    setTimeout(function () {
                        const response = buildResponse(s);
                        addMessage(response.text, "bot", response.suggestions, response.link);
                    }, 400);
                });
                chips.appendChild(chip);
            });
            messages.appendChild(chips);
        }

        messages.scrollTop = messages.scrollHeight;
    }

    function injectStyles() {
        if (document.getElementById("webzonebw-chatbox-styles")) return;
        const style = document.createElement("style");
        style.id = "webzonebw-chatbox-styles";
        style.textContent = `
/* WebZoneBW Chatbox — professional, non-blocking support widget.
   Never a page blocker / modal backdrop: it stays as a compact floating
   toggle + panel that never captures the page cursor or covers main content. */
#webzonebw-chatbox {
    position: fixed;
    /* Anchored bottom-left so it never covers the Sound Box player dock,
       cookie banner, or main article content. No backdrop — page behind
       stays fully interactive and the cursor remains functional. */
    bottom: max(104px, calc(env(safe-area-inset-bottom, 0px) + 104px));
    left: max(24px, env(safe-area-inset-left));
    z-index: 1150;
    font-family: inherit;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    pointer-events: auto;
}

#webzonebw-chatbox-toggle {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 10px 14px;
    background: var(--brand-cyan, #38bdf8);
    color: #000;
    border: 1px solid var(--border-color, #2B3032);
    border-radius: var(--radius-full, 999px);
    font-weight: 700;
    font-size: 0.85rem;
    cursor: pointer;
    box-shadow: 0 2px 8px rgba(0,0,0,0.30);
    pointer-events: auto;
}

body.light-mode #webzonebw-chatbox-toggle {
    color: #000;
}

#webzonebw-chatbox-toggle[aria-expanded="true"] {
    background: var(--brand-green, #22c55e);
}

/* Open state — panel is visible; toggle stays beside it without overlapping */
#webzonebw-chatbox.webzonebw-chatbox--open #webzonebw-chatbox-toggle {
    background: var(--brand-green, #22c55e);
    border-color: transparent;
    box-shadow: 0 2px 6px rgba(34, 197, 94, 0.35);
}

#webzonebw-chatbox-body.webzonebw-chatbox-panel-open {
    animation: wbChatboxSlideIn 0.22s ease-out both;
}

@keyframes wbChatboxSlideIn {
    from { opacity: 0; transform: translateY(10px); }
    to   { opacity: 1; transform: translateY(0); }
}

/* Ensure the panel never sits below the toggle on narrow viewports */
@media (max-width: 480px) {
    #webzonebw-chatbox {
        bottom: max(120px, calc(env(safe-area-inset-bottom, 0px) + 120px));
    }
    #webzonebw-chatbox-body {
        bottom: max(186px, calc(env(safe-area-inset-bottom, 0px) + 186px));
    }
}

#webzonebw-chatbox-badge {
    display: none;
    min-width: 20px;
    height: 20px;
    background: var(--brand-red, #ef4444);
    color: #fff;
    border-radius: var(--radius-full, 999px);
    font-size: 0.7rem;
    font-weight: 700;
    line-height: 20px;
    text-align: center;
    padding: 0 6px;
}

#webzonebw-chatbox-body {
    position: fixed;
    bottom: max(170px, calc(env(safe-area-inset-bottom, 0px) + 170px));
    left: max(24px, env(safe-area-inset-left));
    width: 320px;
    max-height: min(460px, calc(100vh - 200px));
    background: var(--bg-body, #050607);
    color: var(--text-main, #F4F5F6);
    border: 1px solid var(--border-color, #2B3032);
    border-radius: var(--radius-lg, 14px);
    box-shadow: 0 6px 24px rgba(0,0,0,0.45);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    pointer-events: auto;
}

body.light-mode #webzonebw-chatbox-body {
    background: #fff;
    color: #111;
    border-color: #e5e7eb;
}

#webzonebw-chatbox-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 12px 16px;
    border-bottom: 1px solid var(--border-color, #2B3032);
    background: var(--bg-dark, #090B0D);
}

body.light-mode #webzonebw-chatbox-header {
    background: #f3f4f6;
    border-bottom-color: #e5e7eb;
    color: #111;
}

#webzonebw-chatbox-close {
    background: transparent;
    border: 1px solid var(--border-color, #2B3032);
    color: inherit;
    font-size: 1.1rem;
    cursor: pointer;
    line-height: 1;
    padding: 4px 8px;
    border-radius: var(--radius-sm, 8px);
    pointer-events: auto;
}

#webzonebw-chatbox-close:hover {
    background: rgba(255,255,255,0.06);
}

body.light-mode #webzonebw-chatbox-close:hover {
    background: #e5e7eb;
}

#webzonebw-chatbox-title {
    margin: 0;
    font-size: 0.95rem;
    font-weight: 700;
    letter-spacing: 0.2px;
}

#webzonebw-chatbox-messages {
    flex: 1;
    overflow-y: auto;
    padding: 14px 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    pointer-events: auto;
}

#webzonebw-chatbox-messages[hidden] { display: none; }

.webzonebw-chatbox-bubble {
    max-width: 88%;
    padding: 10px 14px;
    border-radius: var(--radius-md, 10px);
    font-size: 0.88rem;
    line-height: 1.5;
    white-space: pre-wrap;
    word-wrap: break-word;
    pointer-events: auto;
}

.webzonebw-chatbox-user {
    align-self: flex-end;
    background: var(--brand-cyan, #38bdf8);
    color: #000;
    border-bottom-right-radius: 4px;
}

.webzonebw-chatbox-bot {
    align-self: flex-start;
    background: var(--bg-dark, #090B0D);
    color: var(--text-main, #F4F5F6);
    border: 1px solid var(--border-color, #2B3032);
    border-bottom-left-radius: 4px;
}

body.light-mode .webzonebw-chatbox-bot {
    background: #f9fafb;
    border-color: #e5e7eb;
    color: #111;
}

.webzonebw-chatbox-link {
    color: var(--brand-cyan, #38bdf8);
    text-decoration: underline;
    font-weight: 700;
    pointer-events: auto;
}

.webzonebw-chatbox-chips {
    align-self: flex-start;
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
    margin-top: 4px;
}

.webzonebw-chatbox-chip {
    background: var(--border-color-hover, #3A4042);
    color: var(--text-main, #F4F5F6);
    border: 1px solid var(--border-color, #2B3032);
    border-radius: var(--radius-full, 999px);
    padding: 4px 10px;
    font-size: 0.8rem;
    cursor: pointer;
    pointer-events: auto;
}

body.light-mode .webzonebw-chatbox-chip {
    background: #e5e7eb;
    color: #111;
    border-color: #d1d5db;
}

.webzonebw-chatbox-input-area {
    display: flex;
    gap: 8px;
    padding: 10px 14px;
    border-top: 1px solid var(--border-color, #2B3032);
    background: var(--bg-dark, #090B0D);
    pointer-events: auto;
}

body.light-mode .webzonebw-chatbox-input-area {
    background: #f3f4f6;
    border-top-color: #e5e7eb;
}

#webzonebw-chatbox-input {
    flex: 1;
    padding: 8px 12px;
    border: 1px solid var(--border-color, #2B3032);
    border-radius: var(--radius-full, 999px);
    background: var(--bg-body, #050607);
    color: var(--text-main, #F4F5F6);
    font-size: 0.88rem;
    outline: none;
    pointer-events: auto;
}

body.light-mode #webzonebw-chatbox-input {
    background: #fff;
    border-color: #d1d5db;
    color: #111;
}

#webzonebw-chatbox-send {
    padding: 8px 14px;
    background: var(--brand-cyan, #38bdf8);
    color: #000;
    border: 1px solid var(--border-color, #2B3032);
    border-radius: var(--radius-full, 999px);
    font-weight: 700;
    font-size: 0.85rem;
    cursor: pointer;
    line-height: 1;
    pointer-events: auto;
}

#webzonebw-chatbox-send:hover {
    opacity: 0.9;
}

@media (max-width: 600px) {
    #webzonebw-chatbox-body {
        width: calc(100vw - 32px);
        right: auto;
        left: 16px;
        bottom: max(170px, calc(env(safe-area-inset-bottom, 0px) + 170px));
        max-height: 50vh;
    }

    #webzonebw-chatbox {
        left: 16px;
    }
}

/* Inline minimized format — placed in top-right header utilities,
   before the Install app button or as the last utility item. */
#webzonebw-chatbox.webzonebw-chatbox--inline {
    position: static !important;
    bottom: auto !important;
    left: auto !important;
    flex-direction: row !important;
    align-items: center !important;
    gap: 0 !important;
    width: auto !important;
    height: auto !important;
    margin: 0 !important;
    padding: 0 !important;
}

#webzonebw-chatbox.webzonebw-chatbox--inline .webzonebw-chatbox-toggle {
    width: 40px;
    height: 40px;
    padding: 0;
    gap: 0;
    background: var(--bg-sidebar, #090B0D);
    border: 1px solid var(--border-color, #2B3032);
    border-radius: 10px;
    justify-content: center;
    box-shadow: none;
}

#webzonebw-chatbox.webzonebw-chatbox--inline .webzonebw-chatbox-toggle .webzonebw-chatbox-label,
#webzonebw-chatbox.webzonebw-chatbox--inline .webzonebw-chatbox-toggle .webzonebw-chatbox-badge {
    display: none;
}

#webzonebw-chatbox.webzonebw-chatbox--inline .webzonebw-chatbox-toggle .webzonebw-chatbox-icon {
    font-size: 17px;
}

#webzonebw-chatbox.webzonebw-chatbox--inline .webzonebw-chatbox-body {
    position: fixed !important;
    /* Re-anchor the opened panel bottom-left so it doesn't collide
       with the top-right header button. */
    bottom: max(104px, calc(env(safe-area-inset-bottom, 0px) + 104px)) !important;
    left: max(24px, env(safe-area-inset-left)) !important;
    top: auto !important;
    right: auto !important;
    width: 320px !important;
    max-height: min(460px, calc(100vh - 200px)) !important;
    z-index: 1160 !important;
}

/* Hover state for top-bar inline support button */
#webzonebw-chatbox.webzonebw-chatbox--inline .webzonebw-chatbox-toggle:hover {
    background: var(--surface-card-hover, #161B1F);
    border-color: var(--border-color-hover, #3A4042);
}
`;
        document.head.appendChild(style);
    }

    // ---------- Init ----------
    function init() {
        createChatbox();
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }

    // Expose for external use
    window.WebZoneChatbox = {
        open: function () {
            const body = document.getElementById("webzonebw-chatbox-body");
            const toggle = document.getElementById("webzonebw-chatbox-toggle");
            if (!isOpen && body && toggle) {
                isOpen = true;
                body.hidden = false;
                toggle.setAttribute("aria-expanded", "true");
            }
        }
    };
})();
