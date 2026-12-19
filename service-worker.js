const CACHE_PREFIX = "webzonebw-site-";
const CACHE_NAME = `${CACHE_PREFIX}v8`;
const APP_SHELL = [
  "/",
  "/index.html",
  "/about.html",
  "/blog.html",
  "/contact.html",
  "/paid-service.html",
  "/cookie-policy.html",
  "/disclaimer.html",
  "/master.html",
  "/privacy-center.html",
  "/privacy.html",
  "/projects.html",
  "/resume.html",
  "/soundbox.html",
  "/terms.html",
  "/404.html",
  "/offline.html",
  "/er/",
  "/er/manifest.webmanifest",
  "/articles/cybersecurity-incident-response/index.html",
  "/articles/hardware-troubleshooting/index.html",
  "/articles/identity-and-access-management/index.html",
  "/articles/modern-css-layout-techniques/index.html",
  "/articles/network-infrastructure-fundamentals/index.html",
  "/articles/network-monitoring-observability/index.html",
  "/articles/powershell-it-automation/index.html",
  "/articles/server-security-hardening/index.html",
  "/articles/systems-integration-guide/index.html",
  "/articles/web-performance-optimization/index.html",
  "/articles/webzonebw-studio-lenses-creative-experience/index.html",
  "/articles/windows-network-troubleshooting/index.html",
  "/manifest.webmanifest",
  "/css/style.css",
  "/css/responsive.css",
  "/css/portfolio-home.css",
  "/css/er-studio.css",
  "/css/er-studio-responsive.css",
  "/css/er-studio-effects.css",
  "/css/er-premium-checkout.css",
  "/css/er-studio-enhancements.css",
  "/js/consent-bootstrap.js",
  "/js/script.js",
  "/js/beatles-playlists.js",
  "/js/cookie-utils.js",
  "/js/cookie-consent.js",
  "/js/soundbox-app.js",
  "/js/root-pwa.js",
  "/js/er-license-premium.js",
  "/js/er-gallery.js",
  "/js/halloween.js",
  "/js/er-studio-accessibility.js",
  "/js/er-studio.js",
  "/js/er-studio-pipeline.js",
  "/js/er-studio-enhanced.js",
  "/js/er-studio-controls.js",
  "/js/er-pwa.js",
    "/js/chatbox.js",
  "/js/article-actions.js",
  "/assets/favicon.ico",
  "/assets/favicon/favicon.png",
  "/assets/logo.png",
  "/assets/favicon/er-studio-app.svg",
  "/assets/Paid-services/WindowsSoftware.png",
  "/assets/Paid-services/Wi-FiRouter.png",
  "/assets/Paid-services/PrinterNetwork.png",
  "/assets/Paid-services/Remote%20technical%20assistance.png",
  "/assets/Paid-services/AppointmentFollow-up.png",
  "/assets/Paid-services/Router,%20Gateway%20%26%20Traffic%20Management.jpg",
  "/assets/Paid-services/sidebars.png"
];

function isCacheableAsset(pathname) {
  return /\.(?:css|js|png|jpe?g|webp|svg|ico|webmanifest)$/i.test(pathname);
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(APP_SHELL);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin ||
      url.pathname.startsWith("/api/")) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request, { ignoreSearch: true });

    try {
      const response = await fetch(request);
      if (response.ok && (request.mode === "navigate" || isCacheableAsset(url.pathname))) {
        await cache.put(request, response.clone());
      }
      return response;
    } catch {
      if (cached) return cached;
      if (request.mode === "navigate") {
        return (await cache.match("/offline.html")) || Response.error();
      }
      return Response.error();
    }
  })());
});
