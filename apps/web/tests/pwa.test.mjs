// PWA checks that need no browser, server or network: the service worker runs in a VM against a fake `self`,
// Cache Storage and network; the manifest is transpiled and read; icons are decoded from their PNG bytes.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { inflateSync } from "node:zlib";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(resolve(web, "package.json"));
const ORIGIN = "https://zeal.test";

// ─── Service worker harness ──────────────────────────────────────────────────
function loadWorker({ network, existingCaches = [] } = {}) {
  const listeners = {};
  const stores = new Map(existingCaches.map((name) => [name, new Map()]));
  const fetches = [];
  const caches = {
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name);
      return {
        match: async (req) => store.get(req.url)?.clone(),
        put: async (req, res) => { store.set(req.url, res); },
        keys: async () => [...store.keys()].map((url) => ({ url })),
        delete: async (req) => store.delete(req.url),
      };
    },
    keys: async () => [...stores.keys()],
    delete: async (name) => stores.delete(name),
  };
  const self = {
    location: new URL(`${ORIGIN}/sw.js`),
    addEventListener: (type, fn) => { listeners[type] = fn; },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  };
  const fetch = async (req, init) => {
    fetches.push({ url: req.url, init });
    return network(req, init);
  };
  vm.runInNewContext(readFileSync(resolve(web, "public/sw.js"), "utf8"),
    { self, caches, fetch, Response, Headers, URL, Promise, console }, { filename: "sw.js" });
  return { listeners, stores, fetches };
}

function request(path, { mode = "no-cors", destination = "", method = "GET", headers = {}, cache = "default", origin = ORIGIN } = {}) {
  return { url: `${origin}${path}`, mode, destination, method, headers: new Headers(headers), cache };
}

// Dispatches a fetch event; resolves to the response the worker chose (null when it let the request through).
async function dispatch(worker, req) {
  let responded = null;
  const waits = [];
  worker.listeners.fetch({ request: req, respondWith: (p) => { responded = p; }, waitUntil: (p) => waits.push(p) });
  const response = responded ? await responded : null;
  await Promise.all(waits);
  return response;
}

const asset = (type, extra = {}) => () => new Response("x", { status: 200, headers: { "Content-Type": type, "Cache-Control": "public, max-age=31536000, immutable", ...extra } });

