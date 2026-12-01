const CACHE_PREFIX = "webzonebw-er-";
const CACHE_NAME = `${CACHE_PREFIX}v3`;
const APP_SHELL = [
  "/er/",
  "/css/style.css",
  "/css/responsive.css",
  "/css/er-studio.css",
  "/css/er-studio-responsive.css",
  "/css/er-studio-effects.css",
  "/css/er-premium-checkout.css",
  "/css/er-studio-enhancements.css",
  "/js/script.js",
  "/js/beatles-playlists.js",
  "/js/cookie-utils.js",
  "/js/cookie-consent.js",
  "/js/er-license-premium.js",
  "/js/halloween.js",
  "/js/er-studio-accessibility.js",
  "/js/er-studio.js",
  "/js/er-studio-pipeline.js",
  "/js/er-studio-enhanced.js",
  "/js/er-studio-controls.js",
  "/js/er-pwa.js",
  "/assets/favicon/favicon.png",
  "/assets/logo.png",
  "/assets/favicon/er-studio-app.svg"
];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.allSettled(APP_SHELL.map((url) => cache.add(url)));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          cache.put("/er/", response.clone());
        }
        return response;
      } catch {
        return (await caches.match(request, { ignoreSearch: true })) ||
          (await caches.match("/er/")) || Response.error();
      }
    })());
    return;
  }

  if (url.pathname.startsWith("/css/") || url.pathname.startsWith("/js/") || url.pathname.startsWith("/assets/favicon/")) {
    event.respondWith((async () => {
      const cached = await caches.match(request, { ignoreSearch: true });
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
        }
        return response;
      } catch {
        return cached || Response.error();
      }
    })());
  }
});
