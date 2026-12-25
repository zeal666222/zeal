// Cache only public static resources. Personalized pages always go to the network.
const CACHE_VERSION = "zeal-sw-v5";
const STATIC_CACHE = `zeal-static-${CACHE_VERSION}`;
const IMAGE_CACHE = `zeal-img-${CACHE_VERSION}`;
const MAX_IMAGE_CACHE = 100;

// Shown for any page load that fails offline. Self-contained (no network, no script) and in the app's dark theme, so
// an installed app does not flash a white page. "Try again" is a plain GET form: it reloads the same address.
const OFFLINE_PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0a0a0a">
<meta name="color-scheme" content="dark">
<title>Offline · Zeal</title>
<style>
  html,body{margin:0;height:100%;background:#0a0a0a;color:#fafafa;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
  main{min-height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:24px;box-sizing:border-box}
  .brand{font-size:14px;font-weight:800;letter-spacing:.2em;text-transform:uppercase;color:#a78bfa;margin:0 0 24px}
  h1{font-size:24px;font-weight:900;margin:0 0 8px}
  p{font-size:14px;line-height:1.5;color:#a1a1aa;max-width:22rem;margin:0 0 32px}
  button{font:inherit;font-size:14px;font-weight:700;color:#fff;background:#7c3aed;border:0;border-radius:16px;padding:12px 24px;cursor:pointer}
  button:focus-visible{outline:2px solid #c4b5fd;outline-offset:3px}
</style>
</head>
<body>
<main>
  <p class="brand">Zeal</p>
  <h1>You are offline</h1>
  <p>This page needs an internet connection. Check your connection and try again.</p>
  <form><button>Try again</button></form>
</main>
</body>
</html>`;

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
    event.respondWith(fetch(request, { cache: "no-store" }).catch(() => new Response(OFFLINE_PAGE, {
      status: 503,
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
    })));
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
