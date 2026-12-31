/* ============================================================
   WEBZONEBW PC CLEANER WORKSPACE — CLIENT ROUTER
   Dedicated module: /pc-cleaner/js/pc-cleaner-router.js
   Isolated routing state — does not touch portfolio routing.
   ============================================================ */

"use strict";

const PCW_BASE = "/pc-cleaner";
const PCW_PAGES = ["dashboard", "platform-center", "system-overview", "storage-analyzer", "temporary-files", "browser-cleanup", "scan-system", "cleanup", "duplicates", "startup-apps", "large-files", "downloads-cleaner", "deep-clean", "registry-fixer", "history", "settings"];

const pcwRouter = {
    current: "dashboard",
    root: null,        // #pcwContent
    navItems: null,    // .pcw-nav-item list
    titleEl: null,     // #pcwPageTitle
    subtitleEl: null,  // #pcwPageSubtitle
    sidebar: null,     // #pcwSidebar
    toggleBtn: null,   // mobile hamburger
    backdrop: null,    // #pcwBackdrop
    onPageChange: null, // callback(pageName)
    initialized: false,
};

// Resolve the requested page from pathname or hash.
// Supports clean URLs (/pc-cleaner/dashboard) and hash URLs (/pc-cleaner/#/dashboard).
pcwRouter.resolveRoute = function () {
    let route = null;

    // 1. Hash takes precedence: /pc-cleaner/#/scan-system
    const hash = window.location.hash;
    if (hash) {
        const clean = hash.replace(/^#\/?/, "").split("/")[0].split("?")[0];
        if (PCW_PAGES.includes(clean)) return clean;
    }

    // 2. Pathname: /pc-cleaner/dashboard or /pc-cleaner/dashboard.html
    const path = window.location.pathname;
    const rel = path.replace(/^\/pc-cleaner\/?/, "").replace(/\.html$/, "").split("/")[0];
    if (rel && PCW_PAGES.includes(rel)) return rel;

    return "dashboard";
};

pcwRouter.init = function (opts = {}) {
    if (this.initialized) return;
    this.initialized = true;

    this.root = document.getElementById("pcwContent");
    this.titleEl = document.getElementById("pcwPageTitle");
    this.subtitleEl = document.getElementById("pcwPageSubtitle");
    this.sidebar = document.getElementById("pcwSidebar");
    this.toggleBtn = document.getElementById("pcwHamburger");
    this.backdrop = document.getElementById("pcwBackdrop");

    this.navItems = document.querySelectorAll(".pcw-nav-item");

    // Wire nav clicks
    this.navItems.forEach((item) => {
        item.addEventListener("click", (e) => {
            e.preventDefault();
            const page = item.getAttribute("data-page");
            if (page) this.go(page);
            // Close mobile sidebar after selection
            this.closeSidebar();
        });
    });

    // Home button: exit workspace -> portfolio
    const homeBtn = document.getElementById("pcwHomeBtn");
    if (homeBtn) {
        homeBtn.addEventListener("click", (e) => {
            // Let the link navigation happen naturally to /index.html
            // Restores portfolio sidebar & interface.
            return true;
        });
    }

    // Mobile toggle & close
    if (this.toggleBtn && this.sidebar && this.backdrop) {
        this.toggleBtn.addEventListener("click", (e) => {
            e.preventDefault(); e.stopPropagation();
            this.toggleSidebar();
        });
        this.backdrop.addEventListener("click", () => this.closeSidebar());
    }
    const closeBtn = document.getElementById("pcwSidebarClose");
    if (closeBtn) {
        closeBtn.addEventListener("click", (e) => {
            e.preventDefault();
            this.closeSidebar(true);
        });
    }
    const mobileDevicesBtn = document.getElementById("pcwMobileDevicesBtn");
    if (mobileDevicesBtn) {
        mobileDevicesBtn.addEventListener("click", (e) => {
            e.preventDefault();
            this.go("platform-center");
            this.closeSidebar();
        });
    }
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && this.sidebar && this.sidebar.classList.contains("pcw-open")) {
            this.closeSidebar(true);
        }
    });
    window.addEventListener("resize", () => {
        if (window.innerWidth > 768 && this.sidebar && this.sidebar.classList.contains("pcw-open")) {
            this.closeSidebar();
        }
    });

    // Handle hash changes + initial load
    window.addEventListener("hashchange", () => this.handleRoute());
    this.go(this.resolveRoute(), { silent: true });
};

pcwRouter.handleRoute = function () {
    const page = this.resolveRoute();
    this.closeSidebar();
    const hasRenderedContent = this.root && this.root.children.length > 0;
    if (page === this.current && hasRenderedContent) return;
    this.go(page, { silent: true });
};

