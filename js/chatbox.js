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
            id: "router-switch-troubleshooting",
            name: "Router / Switch Troubleshooting",
            description: "Professional network troubleshooting and configuration support for home and business environments. Diagnose router connectivity, switch port issues, IP conflicts, DHCP, DNS, LAN communication, Wi-Fi performance and network interruptions. Includes technical assessment, authorised configuration assistance, connectivity restoration and post-service verification. Service approach: Diagnose → Identify → Resolve → Verify → Report."
        },
        {
            id: "printer-network-setup",
            name: "Printer / Network Setup",
            description: "Printer installation, network sharing, and peripheral setup."
        },
        {
            id: "windows-repair-toolkit",
            name: "Windows & Network Repair Toolkit",
            description: "Windows & Network Repair Toolkit — practical Windows system maintenance and network troubleshooting using built-in diagnostic utilities. Repair areas: Windows Component Repair (DISM), System File Integrity (sfc /scannow), DNS Troubleshooting (ipconfig /flushdns), Network Stack Recovery (netsh winsock reset), Disk File-System Diagnostics (chkdsk C: /scan). Service approach: Diagnose → Repair → Verify → Report."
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

    /* ============================================================
     * CONVERSATIONAL INTELLIGENCE — standard API call
     * Replace CONVERSATIONAL_API_URL with your conversational AI
     * endpoint (e.g. OpenAI, Anthropic, Azure OpenAI, custom LLM).
     * The endpoint should accept { message, history } and return
     * { reply } as JSON.
     * ============================================================ */
    const CONVERSATIONAL_API_URL = "/api/chat"; // set your endpoint here
    const CONVERSATIONAL_API_TIMEOUT = 15000;

    /**
     * Standard conversational AI API call.
     * Sends the user message plus recent history to the endpoint.
     * Returns the assistant reply string, or null on failure.
     */
    async function callConversationalAI(message, history) {
        if (!CONVERSATIONAL_API_URL) return null;
        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), CONVERSATIONAL_API_TIMEOUT);
            const payload = {
                message,
                history: (history || []).slice(-8),
                source: "webzonebw-chatbox"
            };
            const res = await fetch(CONVERSATIONAL_API_URL, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Accept": "application/json"
                },
                body: JSON.stringify(payload),
                signal: controller.signal
            });
            clearTimeout(timeoutId);
            if (!res.ok) return null;
            const data = await res.json();
            return data && typeof data.reply === "string" ? data.reply : null;
        } catch (err) {
            console.warn("[Conversational AI] call failed:", err.message);
            return null;
        }
    }

    /* ============================================================
     * LOOKUP RECOMMENDATIONS
     * In-chat site search: as the user types, recommend matching pages,
     * articles and services. Selecting one navigates directly.
     * ============================================================ */
    const LOOKUP_ENTRIES = [
        { type: "page", title: "Paid Services", keywords: "paid service repair laptop computer windows software wifi router switch router switch troubleshooting dhcp dns ip conflict lan printer network remote assistance appointment windows repair toolkit dism sfc chkdsk winsock flushdns", url: siteUrl("paid-service.html") },
        { type: "page", title: "Windows & Network Repair Toolkit", keywords: "repair toolkit dism sfc flushdns winsock chkdsk disk scan system repair windows repair network troubleshooting commands", url: siteUrl("paid-service.html") },
        { type: "page", title: "Contact / Request a Quote", keywords: "contact request quote email message support inquiry", url: siteUrl("contact.html") },
        { type: "page", title: "Blog — All Articles", keywords: "blog articles guides reading", url: siteUrl("blog.html") },
        { type: "page", title: "ER Studio (Lenses & VR)", keywords: "er studio lens vr camera pose halloween 3d filter", url: siteUrl("er/index.html") },
        { type: "page", title: "Sound Box (Music Player)", keywords: "soundbox music player audio song beatles", url: siteUrl("soundbox.html") },
        { type: "page", title: "Projects", keywords: "projects portfolio work lab", url: siteUrl("projects.html") },
        { type: "page", title: "Resume / CV", keywords: "resume cv experience skills", url: siteUrl("resume.html") },
        { type: "page", title: "About Us", keywords: "about who sameer chouhan team", url: siteUrl("about.html") },
        { type: "page", title: "Home", keywords: "home start landing", url: siteUrl("index.html") },
        { type: "article", title: "Cybersecurity Incident Response", keywords: "security incident ransomware zero trust detection response", url: siteUrl("articles/cybersecurity-incident-response/index.html") },
        { type: "article", title: "Hardware Troubleshooting", keywords: "hardware pc diagnostics ram gpu boot repair", url: siteUrl("articles/hardware-troubleshooting/index.html") },
        { type: "article", title: "Identity and Access Management", keywords: "identity access iam authentication mfa accounts", url: siteUrl("articles/identity-and-access-management/index.html") },
        { type: "article", title: "Modern CSS Layout Techniques", keywords: "css grid flexbox layout container queries responsive", url: siteUrl("articles/modern-css-layout-techniques/index.html") },
        { type: "article", title: "Network Infrastructure Fundamentals", keywords: "network tcp ip dns dhcp routing switching basics", url: siteUrl("articles/network-infrastructure-fundamentals/index.html") },
        { type: "article", title: "Network Monitoring & Observability", keywords: "monitoring observability logs tracing alerts metrics", url: siteUrl("articles/network-monitoring-observability/index.html") },
        { type: "article", title: "PowerShell IT Automation", keywords: "powershell automation scripting windows admin", url: siteUrl("articles/powershell-it-automation/index.html") },
        { type: "article", title: "Router, Gateway & Traffic Management", keywords: "router gateway nat vlan qos traffic", url: siteUrl("articles/router-gateway-traffic-management/index.html") },
        { type: "article", title: "Server Security Hardening", keywords: "server hardening ssh firewall selinux linux kernel", url: siteUrl("articles/server-security-hardening/index.html") },
        { type: "article", title: "Systems Integration Guide", keywords: "integration api message queue etl event driven", url: siteUrl("articles/systems-integration-guide/index.html") },
        { type: "article", title: "Web Performance Optimization", keywords: "performance core web vitals speed lighthouse loading", url: siteUrl("articles/web-performance-optimization/index.html") },
        { type: "article", title: "Windows Network Troubleshooting", keywords: "windows network troubleshoot adapter dns vpn ports", url: siteUrl("articles/windows-network-troubleshooting/index.html") },
        { type: "article", title: "Studio Lenses & Creative Experience", keywords: "studio lenses feature packs creative experience updates", url: siteUrl("articles/webzonebw-studio-lenses-creative-experience/index.html") }
    ];

    function lookupRecommendations(query) {
        const q = normalize(query);
        if (!q || q.length < 2) return [];
        const tokens = q.split(" ").filter(Boolean);
        const scored = [];
        for (const entry of LOOKUP_ENTRIES) {
            const haystack = normalize(entry.title + " " + entry.keywords);
            let score = 0;
            for (const token of tokens) {
                if (haystack.includes(token)) score += 2;
                else if (token.length > 3 && haystack.includes(token.slice(0, 4))) score += 1;
            }
            if (score > 0) scored.push({ entry: entry, score: score });
        }
        scored.sort(function (a, b) { return b.score - a.score; });
        return scored.slice(0, 4).map(function (s) { return s.entry; });
    }

    // State
    let isOpen = false;
    let container = null;
    let badgeEl = null;
    let inputEl = null;
    let idleTimer = null;
    let messageHistory = []; // array of { role: "user"|"bot", text: string }

    // ---------- Live Support Config ----------
    const SUPPORT_API_BASE = "/api/support";
    const VISITOR_ID_KEY = "webzonebw_visitor_id";
    const CONVERSATION_ID_KEY = "webzonebw_conversation_id";
    let visitorId = null;
    let conversationId = null;
    let visitorName = null;
    let visitorEmail = null;
    let sseRes = null;
    let sseConnected = false;
    let aiMode = true; // true = AI responds, false = human admin
    let adminMode = false; // true = admin viewing inbox

    // ---------- Visitor Identity ----------
    function getOrCreateVisitorId() {
        try {
            const existing = sessionStorage.getItem(VISITOR_ID_KEY);
            if (existing) return existing;
            let newId;
            if (typeof crypto !== "undefined" && crypto.randomUUID) {
                newId = "v_" + crypto.randomUUID();
            } else {
                newId = "v_" + Math.random().toString(36).slice(2) + Date.now().toString(36);
            }
            sessionStorage.setItem(VISITOR_ID_KEY, newId);
            return newId;
        } catch (e) {
            return "v_" + Date.now().toString(36);
        }
    }

    function getConversationId() {
        try {
            return sessionStorage.getItem(CONVERSATION_ID_KEY);
        } catch (e) { return null; }
    }

    function setConversationId(id) {
        try { sessionStorage.setItem(CONVERSATION_ID_KEY, id); } catch (e) {}
    }

    async function initVisitor() {
        visitorId = getOrCreateVisitorId();
        conversationId = getConversationId();
        try {
            const res = await fetch(`${SUPPORT_API_BASE}/visitor`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ visitorId, name: visitorName, email: visitorEmail })
            });
            if (res.ok) {
                const data = await res.json();
                if (!conversationId && data.conversation) {
                    conversationId = data.conversation.conversationId;
                    setConversationId(conversationId);
                }
                aiMode = data.conversation ? data.conversation.mode === "ai" : true;
            }
        } catch (e) {
            console.warn("[Support] Visitor init failed:", e.message);
        }
    }

    // ---------- SSE Connection (Real-time) ----------
    function connectSse() {
        if (!visitorId) return;
        if (sseRes) {
            try { sseRes.close(); } catch (e) {}
            sseRes = null;
        }
        const es = new EventSource(`${SUPPORT_API_BASE}/stream?visitorId=${encodeURIComponent(visitorId)}`);
        sseRes = es;
        es.onopen = () => { sseConnected = true; };
        es.onerror = () => {
            sseConnected = false;
            try { es.close(); } catch (e) {}
            setTimeout(connectSse, 5000); // reconnect after 5s
        };
        es.addEventListener("connected", (e) => {
            try { const d = JSON.parse(e.data); sseConnected = true; } catch (err) {}
        });
        es.addEventListener("history", (e) => {
            try {
                const d = JSON.parse(e.data);
                if (d.conversationId) setConversationId(d.conversationId);
                if (d.messages && d.messages.length) renderHistory(d.messages);
                aiMode = d.mode === "ai";
            } catch (err) {}
        });
        es.addEventListener("new_message", (e) => {
            try {
                const d = JSON.parse(e.data);
                if (d.senderType === "visitor" && d.senderId === visitorId) return; // echo
                addIncomingMessage(d.content, "bot", d.timestamp);
                if (d.senderType === "admin") aiMode = false; // human replied
            } catch (err) {}
        });
        es.addEventListener("admin_typing", (e) => {
            try { const d = JSON.parse(e.data); showTypingIndicator(d.isTyping); } catch (err) {}
        });
        es.addEventListener("message_sent", (e) => {
            // delivery confirmation for our own messages
        });
    }

    function closeSse() {
        if (sseRes) { try { sseRes.close(); } catch (e) {} sseRes = null; }
        sseConnected = false;
    }

    // ---------- Message Helpers ----------
    async function sendVisitorMessage(text) {
        if (!conversationId) {
            await initVisitor();
        }
        if (!conversationId) return;
        try {
            const res = await fetch(`${SUPPORT_API_BASE}/messages`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ conversationId, visitorId, content: text, mode: aiMode ? "ai" : "human" })
            });
            if (res.ok) {
                const data = await res.json();
                addOutgoingMessage(text, data.timestamp);
            }
        } catch (e) {
            console.warn("[Support] Send failed:", e.message);
        }
    }

    function addOutgoingMessage(text, timestamp) {
        const messages = document.getElementById("webzonebw-chatbox-messages");
        if (!messages) return;
        const bubble = document.createElement("div");
        bubble.className = "webzonebw-chatbox-bubble webzonebw-chatbox-user";
        bubble.innerHTML = escapeHTML(text) + `<div class="webzonebw-chatbox-meta">${formatTime(timestamp)}</div>`;
        messages.appendChild(bubble);
        messages.scrollTop = messages.scrollHeight;
        addToHistory("user", text);
    }

    function addIncomingMessage(text, sender, timestamp) {
        const messages = document.getElementById("webzonebw-chatbox-messages");
        if (!messages) return;
        const bubble = document.createElement("div");
        bubble.className = `webzonebw-chatbox-bubble webzonebw-chatbox-${sender}`;
        bubble.innerHTML = escapeHTML(text) + `<div class="webzonebw-chatbox-meta">${formatTime(timestamp)}</div>`;
        messages.appendChild(bubble);
        messages.scrollTop = messages.scrollHeight;
        addToHistory(sender === "user" ? "user" : "bot", text);
    }

    function renderHistory(messages) {
        const container = document.getElementById("webzonebw-chatbox-messages");
        if (!container) return;
        container.innerHTML = "";
        for (const m of messages) {
            const bubble = document.createElement("div");
            bubble.className = `webzonebw-chatbox-bubble webzonebw-chatbox-${m.senderType === "visitor" ? "user" : "bot"}`;
            bubble.innerHTML = escapeHTML(m.content) + `<div class="webzonebw-chatbox-meta">${formatTime(m.timestamp)}</div>`;
            container.appendChild(bubble);
        }
        container.scrollTop = container.scrollHeight;
    }

    function formatTime(iso) {
        if (!iso) return "";
        try {
            const d = new Date(iso);
            return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        } catch (e) { return ""; }
    }

    function showTypingIndicator(show) {
        // Visual typing indicator - minimal implementation
        const existing = document.getElementById("webzonebw-typing-indicator");
        if (show && !existing) {
            const el = document.createElement("div");
            el.id = "webzonebw-typing-indicator";
            el.className = "webzonebw-chatbox-bubble webzonebw-chatbox-bot";
            el.innerHTML = `<span>Admin is typing<span class="webzonebw-typing-dots">…</span></span>`;
            const messages = document.getElementById("webzonebw-chatbox-messages");
            if (messages) { messages.appendChild(el); messages.scrollTop = messages.scrollHeight; }
        } else if (!show && existing) {
            existing.remove();
        }
    }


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
            // Repair toolkit first — specific intent overrides generic keywords
            if (q.includes("repair") || q.includes("dism") || q.includes("sfc") || q.includes("winsock") || q.includes("chkdsk") || q.includes("disk scan") || q.includes("toolkit") || q.includes("system file") || q.includes("system repair")) {
                if (service.id === "windows-repair-toolkit") return service;
            }
            if (q.includes("computer") || q.includes("laptop")) {
                if (service.id === "computer-laptop-troubleshooting") return service;
            }
            if (q.includes("window") || q.includes("software")) {
                if (service.id === "windows-software-setup") return service;
            }
            if (q.includes("wifi") || q.includes("wi-fi") || q.includes("router")) {
                if (service.id === "wifi-router-support") return service;
            }
            if (q.includes("switch") || q.includes("switch port") || q.includes("router switch") || q.includes("dhcp") || q.includes("dns") || q.includes("ip conflict") || q.includes("lan")) {
                if (service.id === "router-switch-troubleshooting") return service;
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
    /* ============================================================
       GUIDED TROUBLESHOOTING WIZARD
       Walks users through step-by-step Windows repair and network
       diagnosis before offering paid service escalation.
       ============================================================ */

    var troubleshootingSession = null; // { flow, flowId, stepIndex, answers }

    var TROUBLESHOOTING_FLOWS = {
        "windows-repair": {
            title: "Windows System Repair",
            intro: "I'll walk you through the built-in Windows repair toolkit, step by step. Open Command Prompt as Administrator when I ask.\n\nSay \"cancel\" anytime to stop.",
            steps: [
                {
                    id: "restart",
                    prompt: "Step 1/4 — Have you restarted your PC since the problem started? (yes/no)",
                    next: "sfc"
                },
                {
                    id: "sfc",
                    prompt: "Step 2/4 — Run a system file integrity scan:\n\nCommand: sfc /scannow\n\nRun Command Prompt as Administrator. Let me know when it's done.",
                    next: "dism"
                },
                {
                    id: "dism",
                    prompt: "Step 3/4 — Repair the Windows component store:\n\nCommand: DISM /Online /Cleanup-Image /RestoreHealth\n\nRun Command Prompt as Administrator. Let me know when it's done.",
                    next: "chkdsk"
                },
                {
                    id: "chkdsk",
                    prompt: "Step 4/4 — Scan the drive for file-system errors:\n\nCommand: chkdsk C: /scan\n\n(This may restart your PC to scan the system drive.) Let me know the result.",
                    next: null,
                    terminal: true
                }
            ],
            escalate: {
                text: "That completes the built-in Windows repair steps. If the issue is still not fixed, I can help you request a paid service:",
                services: [
                    { id: "windows-software-setup", name: "Windows/Software Setup", description: "Installation, configuration, and setup of Windows and applications." },
                    { id: "remote-technical-assistance", name: "Remote Technical Assistance", description: "Remote desktop support and guided technical help." }
                ]
            }
        },
        "network-diagnosis": {
            title: "Network & Internet Diagnosis",
            intro: "Let's diagnose your network connection step by step. Say \"cancel\" anytime to stop.",
            steps: [
                {
                    id: "connection-type",
                    prompt: "Step 1/4 — Are you on Wi-Fi or a wired Ethernet connection? (wifi/ethernet)",
                    next: "flushdns"
                },
                {
                    id: "flushdns",
                    prompt: "Step 2/4 — Clear the DNS cache:\n\nCommand: ipconfig /flushdns\n\nRun Command Prompt as Administrator. Let me know when done.",
                    next: "winsock"
                },
                {
                    id: "winsock",
                    prompt: "Step 3/4 — Reset the network stack (Winsock):\n\nCommand: netsh winsock reset\n\nThen restart your computer. Let me know once you've restarted.",
                    next: "ipconfig"
                },
                {
                    id: "ipconfig",
                    prompt: "Step 4/4 — Release and renew your IP address:\n\nCommands:\nipconfig /release\nipconfig /renew\n\nRun Command Prompt as Administrator. Did your connection return?",
                    next: null,
                    terminal: true
                }
            ],
            escalate: {
                text: "That completes the network diagnosis steps. If you still can't connect, I can recommend a paid service:",
                services: [
                    { id: "wifi-router-support", name: "Wi-Fi / Router Support", description: "Network connectivity, router configuration, and wireless signal issues." },
                    { id: "router-switch-troubleshooting", name: "Router / Switch Troubleshooting", description: "Professional network troubleshooting for home and business environments." }
                ]
            }
        }
    };

    function cmdReferenceText() {
        return "CMD Commands — Windows Repair & Network (run Command Prompt as Administrator):\n\n" +
            "• sfc /scannow — System file integrity scan\n" +
            "• DISM /Online /Cleanup-Image /RestoreHealth — Component store repair\n" +
            "• ipconfig /flushdns — Clear DNS cache\n" +
            "• netsh winsock reset — Network stack reset\n" +
            "• ipconfig /release — Release current IP address\n" +
            "• ipconfig /renew — Obtain a new IP address\n" +
            "• chkdsk C: /scan — Disk file-system error scan\n\n" +
            "Want me to walk you through Windows repair or network diagnosis step by step?";
    }

    function detectTroubleshootingStart(q) {
        if (/\b(fix my pc|fix windows|repair windows|windows won.t|won.t start|blue screen|system corrupt|sfc|scannow|dism|chkdsk|system file repair|pc not booting)\b/i.test(q)) {
            return "windows-repair";
        }
        if (/\b(internet not working|wifi not connecting|wi-fi not connecting|cannot connect|no internet|network not working|fix my internet|connection problem|cannot connect to internet)\b/i.test(q)) {
            return "network-diagnosis";
        }
        if (/\b(list of commands|all cmd commands|command list|cmd commands list|cmd reference)\b/i.test(q)) {
            return "cmd-reference";
        }
        return null;
    }

    function startTroubleshooting(flowId) {
        var flow = TROUBLESHOOTING_FLOWS[flowId];
        if (!flow) return null;
        troubleshootingSession = {
            flow: flow,
            flowId: flowId,
            stepIndex: 0,
            answers: []
        };
        return flow.intro + "\n\n" + flow.steps[0].prompt;
    }

    function continueTroubleshooting(userInput) {
        if (!troubleshootingSession) return null;
        var session = troubleshootingSession;
        var flow = session.flow;
        var step = flow.steps[session.stepIndex];

        if (/^(cancel|stop|quit|exit)$/i.test(userInput.trim())) {
            troubleshootingSession = null;
            return "Troubleshooting cancelled. You can ask about paid services or start a new diagnosis anytime.";
        }

        session.answers.push({ step: step.id, answer: userInput });

        var nextId = step.next;
        if (!nextId || step.terminal) {
            var svcList = flow.escalate.services.map(function (s) {
                return "• " + s.name + " — " + s.description;
            }).join("\n");
            troubleshootingSession = null;
            return flow.escalate.text + "\n\n" + svcList + "\n\nAsk me about any of these services or request a quote on the Contact page.";
        }

        var nextIndex = null;
        for (var i = 0; i < flow.steps.length; i++) {
            if (flow.steps[i].id === nextId) { nextIndex = i; break; }
        }
        if (nextIndex === null) {
            troubleshootingSession = null;
            return "That completes the troubleshooting steps. Would you like to explore paid services?";
        }
        session.stepIndex = nextIndex;
        return flow.steps[nextIndex].prompt;
    }

    async function buildResponse(message, history) {
        const m = normalize(message);

        // Guided troubleshooting wizard (in-progress)
        if (troubleshootingSession) {
            return { text: continueTroubleshooting(message), suggestions: ["Cancel troubleshooting", "Paid services", "Contact us"] };
        }

        // Start a guided troubleshooting flow
        var flowStart = detectTroubleshootingStart(m);
        if (flowStart === "cmd-reference") {
            return { text: cmdReferenceText(), suggestions: ["Windows repair", "Network diagnosis", "Paid services", "Contact us"] };
        }
        if (flowStart) {
            var intro = startTroubleshooting(flowStart);
            return { text: intro, suggestions: ["Cancel troubleshooting"] };
        }

        // Service-specific queries: keep catalog-based answers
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

        // Repair Toolkit — standard Windows repair commands with usage guidance
        if (/\b(repair|dism|sfc|flushdns|winsock|chkdsk|disk scan|toolkit|system file|system repair)\b/.test(m)) {
            return {
                text: "Windows & Network Repair Toolkit — run Command Prompt as Administrator\n\nPractical Windows system maintenance and network troubleshooting using built-in diagnostic utilities.\n\n--- Repair Areas ---\n• Windows Component Repair — DISM /Online /Cleanup-Image /RestoreHealth (repairs Windows component-store corruption)\n• System File Integrity — sfc /scannow (scans and repairs protected Windows system files)\n• DNS Troubleshooting — ipconfig /flushdns (clears outdated DNS cache for domain-resolution problems)\n• Network Stack Recovery — netsh winsock reset (resets Winsock config when application-level connectivity is affected)\n• Disk File-System Diagnostics — chkdsk C: /scan (scans Windows drives for logical file-system errors)\n\n--- Service Process ---\n1. Assess the reported problem\n2. Run relevant diagnostic commands\n3. Review results and identify likely cause\n4. Obtain approval before applying repairs\n5. Execute the appropriate repair procedure\n6. Verify system or network functionality\n7. Provide summary of findings and actions\n\nImportant: Repair outcomes depend on the underlying cause and hardware condition. Physical hardware failures, severe storage damage, and unsupported configurations may require additional intervention.\n\nWebZoneBW Service Approach: Diagnose → Repair → Verify → Report.",
                suggestions: ["Windows system repair", "System file repair", "DNS repair", "Network stack reset", "Disk scan"],
                link: { url: PAID_SERVICE_URL, label: "Paid Services page" }
            };
        }

        // Individual repair commands (suggestion chip targets)
        if (/windows system repair/.test(m)) {
            return {
                text: "Windows Component Repair — where to use: Windows component-store corruption, update failures, missing/corrupt system components.\n\nCommand:\nDISM /Online /Cleanup-Image /RestoreHealth\n\nRun Command Prompt as Administrator.\n\nWebZoneBW Service Approach: Diagnose → Repair → Verify → Report.",
                suggestions: ["Windows Repair Toolkit", "Paid services", "Request a quote"]
            };
        }
        if (/system file repair/.test(m)) {
            return {
                text: "System File Integrity — where to use: corrupt or missing protected Windows system files, blue screens, app crashes.\n\nCommand:\nsfc /scannow\n\nRun Command Prompt as Administrator.\n\nWebZoneBW Service Approach: Diagnose → Repair → Verify → Report.",
                suggestions: ["Windows Repair Toolkit", "Paid services", "Request a quote"]
            };
        }
        if (/dns repair/.test(m)) {
            return {
                text: "DNS Troubleshooting — where to use: websites not loading, domain-resolution failures, outdated DNS cache.\n\nCommand:\nipconfig /flushdns\n\nRun Command Prompt as Administrator.\n\nWebZoneBW Service Approach: Diagnose → Repair → Verify → Report.",
                suggestions: ["Windows Repair Toolkit", "Paid services", "Request a quote"]
            };
        }
        if (/network stack reset/.test(m)) {
            return {
                text: "Network Stack Recovery — where to use: application-level connectivity problems, Winsock corruption, limited or no network access.\n\nCommand:\nnetsh winsock reset\n\nRun Command Prompt as Administrator. Restart your computer after running this command.\n\nWebZoneBW Service Approach: Diagnose → Repair → Verify → Report.",
                suggestions: ["Windows Repair Toolkit", "Paid services", "Request a quote"]
            };
        }
        if (/disk scan/.test(m)) {
            return {
                text: "Disk File-System Diagnostics — where to use: logical file-system errors, bad sectors, drive corruption, slow disk performance.\n\nCommand:\nchkdsk C: /scan\n\nRun Command Prompt as Administrator. May require a restart to scan the system drive.\n\nWebZoneBW Service Approach: Diagnose → Repair → Verify → Report.",
                suggestions: ["Windows Repair Toolkit", "Paid services", "Request a quote"]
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

        // Greeting
        if (/^(hi|hello|hey|greetings|good (morning|afternoon|evening))$/.test(m)) {
            return {
                text: "Hi there! Thanks for reaching out to WebZoneBW support. I can help you with our paid tech services, pricing, or how to request a quote. What would you like to know?",
                suggestions: ["Paid services", "Pricing", "Request a quote"]
            };
        }

        // Everything else: use Conversational Intelligence API (standard call)
        const aiReply = await callConversationalAI(message, history);
        if (aiReply) {
            return {
                text: aiReply,
                suggestions: ["Paid services", "Pricing", "Request a quote", "Contact us"]
            };
        }

        // Fallback if AI unavailable — stays alive 24x7 with helpful offline responses
        return {
            text: "I'm still here for you 24/7! While my smart responses are temporarily unavailable, I can still help you with:\n\n• Paid services — request-based technical assistance\n• Pricing — a quote before any paid work\n• Contact — submit a service request\n• ER Studio Premium — $5.99 one-time via PayPal\n\nAsk about a specific service or visit the Paid Services page. How can I help?",
            suggestions: ["Paid services", "Pricing", "Request a quote", "Contact us"],
            link: { url: PAID_SERVICE_URL, label: "Paid Services page" }
        };
    }

    // ---------- UI ----------
    function setOpen(next, options = {}) {
        isOpen = next;
        const toggle = document.getElementById("webzonebw-chatbox-toggle");
        const body = document.getElementById("webzonebw-chatbox-body");
        const icon = toggle ? toggle.querySelector(".webzonebw-chatbox-icon") : null;

        if (body) body.hidden = !isOpen;
        if (toggle) {
            toggle.setAttribute("aria-expanded", String(isOpen));
            toggle.setAttribute("aria-label", isOpen ? "Close WebZoneBW Support chat" : "Open WebZoneBW Support chat");
            toggle.title = isOpen ? "Close support chat" : "Open support chat";
        }
        if (container) container.classList.toggle("webzonebw-chatbox--open", isOpen);
        if (body) body.classList.toggle("is-open", isOpen);
        if (icon) icon.textContent = isOpen ? "✕" : "💬";

        // Panel elevation only while open; cleared on close so nothing lingers
        if (body) body.style.zIndex = isOpen ? "1160" : "";
        if (toggle) toggle.style.zIndex = isOpen ? "1170" : "";

        if (isOpen) {
            if (badgeEl) badgeEl.textContent = "";
            // Start inactivity timer: auto-close after IDLE_MS (999s)
            startIdleTimer();
            // Initialize visitor identity and real-time connection
            if (!visitorId) {
                initVisitor().then(() => {
                    if (isOpen) connectSse();
                });
            } else if (!sseConnected) {
                connectSse();
            }
            // Welcome message with recommendations on first open
            const messages = document.getElementById("webzonebw-chatbox-messages");
            if (messages && !messages.querySelector(".webzonebw-chatbox-bubble")) {
                const welcome = "Hi there! Thanks for opening WebZoneBW support.\n\nQuick help:\n• Paid services — request-based technical assistance\n• Pricing — a quote before any paid work\n• Contact — submit a service request\n• ER Studio Premium — $5.99 one-time via PayPal\n\nType a topic or pick a suggestion below. How can I help you?";
                addIncomingMessage(welcome, "bot", new Date().toISOString());
            }
            // Don't auto-focus on mobile — popping the keyboard over a
            // full-screen chat before the user taps is jarring. Desktop
            // keeps the convenient auto-focus.
            if (inputEl && !isMobileViewport()) inputEl.focus({ preventScroll: true });
        } else {
            // Restore focus when the close action originated in the panel.
            stopIdleTimer();
            const focusWasInsidePanel = body && body.contains(document.activeElement);
            if (toggle && (options.restoreFocus || isMobileViewport() || focusWasInsidePanel)) {
                toggle.focus({ preventScroll: true });
            }
        }
    }

    function startIdleTimer() {
        stopIdleTimer();
        idleTimer = setTimeout(function () {
            setOpen(false);
        }, IDLE_MS);
    }

    function stopIdleTimer() {
        if (idleTimer) {
            clearTimeout(idleTimer);
            idleTimer = null;
        }
    }

    function createChatbox() {
        if (document.getElementById("webzonebw-chatbox")) return;

        const html =
            '<div id="webzonebw-chatbox" class="webzonebw-chatbox" aria-label="WebZoneBW support chatbox">' +
            '  <button type="button" class="webzonebw-chatbox-toggle" id="webzonebw-chatbox-toggle" aria-expanded="false" aria-controls="webzonebw-chatbox-body" aria-label="Open WebZoneBW Support chat" title="Open support chat">' +
            '    <span class="webzonebw-chatbox-icon" aria-hidden="true">💬</span>' +
            '  </button>' +
            '  <div class="webzonebw-chatbox-body webzonebw-support-panel" id="webzonebw-chatbox-body" role="region" aria-labelledby="webzonebw-chatbox-title" hidden>' +
            '    <div class="webzonebw-chatbox-header">' +
            '      <button type="button" class="webzonebw-chatbox-close" id="webzonebw-chatbox-close" aria-label="Close chat">✕</button>' +
            '      <h3 class="webzonebw-chatbox-title" id="webzonebw-chatbox-title">WebZoneBW Support</h3>' +
            '    </div>' +
            '    <div class="webzonebw-chatbox-messages" id="webzonebw-chatbox-messages" role="log" aria-live="polite"></div>' +
            '    <div class="webzonebw-chatbox-input-area">' +
            '      <input type="text" id="webzonebw-chatbox-input" placeholder="Search topics or ask about services..." aria-label="Search topics or type your question" autocomplete="off" />' +
            '      <button type="button" id="webzonebw-chatbox-send" aria-label="Send message">➤</button>' +
            '    </div>' +
            '  </div>' +
            '</div>';

        const wrapper = document.createElement("div");
        wrapper.innerHTML = html;
        container = wrapper.firstElementChild;

        const installBtn = document.getElementById("installWebZoneAppBtn");
        const headerUtils = document.querySelector(".header-utilities") || document.querySelector(".er-header-utilities");
        if (installBtn && installBtn.parentNode) {
            // Top-right corner: place Support right before the Install app button
            container.classList.add("webzonebw-chatbox--inline");
            installBtn.parentNode.insertBefore(container, installBtn);
        } else if (headerUtils) {
            // Fallback: last item of the header utilities bar (inline with icons)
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
        badgeEl = document.getElementById("webzonebw-chatbox-badge");
        inputEl = input;

        // Toggle opens AND closes — single source of truth via setOpen()
        toggle.addEventListener("click", function (e) {
            e.stopPropagation();
            setOpen(!isOpen);
        });

        // Header ✕ closes and fully restores the toggle state
        close.addEventListener("click", function (e) {
            e.stopPropagation();
            setOpen(false, { restoreFocus: true });
        });

        // Escape key closes while the panel is open
        document.addEventListener("keydown", function (e) {
            if (e.key === "Escape" && isOpen) setOpen(false, { restoreFocus: true });
        });

        // Clicking / tapping outside the widget closes it — desktop only.
        // On mobile the open chat is full-screen, so a stray tap would
        // instantly minimize it; there dismissal is ✕ / Escape / toggle.
        document.addEventListener("click", function (e) {
            if (isOpen && !isMobileViewport() && container && !container.contains(e.target)) setOpen(false);
        });

        function sendMessage() {
            const text = input.value.trim();
            if (!text) return;
            addOutgoingMessage(text, new Date().toISOString());
            input.value = "";
            clearSuggestions();
            stopIdleTimer(); // user activity resets inactivity timer
            sendVisitorMessage(text);
            startIdleTimer(); // restart timer after sending
        }

        /* Live lookup recommendations while typing */
        var suggestTimer = 0;
        input.addEventListener("input", function () {
            stopIdleTimer(); // user activity resets inactivity timer
            startIdleTimer();
            clearTimeout(suggestTimer);
            suggestTimer = setTimeout(function () {
                renderLookupSuggestions(lookupRecommendations(input.value));
            }, 150);
        });

        function clearSuggestions() {
            renderLookupSuggestions([]);
        }

        send.addEventListener("click", sendMessage);
        input.addEventListener("keydown", function (e) {
            if (e.key === "Enter") {
                e.preventDefault();
                sendMessage();
            }
        });
    }

    function addMessage(text, sender, suggestions, link, recommendations) {
        const messages = document.getElementById("webzonebw-chatbox-messages");
        const bubble = document.createElement("div");
        bubble.className = "webzonebw-chatbox-bubble webzonebw-chatbox-" + sender;

        // Track conversation history for Conversational Intelligence
        addToHistory(sender === "user" ? "user" : "bot", text);

        let content = escapeHTML(text);

        if (link) {
            content += ' <a href="' + escapeHTML(link.url) + '" class="webzonebw-chatbox-link" target="_blank" rel="noopener noreferrer">→ ' + escapeHTML(link.label) + '</a>';
        }

        bubble.innerHTML = content;
        messages.appendChild(bubble);

        if (recommendations && recommendations.length) {
            messages.appendChild(buildLookupBlock(recommendations));
        }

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
                    setTimeout(async function () {
                        const response = await buildResponse(s, getHistory());
                        addMessage(response.text, "bot", response.suggestions, response.link);
                    }, 400);
                });
                chips.appendChild(chip);
            });
            messages.appendChild(chips);
        }

        messages.scrollTop = messages.scrollHeight;
    }

    /* ---------- Lookup recommendation UI ---------- */
    function buildLookupBlock(entries) {
        const block = document.createElement("div");
        block.className = "webzonebw-chatbox-lookup";
        const heading = document.createElement("div");
        heading.className = "webzonebw-chatbox-lookup-title";
        heading.textContent = "Recommended for you";
        block.appendChild(heading);
        entries.forEach(function (entry) {
            const item = document.createElement("a");
            item.className = "webzonebw-chatbox-lookup-item";
            item.href = entry.url;
            const tag = document.createElement("span");
            tag.className = "webzonebw-chatbox-lookup-tag";
            tag.textContent = entry.type === "article" ? "Article" : "Page";
            const label = document.createElement("span");
            label.textContent = entry.title;
            item.appendChild(tag);
            item.appendChild(label);
            block.appendChild(item);
        });
        return block;
    }

    /* Live suggestion strip rendered between the messages log and the input */
    var lookupStrip = null;
    function renderLookupSuggestions(entries) {
        const messages = document.getElementById("webzonebw-chatbox-messages");
        const inputArea = document.getElementById("webzonebw-chatbox-input-area");
        if (!messages || !inputArea) return;
        if (lookupStrip) { lookupStrip.remove(); lookupStrip = null; }
        if (!entries || !entries.length) return;
        lookupStrip = buildLookupBlock(entries);
        inputArea.parentNode.insertBefore(lookupStrip, inputArea);
    }

    /* ============================================================
     * MOBILE PWA FULL-SCREEN MODE
     * On phones/tablets (<= 768px) the open chat covers the screen
     * (with safe-area padding) and is dismissed with the header ✕.
     * ============================================================ */
    var isMobileViewport = function () { return window.matchMedia("(max-width: 768px)").matches; };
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
    /* Anchored bottom-right so it never sits behind the left sidebar dock,
       covers Sound Box player dock, cookie banner, or main article content.
       No backdrop — page behind stays fully interactive. */
    bottom: max(104px, calc(env(safe-area-inset-bottom, 0px) + 104px));
    right: max(24px, env(safe-area-inset-right));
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
    font-family: inherit;
    gap: 8px;
    padding: 10px 14px;
    background: var(--brand-cyan, #38bdf8);
    color: #000;
    border: 1px solid var(--border-color, #2B3032);
    border-radius: var(--radius-full, 999px);
    appearance: none;
    -webkit-appearance: none;
    font-weight: 700;
    font-size: 0.85rem;
    cursor: pointer;
    box-shadow: 0 2px 8px rgba(0,0,0,0.30);
    pointer-events: auto;
}

#webzonebw-chatbox-toggle:focus-visible,
#webzonebw-chatbox-close:focus-visible,
#webzonebw-chatbox-send:focus-visible,
#webzonebw-chatbox-input:focus-visible {
    outline: 3px solid var(--brand-cyan, #38bdf8);
    outline-offset: 3px;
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
    /* Inline header widget on small screens: panel drops from under the
       header and spans most of the viewport width for easy access. */
    #webzonebw-chatbox.webzonebw-chatbox--inline .webzonebw-chatbox-body {
        top: 70px !important;
        right: 12px !important;
        width: calc(100vw - 24px) !important;
        max-height: calc(100vh - 100px) !important;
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
    right: max(24px, env(safe-area-inset-right));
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

/* Lookup recommendation blocks (in-message and live strip) */
.webzonebw-chatbox-lookup {
    align-self: stretch;
    background: var(--surface-badge, #10151A);
    border: 1px solid var(--border-color-light, #24292C);
    border-radius: var(--radius-md, 10px);
    padding: 8px 10px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin: 2px 0;
}

.webzonebw-chatbox-lookup-title {
    font-size: 0.68rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--text-muted, #8A9195);
    margin-bottom: 2px;
}

.webzonebw-chatbox-lookup-item {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 6px 10px;
    border-radius: var(--radius-full, 999px);
    background: var(--surface-card-hover, #161B1F);
    border: 1px solid var(--border-color, #2B3032);
    color: var(--text-main, #F4F5F6);
    font-size: 0.82rem;
    font-weight: 600;
    text-decoration: none;
    cursor: pointer;
    transition: all 0.15s ease;
}

.webzonebw-chatbox-lookup-item:hover,
.webzonebw-chatbox-lookup-item:focus-visible {
    border-color: var(--brand-cyan, #38bdf8);
    color: var(--brand-cyan, #38bdf8);
    transform: translateY(-1px);
}

.webzonebw-chatbox-lookup-tag {
    font-size: 0.62rem;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--brand-cyan, #38bdf8);
    background: rgba(56, 189, 248, 0.12);
    border-radius: 999px;
    padding: 2px 8px;
    flex-shrink: 0;
}

body.light-mode .webzonebw-chatbox-lookup {
    background: #f9fafb;
    border-color: #e5e7eb;
}

body.light-mode .webzonebw-chatbox-lookup-item {
    background: #fff;
    border-color: #d1d5db;
    color: #111;
}

body.light-mode .webzonebw-chatbox-lookup-item:hover {
    border-color: #0284c7;
    color: #0284c7;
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

/* WebZoneBW Support panel (webzonebw-support-panel): hidden unless is-open is toggled */
.webzonebw-support-panel {
    visibility: hidden;
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.22s ease, visibility 0.22s ease;
}
.webzonebw-support-panel.is-open {
    visibility: visible;
    opacity: 1;
    pointer-events: auto;
}
/* Explicit viewport clearance — anchored bottom-right so it never reaches the
   hero CTA buttons up top, with safe-area padding from viewport edges. */
.webzonebw-support-panel {
    bottom: max(170px, calc(env(safe-area-inset-bottom, 0px) + 170px)) !important;
    right: max(24px, env(safe-area-inset-right)) !important;
    top: auto !important;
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
    bottom: auto !important;
    left: auto !important;
    flex-direction: row !important;
    align-items: center !important;
    gap: 0 !important;
    width: auto !important;
    height: auto !important;
    margin: 0 !important;
    padding: 0 !important;
    /* Relative stacking context so the opened panel can layer above
       header content without fighting page-level z-indexes. */
    position: relative !important;
    z-index: 15;
}

#webzonebw-chatbox.webzonebw-chatbox--inline .webzonebw-chatbox-toggle {
    width: 44px;
    height: 44px;
    min-width: 44px;
    min-height: 44px;
    padding: 0;
    gap: 0;
    background: var(--bg-sidebar);
    border: 1px solid var(--border-color);
    border-radius: 10px;
    justify-content: center;
    align-items: center;
    box-shadow: none;
    flex-shrink: 0;
    transition: all 0.2s ease;
}

body.light-mode #webzonebw-chatbox.webzonebw-chatbox--inline .webzonebw-chatbox-toggle {
    background: var(--surface-card);
    border-color: var(--border-color-light);
    color: var(--text-main);
}

#webzonebw-chatbox.webzonebw-chatbox--inline .webzonebw-chatbox-toggle:hover {
    background: var(--surface-card-hover);
    border-color: var(--border-color-hover);
    transform: translateY(-2px);
}

#webzonebw-chatbox.webzonebw-chatbox--inline .webzonebw-chatbox-toggle[aria-expanded="true"] {
    background: var(--brand-green);
    border-color: var(--brand-green);
    color: #000;
    transform: translateY(-2px);
}

#webzonebw-chatbox.webzonebw-chatbox--inline .webzonebw-chatbox-toggle .webzonebw-chatbox-icon {
    font-size: 17px;
    line-height: 1;
}





/* Panel positioned bottom-right when open so it never collides with
   the header toggle. Stays over page body, not over header itself. */
#webzonebw-chatbox.webzonebw-chatbox--inline .webzonebw-chatbox-body {
    position: fixed !important;
    bottom: max(104px, calc(env(safe-area-inset-bottom, 0px) + 104px)) !important;
    right: max(24px, env(safe-area-inset-right)) !important;
    top: auto !important;
    left: auto !important;
    width: 320px !important;
    max-height: min(460px, calc(100vh - 200px)) !important;
    z-index: 1160 !important;
}

/* Hover state for top-bar inline support button */
#webzonebw-chatbox.webzonebw-chatbox--inline .webzonebw-chatbox-toggle:hover {
    background: var(--surface-card-hover, #161B1F);
    border-color: var(--border-color-hover, #3A4042);
}

/* ============================================================
   MOBILE PWA FULL-SCREEN CHAT (<= 768px)
   Open = covers the viewport (safe-area aware); ✕ minimizes back
   to the compact toggle. Toggle itself stays in the header.
   ============================================================ */
@media (max-width: 768px) {
    #webzonebw-chatbox.webzonebw-chatbox--inline .webzonebw-chatbox-body:not([hidden]) {
        position: fixed !important;
        top: 0 !important;
        left: 0 !important;
        right: 0 !important;
        bottom: 0 !important;
        width: 100vw !important;
        max-width: 100vw !important;
        max-height: 100vh !important;
        height: 100vh !important;
        height: 100dvh !important; /* correct viewport height with mobile browser chrome */
        border-radius: 0 !important;
        border: none !important;
        z-index: 3000 !important; /* above header, nav, article bar — true screen cover */
        padding-top: env(safe-area-inset-top, 0px);
        padding-bottom: env(safe-area-inset-bottom, 0px);
        padding-left: env(safe-area-inset-left, 0px);
        padding-right: env(safe-area-inset-right, 0px);
    }

    /* Header inside full-screen: bigger touch targets */
    #webzonebw-chatbox.webzonebw-chatbox--inline .webzonebw-chatbox-header {
        padding: max(12px, env(safe-area-inset-top, 12px)) 16px 12px;
    }

    #webzonebw-chatbox.webzonebw-chatbox--inline .webzonebw-chatbox-close {
        min-width: 44px;
        min-height: 44px;
        font-size: 1.25rem;
        padding: 6px 12px;
    }

    /* Comfortable message area + keyboard-safe input */
    #webzonebw-chatbox.webzonebw-chatbox--inline .webzonebw-chatbox-messages {
        padding: 16px;
        font-size: 0.95rem;
    }

    #webzonebw-chatbox.webzonebw-chatbox--inline .webzonebw-chatbox-input-area {
        padding: 12px 16px calc(12px + env(safe-area-inset-bottom, 0px));
    }

    #webzonebw-chatbox.webzonebw-chatbox--inline #webzonebw-chatbox-input {
        font-size: 16px; /* prevents iOS Safari zoom-on-focus */
        min-height: 44px;
    }

    #webzonebw-chatbox.webzonebw-chatbox--inline #webzonebw-chatbox-send {
        min-width: 44px;
        min-height: 44px;
    }

    /* Lookup recommendation chips: bigger, tappable */
    #webzonebw-chatbox .webzonebw-chatbox-lookup-item {
        padding: 10px 14px;
        font-size: 0.88rem;
    }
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
        open: function () { setOpen(true); },
        close: function () { setOpen(false); }
    };
})();
