/* ============================================================
 * WEBZONEBW ER STUDIO — SERVICE WORKER (v22)
 * ------------------------------------------------------------
 * Versioned, size-bounded cache for the ER Studio shell.
 *
 * Safety rules:
 *  - NEVER cache /api/*, license, PayPal, or facefilter requests.
 *  - NEVER cache camera captures (IndexedDB gallery is client-side only).
 *  - Camera start is user-gated; the SW never initiates getUserMedia.
 * ============================================================ */

"use strict";

const CACHE_PREFIX = "webzonebw-er-";
const CACHE_NAME = `${CACHE_PREFIX}v22`;
const IMAGE_CACHE_NAME = `${CACHE_PREFIX}images-v18`;
const MAX_IMAGE_CACHE_ENTRIES = 40;

const APP_SHELL = [
  "/er/",
  "/er/manifest.webmanifest",
  "/css/style.css?v=2.4.1",
  "/css/responsive.css?v=2.4.1",
  "/css/er-studio.css?v=3.5.2",
  "/css/er-studio-responsive.css?v=3.9.4",
  "/css/er-studio-effects.css?v=3.2.0",
  "/css/er-premium-checkout.css?v=1.1.0",
  "/css/er-studio-enhancements.css?v=1.1.0",
  "/css/er-studio-v2.css?v=1.0.0",
  "/js/script.js?v=2.4.1",
  "/js/consent-bootstrap.js",
  "/js/cookie-utils.js?v=2.4.0",
  "/js/cookie-consent.js?v=2.4.0",
  "/js/er-license-premium.js?v=3.2.0",
  "/js/er-gallery.js?v=1.2.0",
  "/js/halloween.js?v=3.0.3",
  "/js/er-studio-accessibility.js?v=3.1.0",
  "/js/er-studio.js?v=3.0.0",
  "/lens-standard/lens-catalog.js?v=1.0.0",
  "/js/er-studio-pipeline.js?v=3.2.0",
  "/js/er-pwa.js?v=1.5.1",
  "/js/beatles-playlists.js?v=2.0.0",
  "/assets/favicon/favicon.png",
  "/assets/logo.png",
  "/assets/er-studio/icon-32.png",
  "/assets/er-studio/icon-192.png",
  "/assets/er-studio/icon-512.png",
  "/assets/er-studio/icon-maskable-512.png",
  "/assets/er-studio/apple-touch-icon-180.png"
];

const NEVER_CACHE_PATTERNS = [
  /^\/api\//,
  /\/paypal/,
  /\/license/,
  /\/facefilter/,
  /\/webhook/,
  /\/session/
];

function isNeverCache(url) {
  return NEVER_CACHE_PATTERNS.some((pattern) => pattern.test(url));
}

async function evictOverBudget(cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length > maxEntries) {
    await Promise.all(keys.slice(0, keys.length - maxEntries).map((key) => cache.delete(key)));
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await cache.addAll(APP_SHELL);
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME && key !== IMAGE_CACHE_NAME)
          .map((key) => caches.delete(key))
      );
      await evictOverBudget(IMAGE_CACHE_NAME, MAX_IMAGE_CACHE_ENTRIES);
      if (self.registration.navigationPreload) {
        await self.registration.navigationPreload.enable().catch(() => {});
      }
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (isNeverCache(url.pathname)) return;
  if (
    request.headers.has("range") ||
    url.pathname.startsWith("/assets/audio/") ||
    /\.(mp3|m4a|aac|wav|ogg|flac|mp4|webm)$/i.test(url.pathname)
  ) return;

  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const preloadResponse = await event.preloadResponse;
          if (preloadResponse) return preloadResponse;
          const networkResponse = await fetch(request);
          if (networkResponse.ok) {
            const cache = await caches.open(CACHE_NAME);
            await cache.put(request, networkResponse.clone());
          }
          return networkResponse;
        } catch {
          const cache = await caches.open(CACHE_NAME);
          const cached = await cache.match(request, { ignoreSearch: true }) || (await cache.match("/er/"));
          if (cached) return cached;
          return new Response(
            "<!doctype html><html lang=\"en\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>ER Studio offline</title><body><main style=\"font-family:system-ui,sans-serif;padding:2rem;text-align:center\"><h1>ER Studio is offline</h1><p>Camera and saved snapshots remain available. Reconnect for Premium verification and new lenses.</p></main></body></html>",
            { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }
          );
        }
      })()
    );
    return;
  }

  if (url.pathname.startsWith("/css/") || url.pathname.startsWith("/js/") || url.pathname.startsWith("/assets/") || url.pathname === "/er/manifest.webmanifest") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const cached = await cache.match(request, { ignoreSearch: true });
        try {
          const response = await fetch(request);
          if (response.status === 200) await cache.put(request, response.clone());
          return response;
        } catch {
          return cached || Response.error();
        }
      })()
    );
    return;
  }

  if (url.pathname.match(/\.(jpg|jpeg|png|gif|webp|svg|ico)$/i)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(IMAGE_CACHE_NAME);
        const cached = await cache.match(request, { ignoreSearch: true });
        if (cached) {
          fetch(request).then((response) => {
            if (response.ok) cache.put(request, response.clone()).catch(() => {});
          }).catch(() => {});
          await evictOverBudget(IMAGE_CACHE_NAME, MAX_IMAGE_CACHE_ENTRIES);
          return cached;
        }
        try {
          const response = await fetch(request);
          if (response.ok) {
            await cache.put(request, response.clone());
            await evictOverBudget(IMAGE_CACHE_NAME, MAX_IMAGE_CACHE_ENTRIES);
          }
          return response;
        } catch {
          return cached || Response.error();
        }
      })()
    );
    return;
  }

  event.respondWith(
    (async () => {
      try {
        return await fetch(request);
      } catch {
        return Response.error();
      }
    })()
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    event.waitUntil(self.skipWaiting());
  }
  if (event.data && event.data.type === "CLEAR_IMAGE_CACHE") {
    event.waitUntil(
      (async () => {
        const cache = await caches.open(IMAGE_CACHE_NAME);
        const keys = await cache.keys();
        await Promise.all(keys.map((key) => cache.delete(key)));
      })()
    );
  }
});