pcwRouter.go = function (page, opts = {}) {
    if (!PCW_PAGES.includes(page)) page = "dashboard";
    this.current = page;

    // Update URL (hash + history) without full reload
    const newHash = "#/" + page;
    if (window.location.hash !== newHash) {
        try { window.history.replaceState(null, "", window.location.pathname + newHash); } catch (e) {}
    }

    // Update nav active state
    this.navItems.forEach((item) => {
        const active = item.getAttribute("data-page") === page;
        item.classList.toggle("active", active);
        item.setAttribute("aria-current", active ? "page" : "false");
    });

    // Update page title/subtitle
    const labels = {
        dashboard: ["Overview", "System status, safety details, and platform downloads"],
        "platform-center": ["Install & Devices", "Windows, Android, and iOS / iPadOS options"],
        "system-overview": ["System Overview", "OS, hardware and protection status"],
        "storage-analyzer": ["Storage Analyzer", "Drive usage and cleanable locations"],
        "temporary-files": ["Temporary Files", "Safe temp directories and cleanup"],
        "browser-cleanup": ["Browser Cleanup", "Browser cache and storage report"],
        "scan-system": ["Scan System", "Read-only system scan and analysis"],
        cleanup: ["Cleanup", "Review and remove cleanable files"],
        duplicates: ["Duplicates", "Find and remove duplicate files"],
        "startup-apps": ["Startup Applications", "Programs that run at sign-in"],
        "large-files": ["Large Files", "Find large files taking up disk space (read-only)"],
        "downloads-cleaner": ["Downloads Cleaner", "Review and clean files in Downloads"],
        "deep-clean": ["Deep Clean", "Allowlisted Windows error reports, dumps, and caches"],
        "registry-fixer": ["Registry Fixer", "Verified HKCU startup registry issues with backup"],
        history: ["Cleanup History", "Previous scan and cleanup operations"],
        settings: ["Settings", "Agent and workspace configuration"],
    };
    const [title, subtitle] = labels[page] || labels.dashboard;
    if (this.titleEl) this.titleEl.textContent = title;
    if (this.subtitleEl) this.subtitleEl.textContent = subtitle;

    // Load page content
    this.loadPage(page);

    // Callback
    if (typeof this.onPageChange === "function") this.onPageChange(page);
};

pcwRouter.loadPage = function (page) {
    if (!this.root) return;
    const safePage = escapeHtml(page);
    this.root.innerHTML = `
        <div class="pcw-card pcw-loading">
            <div class="pcw-card-header">
                <span class="pcw-card-icon" aria-hidden="true">&#128203;</span>
                <div><h3 class="pcw-card-title">Loading</h3><p class="pcw-card-subtitle">Preparing ${safePage}...</p></div>
            </div>
        </div>`;

    fetch(`${PCW_BASE}/pages/${page}.html?v=${Date.now()}`)
        .then((r) => {
            if (!r.ok) throw new Error("Page not found: " + page);
            return r.text();
        })
        .then((html) => {
            this.root.innerHTML = html;
            // Scroll content to top on both desktop and mobile scroll containers
            const main = document.querySelector(".pcw-main") || document.body;
            main.scrollTop = 0;
            try { window.scrollTo(0, 0); } catch (e) {}
            // Dispatch custom event for page-specific init
            window.dispatchEvent(new CustomEvent("pcw:page-loaded", { detail: { page } }));
        })
        .catch((err) => {
            console.error("[PC Cleaner Router] Load error:", err);
            this.root.innerHTML = `
                <div class="pcw-card">
                    <div class="pcw-card-header">
                        <span class="pcw-card-icon" aria-hidden="true">&#128269;</span>
                        <div><h3 class="pcw-card-title">Page Unavailable</h3><p class="pcw-card-subtitle">Unable to load the ${safePage} view.</p></div>
                    </div>
                    <div class="pcw-alert pcw-alert-error" style="margin-top:16px;">${escapeHtml(err.message)}</div>
                    <div class="pcw-btn-group" style="margin-top:12px;">
                        <button type="button" class="pcw-btn pcw-btn-primary pcw-btn-sm" onclick="pcwRouter.go('dashboard')">Open Overview</button>
                        <button type="button" class="pcw-btn pcw-btn-outline pcw-btn-sm" onclick="pcwRouter.loadPage('${safePage}')">Retry</button>
                    </div>
                </div>`;
        });
};

// ---------- Sidebar (mobile) ----------
pcwRouter.toggleSidebar = function () {
    const open = this.sidebar && !this.sidebar.classList.contains("pcw-open");
    if (open) this.openSidebar(); else this.closeSidebar();
};
pcwRouter.openSidebar = function () {
    if (this.sidebar) this.sidebar.classList.add("pcw-open");
    if (this.backdrop) this.backdrop.classList.add("pcw-active");
    if (this.toggleBtn) this.toggleBtn.setAttribute("aria-expanded", "true");
    document.body.style.overflow = "hidden";
};
pcwRouter.closeSidebar = function (restoreFocus) {
    if (this.sidebar) this.sidebar.classList.remove("pcw-open");
    if (this.backdrop) this.backdrop.classList.remove("pcw-active");
    if (this.toggleBtn) {
        this.toggleBtn.setAttribute("aria-expanded", "false");
        if (restoreFocus && window.innerWidth <= 768) {
            try { this.toggleBtn.focus(); } catch (e) {}
        }
    }
    document.body.style.overflow = "";
};

// ---------- Utilities ----------
function escapeHtml(text) {
    if (!text) return "";
    const d = document.createElement("div"); d.textContent = text; return d.innerHTML;
}

// Expose
window.pcwEscapeHtml = escapeHtml;
window.pcwRouter = pcwRouter;
