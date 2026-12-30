// "Create D9 chart" in the real ChatInterface on a narrow mobile viewport, driven by Playwright.
//
// The page is the real ChatInterface bundle styled with the app's own Tailwind build and shared tokens; every request
// it makes is answered by the real Worker handler and ChatRoom class through the evaluation fixture (synthetic profile,
// mocked provider, no network: any other request is aborted). Nothing reads apps/web/.env.local.
//
//   ZEAL_PLAYWRIGHT_MODULE=/path/to/node_modules/playwright node apps/web/tests/inline-chart.browser.mjs
//
// Optional: ZEAL_TEST_CHROME (default /usr/bin/google-chrome), ZEAL_TEST_HEADED=1, ZEAL_TEST_SCREENSHOTS=<dir>.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { loadCatalog } from "../../chat-worker/evaluation/catalog.mjs";
import { bundleWorker, fixture, offline } from "../../chat-worker/evaluation/worker-fixture.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.ZEAL_PLAYWRIGHT_MODULE ?? "playwright");
const root = fileURLToPath(new URL("../../../", import.meta.url));
const web = fileURLToPath(new URL("../", import.meta.url));
const origin = "https://zeal-inline-chart-fixture.invalid";
const shots = process.env.ZEAL_TEST_SCREENSHOTS;
// Synthetic profile only.
const profile = { name: "Test Seeker", dob: "2000-08-15", tob: "10:30", pob: "Delhi", latitude: 28.61, longitude: 77.21,
  timezone: "Asia/Kolkata", consultant_consent: 1, revision: 4 };
const { worker, ChatRoom } = await bundleWorker();
const consultants = loadCatalog().manifest.consultants.filter(({ id }) => id === "ai-astro-priya");

// The app's stylesheet: the web Tailwind (v3) build of globals.css and the shared design tokens.
const postcss = require(require.resolve("postcss", { paths: [web] }));
const tailwind = require(require.resolve("tailwindcss", { paths: [web] }));
const globals = await postcss([tailwind({ config: join(web, "tailwind.config.js") })])
  .process(readFileSync(join(web, "app/globals.css"), "utf8"), { from: join(web, "app/globals.css") });
const css = readFileSync(join(root, "packages/ui/src/tokens.css"), "utf8") + "\n" + globals.css;

const mocks = {
  "next/navigation": "export const useRouter = () => ({ push() {}, refresh() {}, back() {} }); export const useSearchParams = () => new URLSearchParams();",
  "next/image": 'import { createElement } from "react"; export default ({ alt }) => createElement("span", {}, alt);',
  "next/link": 'import { createElement } from "react"; export default (props) => createElement("a", props);',
  "@zeal/realtime": `
    const noop = () => {};
    export const useChannel = noop;
    export const onConnectionStateChange = () => noop;
    export const useConnection = () => ({ status: "connected", connected: true });
    export const usePresence = () => ({ track: noop, untrack: noop });
    export const channels = { roomMessages: (id) => id, roomTyping: (id) => id, userWallet: (id) => id };
  `,
};
const client = (await build({
  absWorkingDir: root,
  stdin: { resolveDir: root, loader: "tsx", contents: `
    import { createRoot } from "react-dom/client";
    import { ChatInterface } from "./apps/web/components/session/ChatInterface";
    const consultantId = new URLSearchParams(location.search).get("room");
    globalThis.BroadcastChannel = undefined;
    globalThis.WebSocket = class {
      static OPEN = 1;
      readyState = 0;
      constructor() { queueMicrotask(() => { this.readyState = 1; this.onopen?.(); }); }
      send() {}
      close() { this.readyState = 3; this.onclose?.(); }
    };
    createRoot(document.getElementById("app")).render(<ChatInterface
      conversationId={"ai-phase9c-" + consultantId} currentUserId="00000000-0000-4000-8000-000000000001"
      partnerId={consultantId} partnerName="Priya" isAI privateKundali sharedProfile profileSyncEnabled />);
  ` },
  tsconfig: "apps/web/tsconfig.json", jsx: "automatic", platform: "browser",
  define: { "process.env": '{"NODE_ENV":"production"}', "process.env.NODE_ENV": '"production"' },
  write: false, bundle: true, logLevel: "error",
  plugins: [{
    name: "offline-browser-boundaries",
    setup(builder) {
      builder.onResolve({ filter: /^(next\/(navigation|image|link)|@zeal\/realtime)$/ }, ({ path }) => ({ path, namespace: "offline" }));
      builder.onLoad({ filter: /.*/, namespace: "offline" }, ({ path }) => ({ contents: mocks[path], resolveDir: root }));
    },
  }],
})).outputFiles.find(({ path }) => path === "<stdout>").contents;

const results = [];
const step = (label) => { results.push(label); console.info("  ✓ " + label); };