test("an offline page load gets the dark, script-free offline page with 503", async () => {
  const worker = loadWorker({ network: () => { throw new TypeError("Failed to fetch"); } });
  const res = await dispatch(worker, request("/chat/ai-room", { mode: "navigate", destination: "document" }));
  assert.equal(res.status, 503);
  assert.match(res.headers.get("Content-Type"), /^text\/html/);
  assert.equal(res.headers.get("Cache-Control"), "no-store");
  const html = await res.text();
  assert.match(html, /You are offline/);
  assert.match(html, /background:#0a0a0a/);
  assert.match(html, /<meta name="theme-color" content="#0a0a0a">/);
  assert.match(html, /<form><button>Try again<\/button><\/form>/);
  assert.doesNotMatch(html, /<script|https?:\/\//i, "self-contained: no script and no network resource");
  assert.doesNotMatch(html, /cached pages/i);
});

test("an online page load always goes to the network, uncached", async () => {
  const worker = loadWorker({ network: () => new Response("<html>live</html>", { status: 200, headers: { "Content-Type": "text/html" } }) });
  const res = await dispatch(worker, request("/dashboard", { mode: "navigate", destination: "document" }));
  assert.equal(await res.text(), "<html>live</html>");
  assert.equal(worker.fetches[0].init.cache, "no-store");
  assert.equal([...worker.stores.values()].reduce((n, s) => n + s.size, 0), 0, "pages are never stored");
});

test("API, RSC, signed-in, no-store, non-GET and cross-origin requests are not intercepted", async () => {
  const worker = loadWorker({ network: asset("application/json") });
  const cases = [
    request("/api/chat/conversations"),
    request("/_next/static/chunks/a.js", { destination: "script", headers: { RSC: "1" } }),
    request("/explore?_rsc=abc", { destination: "script" }),
    request("/_next/static/chunks/a.js", { destination: "script", headers: { Authorization: "Bearer x" } }),
    request("/_next/static/chunks/a.js", { destination: "script", cache: "no-store" }),
    request("/_next/static/chunks/a.js", { destination: "script", headers: { "Cache-Control": "no-cache" } }),
    request("/api/chat/ai/x", { method: "POST" }),
    request("/_next/static/chunks/a.js", { destination: "script", origin: "https://cdn.example" }),
    request("/consultants/a.webp", { destination: "" }),
  ];
  for (const req of cases) assert.equal(await dispatch(worker, req), null, `${req.method} ${req.url}`);
  assert.equal(worker.fetches.length, 0);
});

test("hashed build files and public images are cache-first", async () => {
  const worker = loadWorker({ network: (req) => asset(req.url.endsWith(".js") ? "application/javascript" : "image/webp")() });
  const js = request("/_next/static/chunks/app.js", { destination: "script" });
  await dispatch(worker, js);
  await dispatch(worker, js);
  const img = request("/consultants/ai-astro.webp", { destination: "image" });
  await dispatch(worker, img);
  await dispatch(worker, img);
  assert.equal(worker.fetches.length, 2, "each fetched once, then served from the cache");
  assert.equal(worker.fetches[0].init.credentials, "omit");
  assert.ok(worker.stores.get("zeal-static-zeal-sw-v5").has(js.url));
  assert.ok(worker.stores.get("zeal-img-zeal-sw-v5").has(img.url));
});

test("private, no-store, auth- or cookie-varying, wrong-type or non-200 responses are never stored", async () => {
  const cases = [
    asset("application/javascript", { "Cache-Control": "private, max-age=60" }),
    asset("application/javascript", { "Cache-Control": "no-store" }),
    asset("application/javascript", { Vary: "Cookie" }),
    asset("application/javascript", { Vary: "Accept, Authorization" }),
    asset("text/html"),
    () => new Response("x", { status: 404, headers: { "Content-Type": "application/javascript" } }),
  ];
  for (const [i, network] of cases.entries()) {
    const worker = loadWorker({ network });
    const res = await dispatch(worker, request(`/_next/static/chunks/c${i}.js`, { destination: "script" }));
    assert.ok(res, "the response is still passed to the page");
    assert.equal(worker.stores.get("zeal-static-zeal-sw-v5")?.size ?? 0, 0, `case ${i} must not be cached`);
  }
});

test("activating the new worker deletes older Zeal caches only", async () => {
  const worker = loadWorker({
    network: asset("text/plain"),
    existingCaches: ["zeal-static-zeal-sw-v4", "zeal-img-zeal-sw-v4", "zeal-shell-zeal-sw-v3", "zeal-static-zeal-sw-v5", "other-app-cache"],
  });
  const waits = [];
  worker.listeners.activate({ waitUntil: (p) => waits.push(p) });
  await Promise.all(waits);
  assert.deepEqual([...worker.stores.keys()].sort(), ["other-app-cache", "zeal-static-zeal-sw-v5"]);
});

test("the old PREFETCH message is gone from both sides", () => {
  assert.doesNotMatch(readFileSync(resolve(web, "hooks/usePWA.ts"), "utf8"), /PREFETCH/);
  assert.doesNotMatch(readFileSync(resolve(web, "public/sw.js"), "utf8"), /PREFETCH/);
});

test("the offline route no longer promises cached pages", () => {
  const page = readFileSync(resolve(web, "app/offline/page.tsx"), "utf8");
  assert.doesNotMatch(page, /cached pages/i);
  assert.match(page, /needs an internet connection/);
});

// ─── Manifest and icons ──────────────────────────────────────────────────────
function loadManifest() {
  const { transpileModule, ModuleKind, ScriptTarget } = require("typescript");
  const { outputText } = transpileModule(readFileSync(resolve(web, "app/manifest.ts"), "utf8"),
    { compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 } });
  const sandboxModule = { exports: {} };
  vm.runInNewContext(outputText, { module: sandboxModule, exports: sandboxModule.exports, process: { env: {} }, require: () => ({}) });
  return sandboxModule.exports.default();
}

// Minimal PNG decoder for 8-bit RGB or RGBA, non-interlaced: enough to measure the icons.
function decodePng(path) {
  const buf = readFileSync(path);
  assert.equal(buf.subarray(1, 4).toString(), "PNG");
  let off = 8; const idat = []; let ihdr;
  while (off < buf.length) {
    const len = buf.readUInt32BE(off); const type = buf.subarray(off + 4, off + 8).toString();
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === "IHDR") ihdr = { width: data.readUInt32BE(0), height: data.readUInt32BE(4), depth: data[8], color: data[9], interlace: data[12] };
    if (type === "IDAT") idat.push(data);
    off += 12 + len;
  }
  assert.equal(ihdr.depth, 8); assert.equal(ihdr.interlace, 0); assert.ok([2, 6].includes(ihdr.color));
  const bpp = ihdr.color === 6 ? 4 : 3; const stride = ihdr.width * bpp;
  const raw = inflateSync(Buffer.concat(idat)); const px = Buffer.alloc(stride * ihdr.height);
  for (let y = 0; y < ihdr.height; y++) {
    const f = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x];
      const a = x >= bpp ? px[y * stride + x - bpp] : 0; const b = y ? px[(y - 1) * stride + x] : 0;
      const c = x >= bpp && y ? px[(y - 1) * stride + x - bpp] : 0;
      const p = a + b - c; const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const pred = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f];
      px[y * stride + x] = (v + pred) & 0xff;
    }
  }
  return { ...ihdr, at: (x, y) => [...px.subarray(y * stride + x * bpp, y * stride + x * bpp + 3)] };
}

