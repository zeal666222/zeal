// BUG-001 browser verification: chart consent withdrawal in the real ChatInterface, driven by Playwright.
//
// The page is the real ChatInterface bundle; every request it makes is answered by the real Worker handler and
// ChatRoom class through the evaluation fixture (synthetic profile, mocked provider, no network: any other request is
// aborted). Nothing reads apps/web/.env.local.
//
//   ZEAL_PLAYWRIGHT_MODULE=/path/to/node_modules/playwright node apps/web/tests/chart-consent.browser.mjs
//
// Optional: ZEAL_TEST_CHROME (default /usr/bin/google-chrome), ZEAL_TEST_HEADED=1.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { loadCatalog } from "../../chat-worker/evaluation/catalog.mjs";
import { bundleWorker, fixture, offline } from "../../chat-worker/evaluation/worker-fixture.mjs";

const { chromium } = createRequire(import.meta.url)(process.env.ZEAL_PLAYWRIGHT_MODULE ?? "playwright");
const root = fileURLToPath(new URL("../../../", import.meta.url));
const origin = "https://zeal-consent-fixture.invalid";
const REFUSE = "I do not consent to using my saved birth details.";
const GRANT = "You can use my saved birth details";
const NOTICE = "This chart reply is hidden because you withdrew permission to use your saved birth details in this conversation.";
const profile = { name: "Test Seeker", dob: "2000-02-16", tob: "11:29", pob: "Prayagraj", latitude: 25.43, longitude: 81.84,
  timezone: "Asia/Kolkata", consultant_consent: 1, revision: 4 };
