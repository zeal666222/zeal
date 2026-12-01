// Cache only public static resources. Personalized pages always go to the network.
const CACHE_VERSION = "zeal-sw-v4";
const STATIC_CACHE = `zeal-static-${CACHE_VERSION}`;
const IMAGE_CACHE = `zeal-img-${CACHE_VERSION}`;
const MAX_IMAGE_CACHE = 100;

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter((name) => /^zeal-(shell|api|font|img|static)-zeal-sw-/.test(name)
        && name !== STATIC_CACHE && name !== IMAGE_CACHE)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") event.waitUntil(self.skipWaiting());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(fetch(request, { cache: "no-store" }).catch(() => new Response(
      '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline · Zeal</title><main><h1>You are offline</h1><p>Check your connection and try again.</p><form><button>Try again</button></form></main></html>',
      { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
    )));
    return;
  }

  // Let API and RSC requests proceed without any Cache Storage interception.
  if (request.headers.has("RSC") || url.searchParams.has("_rsc") || request.headers.has("Authorization")
      || /\b(private|no-store|no-cache)\b/i.test(request.headers.get("Cache-Control") ?? "")
      || request.cache === "no-store" || request.cache === "no-cache" || request.cache === "reload") return;

  const path = url.pathname;
  const nextStatic = path.startsWith("/_next/static/") && ["script", "style", "font", "image"].includes(request.destination);
  const publicImage = request.destination === "image"
    && (/^\/(consultants|services|tarot-cards)\/[\w.-]+\.(webp|jpg|jpeg|png|gif|svg|avif)$/i.test(path)
      || ["/favicon.svg", "/icon-192.png", "/icon-512.png", "/og-image.png"].includes(path));
  if (!nextStatic && !publicImage) return;

  const cacheName = request.destination === "image" ? IMAGE_CACHE : STATIC_CACHE;
  const pending = readPublicAsset(request, cacheName);
  event.respondWith(pending.then(({ response }) => response));
  event.waitUntil(pending.then(({ cache, copy }) => {
    if (cache && copy) return storePublicAsset(cache, request, copy, cacheName);
  }).catch(() => {}));
});

async function readPublicAsset(request, cacheName) {
  let cache;
  try {
    cache = await caches.open(cacheName);
    const cached = await cache.match(request);
    if (cached) return { response: cached };
  } catch { /* Keep assets available if Cache Storage is unavailable. */ }

  const response = await fetch(request, { credentials: "omit", redirect: "error" });
  const control = response.headers.get("Cache-Control") ?? "";
  const vary = response.headers.get("Vary") ?? "";
  const contentType = response.headers.get("Content-Type") ?? "";
  const expectedType = {
    script: /javascript|ecmascript/i,
    style: /^text\/css\b/i,
    font: /^(font\/|application\/(font-|octet-stream|x-font-))/i,
    image: /^image\//i,
  }[request.destination];
  const cacheable = response.status === 200 && !response.redirected
    && !/\b(private|no-store|no-cache)\b/i.test(control)
    && !/(^|,)\s*(cookie|authorization|\*)\s*(,|$)/i.test(vary)
    && expectedType.test(contentType);
  return { response, cache, copy: cache && cacheable ? response.clone() : undefined };
}

async function storePublicAsset(cache, request, response, cacheName) {
  await cache.put(request, response);
  if (cacheName !== IMAGE_CACHE) return;
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_IMAGE_CACHE)).map((key) => cache.delete(key)));
}