test("the manifest has what install needs, and every icon matches its declared size", () => {
  const m = loadManifest();
  for (const key of ["name", "short_name", "start_url", "scope", "display", "background_color", "theme_color"]) assert.ok(m[key], key);
  assert.equal(m.display, "standalone");
  assert.equal(m.start_url, "/");
  const sizes = m.icons.filter((i) => i.purpose !== "maskable").map((i) => i.sizes);
  assert.ok(sizes.includes("192x192") && sizes.includes("512x512"));
  for (const icon of m.icons) {
    const file = resolve(web, "public", icon.src.slice(1));
    assert.ok(existsSync(file), icon.src);
    const png = decodePng(file);
    assert.equal(`${png.width}x${png.height}`, icon.sizes, icon.src);
    assert.equal(icon.type, "image/png");
  }
});

test("the maskable icon is its own file, full-bleed, with its artwork inside the safe zone", () => {
  const maskable = loadManifest().icons.filter((i) => i.purpose === "maskable");
  assert.equal(maskable.length, 1);
  assert.equal(maskable[0].src, "/icon-maskable-512.png");
  const png = decodePng(resolve(web, "public/icon-maskable-512.png"));
  const c = png.width / 2; const safe = png.width * 0.4;
  let far = 0; let white = 0;
  for (let y = 0; y < png.height; y++) for (let x = 0; x < png.width; x++) {
    const [r, g, b] = png.at(x, y);
    if (r + g + b > 600) { white++; far = Math.max(far, Math.hypot(x + 0.5 - c, y + 0.5 - c)); }
  }
  assert.ok(white > 1000, "the artwork is present");
  assert.ok(far <= safe - 20, `artwork reaches ${far.toFixed(0)} px from the centre; the safe zone is ${safe} px`);
  for (const [x, y] of [[0, 0], [png.width - 1, 0], [0, png.height - 1], [png.width - 1, png.height - 1]]) {
    const [r, g, b] = png.at(x, y);
    assert.ok(b > 200 && r < 160 && g < 100, `corner ${x},${y} is the brand purple, not transparent or white`);
  }
});