await offline(async (advance) => {
  const f = await fixture(worker, consultants, {
    roomClass: ChatRoom, privateKundali: true, sharedProfile: true, idempotency: true,
    chartSecurity: { mode: "local-v1" }, profile: { ...profile },
  });
  const priya = consultants[0];
  const unexpected = [];
  const pageErrors = [];
  const browser = await chromium.launch({ executablePath: process.env.ZEAL_TEST_CHROME ?? "/usr/bin/google-chrome",
    headless: process.env.ZEAL_TEST_HEADED !== "1", args: ["--host-resolver-rules=MAP * ~NOTFOUND", "--proxy-server=direct://"] });
  // A narrow phone: 375 × 812 CSS pixels, touch, 2× density.
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  page.on("pageerror", (error) => pageErrors.push(error));
  await context.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) { unexpected.push(url.href); return route.abort("blockedbyclient"); }
    let response = new Response(null, { status: 404 });
    if (url.pathname === "/") {
      response = new Response('<!doctype html><html class="dark"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
        + '<link rel="stylesheet" href="/app.css"><body class="bg-background text-foreground"><div id="app"></div><script src="/app.js"></script></body></html>',
      { headers: { "Content-Type": "text/html" } });
    } else if (url.pathname === "/app.js") {
      response = new Response(client, { headers: { "Content-Type": "text/javascript" } });
    } else if (url.pathname === "/app.css") {
      response = new Response(css, { headers: { "Content-Type": "text/css" } });
    } else if (url.pathname.endsWith("/ws-ticket")) {
      response = Response.json({ url: "wss://zeal-inline-chart-fixture.invalid/socket" });
    } else if (url.pathname.startsWith("/api/chat/ai/")) {
      const { content, opener, turnId, consentVersion } = JSON.parse(request.postData());
      response = await f.requestChat(url.pathname.split("/").at(-1), content, { opener, turnId, consentVersion });
    } else if (url.pathname === "/api/chat/intake" && url.searchParams.has("consentRoom")) {
      response = await f.chartConsent(priya.id);
    } else if (url.pathname === "/api/chat/intake" && url.searchParams.has("kundaliRoom")) {
      response = await f.privateChart(priya.id);
    } else if (url.pathname === "/api/chat/intake") {
      response = Response.json({ intake: await (await f.getBirthProfile()).json(), existingProfile: null });
    } else if (url.pathname.endsWith("/messages")) {
      response = await f.getMessages(priya.id);
    }
    const body = Buffer.from(await response.arrayBuffer());
    await route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body }).catch(() => {});
    if (request.method() === "POST") await f.drain();
  });

  // The fixture Worker runs on a frozen clock that moves a minute per turn. The page's Date is set just behind it before
  // each turn (as a browser and the Worker share real time), so each message sorts before its reply and after the last
  // one. Only Date is shifted: timers, animation frames and performance.now stay real, so animations run.
  const realNow = () => performance.timeOrigin + performance.now();
  await context.addInitScript(() => {
    const RealDate = Date;
    const offset = () => Number(sessionStorage.getItem("zeal-test-date-offset") ?? 0);
    globalThis.Date = class extends RealDate {
      constructor(...args) { super(...(args.length ? args : [RealDate.now() + offset()])); }
      static now() { return RealDate.now() + offset(); }
    };
  });
  const setPageTime = async () => {
    const offset = Date.now() - 10_000 - realNow();
    await page.evaluate((value) => sessionStorage.setItem("zeal-test-date-offset", String(value)), offset).catch(() => {});
    return offset;
  };
  const send = async (text) => {
    advance();
    await f.refreshAuth();
    await setPageTime();
    await page.locator("form textarea").fill(text);
    await page.locator("form button[type=submit]:not([disabled])").evaluate((button) => button.click());
  };
  const inline = (division) => page.locator(`[data-inline-chart="${division}"] svg[role="img"]`);
  const ask = async (text, division, heading) => {
    const before = await page.getByText(heading, { exact: true }).count();
    await send(text);
    await page.waitForFunction(([needle, count]) => [...document.querySelectorAll("strong")]
      .filter((node) => node.textContent === needle).length > count, [heading, before], { timeout: 15000 }).catch(async (error) => {
      console.error("page text at failure:", JSON.stringify(await page.evaluate(() => document.body.innerText.slice(-500))));
      throw error;
    });
    await inline(division).last().waitFor({ timeout: 8000 }).catch(async (error) => {
      console.error("page state at failure:", JSON.stringify(await page.evaluate(() => ({ storage: { ...localStorage },
        svgs: [...document.querySelectorAll("svg[role=img]")].map((n) => n.getAttribute("aria-label")),
        order: [...document.querySelectorAll("[data-chat-message-id]")].map((n) => n.getAttribute("data-chat-message-id").slice(0, 16) + " " + n.innerText.replace(/\s+/g, " ").slice(0, 50)),
        text: document.body.innerText.slice(-600) }))));
      throw error;
    });
  };
  // The whole reply (inline chart and its text) once its entrance animation has finished.
  const shot = async (name, division) => {
    if (!shots) return;
    await page.waitForTimeout(1200);
    const target = division ? page.locator("[data-chat-message-id]", { has: page.locator(`[data-inline-chart="${division}"]`) }).last() : null;
    await (target ? target.screenshot({ path: join(shots, name) }) : page.screenshot({ path: join(shots, name), fullPage: true }));
  };
  const fitsViewport = async (division) => {
    const box = await page.locator(`[data-inline-chart="${division}"]`).last().boundingBox();
    assert.ok(box && box.x >= 0 && box.x + box.width <= 375 + 0.5, `${division} card fits the 375 px viewport: ${JSON.stringify(box)}`);
    assert.ok(box.width >= 200, `${division} card is readable: ${box.width}px wide`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "no horizontal scroll");
  };

  try {
    const { chart } = await (await f.privateChart(priya.id)).json();
    await page.goto(origin + "/?room=" + priya.id);
    await setPageTime();
    await page.reload();
    await page.locator("form textarea").waitFor();

    await ask("Create d9 chart", "D9", "D9");
    const d9 = chart.divisionalCharts.find(({ division }) => division === 9);
    assert.equal(await page.locator(`svg[aria-label="Navamsha (D9) chart with ${d9.ascendantSign} ascendant"]`).count(), 1);
    await page.locator('[data-inline-chart="D9"]').last().scrollIntoViewIfNeeded();
    await fitsViewport("D9");
    await shot("mobile-d9-inline.png", "D9");
    step("mobile: \"Create d9 chart\" draws the verified D9 inline, within a 375 px viewport");

    await ask("D10 bhi kar do", "D10", "D10 · Dashamsha · Sidereal (Lahiri) · Whole-sign houses");
    await page.locator('[data-inline-chart="D10"]').last().scrollIntoViewIfNeeded();
    await fitsViewport("D10");
    await shot("mobile-d10-inline.png", "D10");
    step("mobile: \"D10 bhi kar do\" draws the verified D10 inline");

    await ask("Make D1 chart", "D1", "D1");
    await fitsViewport("D1");
    assert.equal(await page.locator("[data-inline-chart]").count(), 3);
    step("mobile: \"Make D1 chart\" draws D1; each reply keeps its own chart");

    await page.locator("button", { hasText: "Kundali" }).first().evaluate((button) => button.click());
    await page.locator('button[aria-pressed="true"]', { hasText: "D1" }).first().waitFor({ timeout: 4000 });
    await shot("mobile-panel-d1.png");
    step("panel: follows the latest requested chart (D1)");

    await page.reload();
    await page.locator("form textarea").waitFor();
    await inline("D10").first().waitFor({ timeout: 8000 });
    assert.equal(await page.locator("[data-inline-chart]").count(), 3);
    step("reload: replies bound to the current snapshot keep their charts");

    // The seeker edits their (synthetic) birth time: the earlier replies were read from the old details.
    const saved = await f.putBirthProfile({ expectedRevision: profile.revision, tob: "14:05" });
    assert.equal(saved.status, 200, "profile edit saved");
    await page.reload();
    await page.locator("form textarea").waitFor();
    await page.getByText("D10 · Dashamsha · Sidereal (Lahiri) · Whole-sign houses").first().waitFor();
    // The edited profile's verified snapshot is loaded (the panel draws it) before checking the old replies.
    for (let attempt = 0; attempt < 3 && !(await page.locator('svg[aria-label^="Kundali chart with"]').count()); attempt++) {
      await page.locator("button", { hasText: "Kundali" }).first().evaluate((button) => button.click());
      await page.waitForTimeout(300);
    }
    await page.locator('svg[aria-label^="Kundali chart with"]').first().waitFor({ timeout: 8000 });
    assert.equal(await page.locator("[data-inline-chart]").count(), 0, "no old reply is drawn with the edited details");
    await shot("mobile-after-edit.png");
    step("history: after a birth-details edit, earlier chart replies show text only");

    await ask("Create d9 chart", "D9", "D9");
    assert.equal(await page.locator("[data-inline-chart]").count(), 1);
    step("history: a new request after the edit draws the new chart");

    assert.deepEqual(unexpected, [], "no request left the fixture origin");
    assert.deepEqual(pageErrors.map(String), [], "no page errors");
    assert.doesNotMatch(JSON.stringify(f.calls), /2000-08-15|10:30|14:05|Delhi|28\.61|77\.21/u, "no profile value reached the model");
    console.info(`PASS ${results.length} browser checks (Playwright, ${process.env.ZEAL_TEST_HEADED === "1" ? "headed" : "headless"} Chrome, 375×812)`);
  } finally {
    await browser.close();
  }
});
