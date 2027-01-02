/* ============================================================
 * WEBZONEBW — ROOT SERVICE WORKER (v22)
 * ------------------------------------------------------------
 * Versioned, size-bounded application shell cache with
 * NavigationPreload for faster repeat visits.
 *
 * Safety rules:
 *  - NEVER cache /api/*, /auth/*, or any credential-bearing request.
 *  - NEVER cache camera captures / IndexedDB snapshot blobs (IndexedDB
 *    is client-side only; the SW never touches it).
 *  - Offline fallback shell only; network-first for API.
 * ============================================================ */

"use strict";

const CACHE_PREFIX = "webzonebw-";
const CACHE_NAME = `${CACHE_PREFIX}shell-v22`;
const IMAGE_CACHE_NAME = `${CACHE_PREFIX}images-v18`;
const MAX_IMAGE_CACHE_ENTRIES = 50;
const MAX_SHELL_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

/* Application shell — cached on install, served stale-while-revalidating. */
const APP_SHELL = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/css/style.css?v=2.4.2",
  "/css/responsive.css?v=2.4.1",
  "/css/snow.css",
  "/js/script.js?v=2.4.1",
  "/js/snow.js",
  "/js/consent-bootstrap.js",
  "/js/cookie-utils.js?v=2.4.0",
  "/js/cookie-consent.js?v=2.4.0",
  "/assets/favicon/favicon.png",
  "/assets/logo.png",
  "/assets/pwa/icon-192.png",
  "/assets/pwa/icon-512.png",
  "/assets/pwa/icon-maskable-512.png"
];

/* URL patterns that must never be cached (private / auth / dynamic). */
const NEVER_CACHE_PATTERNS = [
  /^\/api\//,
  /^\/auth\//,
  /\/login/,
  /\/logout/,
  /\/paypal/,
  /\/license/,
  /\/facefilter/,
  /\/webhook/,
  /\/session/,
  /\.json(\?|$)/i // avoid caching dynamic JSON unless explicitly listed
];

function isNeverCache(url) {
  return NEVER_CACHE_PATTERNS.some((pattern) => pattern.test(url));
}

/* Open a cache and evict oldest entries when over budget. */
async function evictOverBudget(cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length > maxEntries) {
    const toDelete = keys.slice(0, keys.length - maxEntries);
    await Promise.all(toDelete.map((key) => cache.delete(key)));
  }
}

/* Install: warm the shell cache. Updated workers wait for the user's Update action. */
self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await cache.addAll(APP_SHELL);
    })()
  );
});

/* Activate: delete obsolete caches, claim clients, prune oversized image cache. */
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

/* Fetch strategy. */
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);

  /* Non-GET or cross-origin: let the network handle it. */
  if (request.method !== "GET" || url.origin !== self.location.origin) {
    return;
  }

  /* Never cache private / auth / payment / webhook paths. */
  if (isNeverCache(url.pathname)) {
    return;
  }

  /* Bypass Range requests and streaming media so browsers handle 206 Partial Content natively. */
  if (
    request.headers.has("range") ||
    url.pathname.startsWith("/assets/audio/") ||
    /\.(mp3|m4a|aac|wav|ogg|flac|mp4|webm)$/i.test(url.pathname)
  ) {
    return;
  }

  /* Navigation requests: NetworkFirst with NavigationPreload, cache fallback. */
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const preloadResponse = await event.preloadResponse;
          if (preloadResponse) {
            return preloadResponse;
          }
          const networkResponse = await fetch(request);
          if (networkResponse.ok) {
            const cache = await caches.open(CACHE_NAME);
            await cache.put(request, networkResponse.clone());
          }
          return networkResponse;
        } catch {
          const cache = await caches.open(CACHE_NAME);
          const cached = await cache.match(request);
          if (cached) {
            return cached;
          }
          const shell = await cache.match("/");
          if (shell) {
            return shell;
          }
          return new Response(
            "<!doctype html><html lang=\"en\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>WEBZONEBW offline</title><body><main style=\"font-family:system-ui,sans-serif;padding:2rem;text-align:center\"><h1>WEBZONEBW is offline</h1><p>Reconnect to browse the site.</p></main></body></html>",
            { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }
          );
        }
      })()
    );
    return;
  }

  /* Assets (CSS/JS/images): CacheFirst with network update, bounded image cache. */
  if (
    url.pathname.startsWith("/css/") ||
    url.pathname.startsWith("/js/") ||
    url.pathname.startsWith("/assets/") ||
    url.pathname === "/manifest.webmanifest"
  ) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const cached = await cache.match(request, { ignoreSearch: true });
        try {
          const networkResponse = await fetch(request);
          if (networkResponse.status === 200) {
            await cache.put(request, networkResponse.clone());
          }
          return networkResponse;
        } catch {
          return cached || Response.error();
        }
      })()
    );
    return;
  }

  /* Images: CacheFirst in a separate bounded cache, never cache private uploads. */
  if (url.pathname.match(/\.(jpg|jpeg|png|gif|webp|svg|ico)$/i)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(IMAGE_CACHE_NAME);
        const cached = await cache.match(request, { ignoreSearch: true });
        if (cached) {
          /* Refresh in background. */
          fetch(request).then((response) => {
            if (response.ok) {
              cache.put(request, response.clone()).catch(() => {});
            }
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

  /* Everything else: NetworkFirst, no caching. */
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

/* Message handler: allow the page to request cache cleanup or skip waiting. */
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