const { worker, ChatRoom } = await bundleWorker();
const consultants = loadCatalog().manifest.consultants.filter(({ id }) => ["ai-astro-priya", "ai-astro-rohan"].includes(id));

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
// mode=panel: the worker's verified chart panel (privateKundali/sharedProfile on).
// mode=legacy: the older in-browser chart, as when those flags are off.
const client = (await build({
  absWorkingDir: root,
  stdin: { resolveDir: root, loader: "tsx", contents: `
    import { createRoot } from "react-dom/client";
    import { ChatInterface } from "./apps/web/components/session/ChatInterface";
    const query = new URLSearchParams(location.search);
    const consultantId = query.get("room");
    const panel = query.get("mode") === "panel";
    const sockets = [];
    globalThis.BroadcastChannel = undefined;
    globalThis.WebSocket = class {
      static OPEN = 1;
      readyState = 0;
      constructor() { sockets.push(this); queueMicrotask(() => { this.readyState = 1; this.onopen?.(); }); }
      send() {}
      close() { this.readyState = 3; this.onclose?.(); }
    };
    globalThis.roomDeliver = (event) => sockets.at(-1)?.onmessage?.({ data: JSON.stringify(event) });
    createRoot(document.getElementById("app")).render(<ChatInterface
      conversationId={"ai-phase9c-" + consultantId} currentUserId="00000000-0000-4000-8000-000000000001"
      partnerId={consultantId} partnerName={consultantId} isAI
      privateKundali={panel} sharedProfile={panel} profileSyncEnabled={panel} />);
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

await offline(async () => {
  const f = await fixture(worker, consultants, {
    roomClass: ChatRoom, privateKundali: true, sharedProfile: true, idempotency: true,
    chartSecurity: { mode: "local-v1" }, profile: { ...profile },
  });
  const consultantOf = (room) => consultants.find(({ id }) => f.roomFor(id) === room)?.id;
  // Test controls: a held response (delayed delivery) and a consent-endpoint outage.
  const holds = { panel: null, consent: null };
  let consentDown = false;
  const unexpected = [];
  let delivered = 0;

  const browser = await chromium.launch({ executablePath: process.env.ZEAL_TEST_CHROME ?? "/usr/bin/google-chrome",
    headless: process.env.ZEAL_TEST_HEADED !== "1", args: ["--host-resolver-rules=MAP * ~NOTFOUND", "--proxy-server=direct://"] });
  const pageErrors = [];
  const open = async (consultant, mode) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    page.on("pageerror", (error) => pageErrors.push(error));
    await context.route("**/*", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== origin) { unexpected.push(url.href); return route.abort("blockedbyclient"); }
      let response = new Response(null, { status: 404 });
      if (url.pathname === "/") {
        response = new Response('<!doctype html><meta charset="utf-8"><div id="app"></div><script src="/app.js"></script>',
          { headers: { "Content-Type": "text/html" } });
      } else if (url.pathname === "/app.js") {
        response = new Response(client, { headers: { "Content-Type": "text/javascript" } });
      } else if (url.pathname.endsWith("/ws-ticket")) {
        response = Response.json({ url: "wss://zeal-consent-fixture.invalid/socket" });
      } else if (url.pathname.startsWith("/api/chat/ai/")) {
        const { content, opener, turnId, consentVersion } = JSON.parse(request.postData());
        response = await f.requestChat(url.pathname.split("/").at(-1), content, { opener, turnId, consentVersion });
      } else if (url.pathname === "/api/chat/intake" && url.searchParams.has("consentRoom")) {
        const id = consultantOf(url.searchParams.get("consentRoom"));
        response = consentDown ? Response.json({ error: "Unavailable" }, { status: 503 }) : await f.chartConsent(id);
        if (holds.consent) { const hold = holds.consent; holds.consent = null; hold.captured(); await hold.released; }
      } else if (url.pathname === "/api/chat/intake" && url.searchParams.has("kundaliRoom")) {
        response = await f.privateChart(consultantOf(url.searchParams.get("kundaliRoom")));
        if (holds.panel) { const hold = holds.panel; holds.panel = null; hold.captured(); await hold.released; }
      } else if (url.pathname === "/api/chat/intake") {
        const intake = await (await f.getBirthProfile()).json();
        response = Response.json({ intake, existingProfile: null });
      } else if (url.pathname === "/api/profile/birth") {
        // The legacy path's own profile read (the app's profile store), with the same synthetic profile.
        response = Response.json({ profile: { fullName: profile.name, dateOfBirth: profile.dob, timeOfBirth: profile.tob,
          placeOfBirth: profile.pob, latitude: profile.latitude, longitude: profile.longitude, timezone: profile.timezone } });
      } else if (url.pathname.endsWith("/messages")) {
        // The Worker's own transcript endpoint, including its consent handling.
        response = await f.getMessages(consultantOf(url.pathname.split("/").at(-2)));
      }
      const body = Buffer.from(await response.arrayBuffer());
      await route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body }).catch(() => {});
      if (request.method() === "POST") {
        await f.drain();
        // Room socket fan-out of consent changes to the open page.
        for (const { id, event } of f.published.slice(delivered)) {
          if (event.type === "chart-consent" && id === f.roomFor(consultant.id)) {
            await page.evaluate((frame) => globalThis.roomDeliver?.(frame), event).catch(() => {});
          }
        }
        delivered = f.published.length;
      }
    });
    await page.goto(origin + "/?room=" + consultant.id + "&mode=" + mode);
    return { page, context };
  };

  const send = async (page, text) => {
    const box = page.locator("form textarea");
    await box.fill(text);
    await page.locator("form button[type=submit]:not([disabled])").evaluate((button) => button.click());
  };
  // Waits for a new reply containing `text` (an earlier identical reply may already be on the page).
  const sendAndAwait = async (page, message, text) => {
    const replies = page.getByText(text);
    const before = await replies.count();
    await send(page, message);
    await page.waitForFunction(([needle, count]) => document.body.innerText.split(needle).length - 1 > count, [text, before]);
  };
  const chartSvg = (page) => page.locator('svg[aria-label^="Kundali chart with"]');
  // Open the Kundali bar (its content is only rendered when expanded).
  const expand = async (page) => {
    const opened = page.locator('svg[aria-label^="Kundali chart with"]').or(page.getByText(/A verified chart is unavailable|Birth details needed/));
    for (let attempt = 0; attempt < 3 && !(await opened.count()); attempt++) {
      // (A DOM click, as in the other browser tests: the unstyled test page has no layout to aim at.)
      await page.locator("button", { hasText: "Kundali" }).first().evaluate((button) => button.click());
      await page.waitForTimeout(150);
    }
  };
  const settle = (page) => page.waitForTimeout(400);
  const noChart = async (page, label) => {
    await settle(page);
    await expand(page);
    assert.equal(await chartSvg(page).count(), 0, label + ": no chart drawn");
    const text = await page.locator("body").innerText();
    assert.doesNotMatch(text, /Calculated placements/u, label + ": no chart reply text");
  };

  try {
    // ---- Worker chart panel (flags on): Priya ----
    const priya = consultants.find(({ id }) => id === "ai-astro-priya");
    const { chart } = await (await f.privateChart(priya.id)).json();
    let { page } = await open(priya, "panel");
    await page.locator("form textarea").waitFor();
    await expand(page);
    await chartSvg(page).first().waitFor({ timeout: 8000 });
    assert.equal(await page.locator(`svg[aria-label="Kundali chart with ${chart.chart.ascendantSign} ascendant"]`).count(), 1);
    step("panel: consented chart is drawn");
    await sendAndAwait(page, "Show my birth chart", "Calculated placements");
    step("panel: consented chart reply in the transcript");

    // A panel refresh whose response (with the chart) is held while the seeker withdraws consent.
    let release;
    const captured = new Promise((resolve) => { holds.panel = { captured: resolve, released: new Promise((r) => { release = r; }) }; });
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await captured;
    await sendAndAwait(page, REFUSE, "Understood. I won't use your saved birth details");
    // Cleared by the consent event that streams with the refusal reply (no reload or user action), within a moment.
    await chartSvg(page).first().waitFor({ state: "detached", timeout: 2000 })
      .catch(() => assert.fail("the refusal clears the drawn chart"));
    await page.getByText(NOTICE).first().waitFor();
    step("panel: withdrawal clears the chart and hides the chart reply");
    release();
    await noChart(page, "delayed panel response");
    step("panel: a delayed chart response from before the withdrawal is discarded");

    // A stale consent event (an older grant) delivered over the room socket changes nothing.
    await page.evaluate(() => globalThis.roomDeliver({ type: "chart-consent", refused: false, version: 0 }));
    await noChart(page, "stale consent event");
    step("panel: a stale consent event does not restore the chart");

    await sendAndAwait(page, "Show my D1 chart", "You haven't given permission to use your saved birth details");
    await noChart(page, "follow-up chart request");
    step("panel: a chart request after withdrawal is refused");

    await page.reload();
    await page.locator("form textarea").waitFor();
    await page.getByText(NOTICE).first().waitFor();
    await noChart(page, "after refresh");
    step("panel: after a refresh there is still no chart, and chart replies stay hidden");

    await sendAndAwait(page, GRANT, "Thank you. I can use your saved birth details");
    await expand(page);
    await chartSvg(page).first().waitFor({ timeout: 8000 });
    step("panel: re-granting consent draws the chart again");
    await page.reload();
    await page.getByText("Calculated placements").first().waitFor();
    await expand(page);
    await chartSvg(page).first().waitFor({ timeout: 8000 });
    step("panel: after re-grant and refresh the chart replies are shown again");

    // ---- Older in-browser chart (flags off): Rohan ----
    const rohan = consultants.find(({ id }) => id === "ai-astro-rohan");
    ({ page } = await open(rohan, "legacy"));
    await page.locator("form textarea").waitFor();
    await expand(page);
    await chartSvg(page).first().waitFor({ timeout: 8000 });
    step("legacy: consented chart is drawn after the worker verifies consent");
    await sendAndAwait(page, REFUSE, "Understood. I won't use your saved birth details");
    await noChart(page, "legacy withdrawal");
    step("legacy: withdrawal clears the in-browser chart");
    await page.reload();
    await page.locator("form textarea").waitFor();
    await noChart(page, "legacy refresh");
    step("legacy: after a refresh the in-browser chart is not drawn");

    await sendAndAwait(page, GRANT, "Thank you. I can use your saved birth details");
    await expand(page);
    await chartSvg(page).first().waitFor({ timeout: 8000 });
    step("legacy: re-granting consent draws the in-browser chart again");

    consentDown = true;
    await page.reload();
    await page.locator("form textarea").waitFor();
    await noChart(page, "legacy unverifiable consent");
    consentDown = false;
    step("legacy: when consent cannot be verified, no chart is drawn");

    // A consent check answered "allowed" but delivered only after the seeker withdrew.
    let releaseConsent;
    const consentCaptured = new Promise((resolve) => { holds.consent = { captured: resolve, released: new Promise((r) => { releaseConsent = r; }) }; });
    await page.reload();
    await consentCaptured;
    await page.locator("form textarea").waitFor();
    await sendAndAwait(page, REFUSE, "Understood. I won't use your saved birth details");
    releaseConsent();
    await noChart(page, "legacy delayed consent answer");
    step("legacy: a delayed 'allowed' answer from before the withdrawal draws nothing");

    assert.deepEqual(unexpected, [], "no request left the fixture origin");
    assert.deepEqual(pageErrors.map(String), [], "no page errors");
    assert.doesNotMatch(JSON.stringify(f.calls), /2000-02-16|11:29|Prayagraj|25\.43|81\.84/u, "no profile value reached the model");
    console.info(`PASS ${results.length} browser checks (Playwright, ${process.env.ZEAL_TEST_HEADED === "1" ? "headed" : "headless"} Chrome)`);
  } finally {
    await browser.close();
  }
});
