const CACHE_PREFIX = "webzonebw-er-";
const CACHE_NAME = `${CACHE_PREFIX}v13`;
const APP_SHELL = [
  "/er/",
  "/er/manifest.webmanifest",
  "/css/style.css",
  "/css/responsive.css",
  "/css/er-studio.css",
  "/css/er-studio-responsive.css",
  "/css/er-studio-effects.css",
  "/css/er-premium-checkout.css",
  "/css/er-studio-enhancements.css",
  "/js/script.js",
  "/js/consent-bootstrap.js",
  "/js/beatles-playlists.js",
  "/js/cookie-utils.js",
  "/js/cookie-consent.js",
  "/js/er-license-premium.js",
  "/js/er-gallery.js",
  "/js/halloween.js",
  "/js/er-studio-accessibility.js",
  "/js/er-studio.js",
  "/js/er-studio-pipeline.js",
  "/js/er-studio-enhanced.js",
  "/js/er-studio-controls.js",
  "/js/er-pwa.js",
  "/assets/favicon/favicon.png",
  "/assets/logo.png",
  "/assets/favicon/webzonebw-app.svg"
];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(APP_SHELL);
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
          await cache.put("/er/", response.clone());
        }
        return response;
      } catch {
        const cache = await caches.open(CACHE_NAME);
        const cached = (await cache.match(request, { ignoreSearch: true })) ||
          (await cache.match("/er/"));
        return cached || new Response(
          "<!doctype html><html lang=\"en\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>ER Studio offline</title><body><main><h1>ER Studio is offline</h1><p>The studio shell is not cached on this device yet. Reconnect once, then reopen ER Studio.</p></main></body></html>",
          { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }
        );
      }
    })());
    return;
  }

  if (url.pathname.startsWith("/css/") || url.pathname.startsWith("/js/") || url.pathname.startsWith("/assets/") || url.pathname === "/er/manifest.webmanifest") {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request, { ignoreSearch: true });
      try {
        const response = await fetch(request);
        if (response.ok) {
          await cache.put(request, response.clone());
        }
        return response;
      } catch {
        return cached || Response.error();
      }
    })());
  }
});
