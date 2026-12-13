import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { loadCatalog } from "../../chat-worker/evaluation/catalog.mjs";
import { bundleWorker, fixture, offline } from "../../chat-worker/evaluation/worker-fixture.mjs";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const extended = process.env.ZEAL_TEST_PRIVATE_TOOLKIT === "1";
const origin = "https://zeal-kundali-fixture.invalid";
const { worker, ChatRoom } = await bundleWorker();
const catalogue = loadCatalog().manifest.consultants;
const priya = catalogue.find(({ id }) => id === "ai-astro-priya");
const rohan = catalogue.find(({ id }) => id === "ai-astro-rohan");
const western = catalogue.find(({ id }) => id === "ai-astro-ananya");
const consultants = extended ? [priya, rohan, western] : [priya, rohan];
const mocks = {
  "next/navigation": "export const useRouter = () => ({ push() {}, refresh() {}, back() {} }); export const useSearchParams = () => new URLSearchParams();",
  "next/image": 'import { createElement } from "react"; export default ({ alt }) => createElement("span", {}, alt);',
  "next/link": 'import { createElement } from "react"; export default (props) => createElement("a", props);',
  "@zeal/realtime": `
    const noop = () => {};
    export const useChannel = noop;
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
    const consultantId = new URLSearchParams(location.search).get("room") ?? "ai-astro-priya";
    const sockets = [];
    globalThis.BroadcastChannel = undefined; // Exercise the cross-device socket path.
    globalThis.WebSocket = class {
      static OPEN = 1;
      readyState = 0;
      constructor() {
        sockets.push(this);
        queueMicrotask(() => {
          this.readyState = 1;
          this.onopen?.();
        });
      }
      send() {}
      close() { this.readyState = 3; this.onclose?.(); }
    };
    globalThis.roomDeliver = (event) => sockets.at(-1)?.onmessage?.({ data: JSON.stringify(event) });
    globalThis.roomDisconnect = () => sockets.at(-1)?.close();
    globalThis.roomSocketCount = () => sockets.length;
    createRoot(document.getElementById("app")).render(<ChatInterface
      conversationId={"ai-phase9c-" + consultantId} currentUserId="00000000-0000-4000-8000-000000000001"
      partnerId={consultantId} partnerName={consultantId.endsWith("rohan") ? "Rohan Sharma" : "Priya Sharma"}
      isAI privateKundali={consultantId.endsWith("priya")} sharedProfile profileSyncEnabled />);

  ` },
  tsconfig: "apps/web/tsconfig.json", jsx: "automatic", platform: "browser",
  define: { "process.env.NODE_ENV": '"production"' }, write: false, bundle: true,
  plugins: [{
    name: "offline-browser-boundaries",
    setup(builder) {
      builder.onResolve({ filter: /^(next\/(navigation|image|link)|@zeal\/realtime)$/ }, ({ path }) => ({ path, namespace: "offline" }));
      builder.onLoad({ filter: /.*/, namespace: "offline" }, ({ path }) => ({ contents: mocks[path], resolveDir: root }));
    },
  }],
})).outputFiles.find(({ path }) => path === "<stdout>").contents;

await offline(async () => {
  const f = await fixture(worker, consultants, {
    roomClass: ChatRoom, privateKundali: true, sharedProfile: true, providerMode: "mock", idempotency: true,
    chartSecurity: { mode: extended ? "local-v1" : "offline-v1", policy: "synthetic-only-v1", model: "mock:zeal-local-mock-v1" },
  });
  const profile = await mkdtemp(join(tmpdir(), "zeal-kundali-browser-"));
  const browser = spawn(process.env.ZEAL_TEST_CHROME ?? "google-chrome",
    ["--headless", "--disable-gpu", "--disable-dev-shm-usage", "--disable-background-networking",
      "--disable-component-update", "--disable-sync", "--no-first-run", "--host-resolver-rules=MAP * ~NOTFOUND",
      "--proxy-server=direct://", "--no-sandbox", "--user-data-dir=" + profile, "--remote-debugging-pipe", "about:blank"],
    { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
  const closed = new Promise((resolve) => browser.once("close", resolve));
  const pending = new Map();
  const errors = [];
  let next = 0;
  let chunk = "";
  browser.stdio[3].on("error", () => {});
  browser.on("error", (error) => { errors.push(error); });
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++next;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(errors[0]?.message ?? "Chrome CDP timeout " + method)); }, 12_000);
    pending.set(id, ({ result, error }) => {
      clearTimeout(timer);
      pending.delete(id);
      if (error) reject(Error(method + " " + error.message)); else resolve(result);
    });
    browser.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
  });
  const inputs = [];
  const browserRooms = new Map();
  let delivered = 0;
  async function deliverInvalidations() {
    for (const { id, event } of f.published.slice(delivered)) {
      if (event.type !== "profile-invalidated") continue;
      for (const [sessionId, room] of browserRooms) {
        if (room === id) await send("Runtime.evaluate", {
          expression: "globalThis.roomDeliver?.(" + JSON.stringify(event) + ")",
        }, sessionId);
      }
    }
    delivered = f.published.length;
  }
  const intercepted = async ({ sessionId, params: { requestId, request } }) => {
    const url = new URL(request.url);
    let response = new Response(null, { status: 404 });
    if (url.origin !== origin) {
      await send("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" }, sessionId);
      throw new Error("Unexpected outgoing browser request");
    }
    if (url.pathname === "/") {
      response = new Response('<!doctype html><meta charset="utf-8"><div id="app"></div><script src="/app.js"></script>',
        { headers: { "Content-Type": "text/html" } });
    } else if (url.pathname === "/app.js") {
      response = new Response(client, { headers: { "Content-Type": "text/javascript" } });
    } else if (url.pathname.endsWith("/ws-ticket")) {
      response = Response.json({ url: "wss://zeal-kundali-fixture.invalid/socket" });
    } else if (url.pathname.startsWith("/api/chat/ai/")) {
      const { content, opener, turnId } = JSON.parse(request.postData);
      if (!opener) inputs.push(content);
      response = await f.requestChat(url.pathname.split("/").at(-1), content, { opener, turnId });
    } else if (url.pathname === "/api/chat/intake") {
      const room = url.searchParams.get("kundaliRoom");
      const consultant = consultants.find(({ id }) => f.roomFor(id) === room);
      if (consultant && request.method === "GET") response = await f.privateChart(consultant.id);
      else {
        const body = request.method === "PUT" ? JSON.parse(request.postData) : null;
        const write = body ? await f.editPrivateChart(consultant.id, {
          name: body.fullName, dob: body.dateOfBirth, pob: body.placeOfBirth, tob: body.timeOfBirth,
          concern: body.primaryConcern, expectedRevision: body.expectedRevision, shareWithConsultants: body.shareWithConsultants,
        }) : await f.getBirthProfile();
        const intake = await write.json();
        if (!write.ok) response = Response.json(intake, { status: write.status });
        else {
          const p = intake.profile;
          response = Response.json({ intake, existingProfile: p ? {
            fullName: p.name, dateOfBirth: p.dob, placeOfBirth: p.pob, timeOfBirth: p.tob,
            latitude: p.latitude, longitude: p.longitude, shareWithConsultants: p.shareWithConsultants,
            primaryConcern: p.concern,
          } : null });
        }
      }
    } else if (url.pathname.endsWith("/messages")) {
      response = Response.json({ messages: f.history.filter(({ conversation_id }) => conversation_id === browserRooms.get(sessionId))
        .map(({ id, sender_id, conversation_id, content, created_at, type }) =>
          ({ id, senderId: sender_id, conversationId: conversation_id, content, createdAt: created_at, type })) });
    }
    try {
      await send("Fetch.fulfillRequest", { requestId, responseCode: response.status,
        responseHeaders: [...response.headers].map(([name, value]) => ({ name, value })),
        body: Buffer.from(await response.arrayBuffer()).toString("base64") }, sessionId);
      if (request.method === "POST" || request.method === "PUT") {
        await f.drain();
        await deliverInvalidations();
      }
    } catch (error) {
      // A profile refresh can abort an older browser request before its body arrives.
      if (url.pathname !== "/api/chat/intake" || !error.message.includes("Invalid InterceptionId")) throw error;
    }
  };
  browser.stdio[4].on("data", (data) => {
    chunk += data.toString("utf8");
    let end;
    while ((end = chunk.indexOf("\0")) >= 0) {
      const message = JSON.parse(chunk.slice(0, end));
      chunk = chunk.slice(end + 1);
      if (message.id) pending.get(message.id)?.(message);
      else if (message.method === "Fetch.requestPaused") void intercepted(message).catch((error) => errors.push(error));
      else if (message.method === "Runtime.exceptionThrown") errors.push(new Error(
        message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text));
    }
  });

  try {
    const openTab = async (consultant) => {
      const { browserContextId } = await send("Target.createBrowserContext", {});
      const { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId });
      const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
      browserRooms.set(sessionId, f.roomFor(consultant.id));
      await send("Runtime.enable", {}, sessionId);
      await send("Fetch.enable", { patterns: [{ urlPattern: "*" }] }, sessionId);
      await send("Page.navigate", { url: origin + "/?room=" + consultant.id }, sessionId);
      const js = async (expression) => {
        const result = await send("Runtime.evaluate", { expression, returnByValue: true }, sessionId);
        assert.ok(!result.exceptionDetails, result.exceptionDetails?.exception?.description);
        return result.result.value;
      };
      const until = async (expression, label) => {
        for (let attempt = 0; attempt < 150; attempt++) {
          if (errors.length) throw errors[0];
          const value = await js(expression);
          if (value) return value;
          await new Promise((resolve) => setTimeout(resolve, 40));
        }
        throw new Error("Browser assertion timed out: " + label);
      };
      return { js, until };
    };
    const { js, until } = await openTab(priya);
    const submit = async (value) => {
      await until("Boolean(document.querySelector('form textarea') && document.querySelector('form button[type=submit]'))", "composer");
      await js(`(() => {
        const input = document.querySelector("form textarea");
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(input, ${JSON.stringify(value)});
        input.dispatchEvent(new Event("input", { bubbles: true }));
      })()`);
      await until("!document.querySelector('form button[type=submit]').disabled", "enabled Send");
      await js("document.querySelector('form button[type=submit]').click()");
    };
    await until("(document.body.innerText.includes('a gender') || document.body.innerText.includes('gender nahi hai'))", "initial chat opener");
    await submit("Analyze my D9 chart");
    await until("document.body.innerText.includes('birth date')", "private intake question");
    await submit("16 February 2000, 11.29 AM, Prayagraj");
    await until("document.body.innerText.includes('Traditional Jyotish interpretation')", "grounded reply");
    assert.equal(await js("document.body.innerText.includes('11.29 AM')"), false);
    const { chart } = await (await f.privateChart(priya.id)).json();
    await until(`document.body.innerText.includes(${JSON.stringify(chart.chart.ascendantSign)})`, "private chart loaded");
    await js('[...document.querySelectorAll("button")].find(b => b.textContent.includes("Kundali")).click()');
    const svg = (sign) => `Boolean(document.querySelector(${JSON.stringify(`svg[aria-label="Kundali chart with ${sign} ascendant"]`)}))`;
    await until(svg(chart.chart.ascendantSign), "actual D1 SVG");
    await js('[...document.querySelectorAll("button")].find(b => b.textContent.trim() === "Navamsha (D9)").click()');
    await until(svg(chart.divisionalCharts[0].ascendantSign), "actual D9 SVG");
    assert.notEqual(chart.chart.ascendantSign, chart.divisionalCharts[0].ascendantSign);
    assert.deepEqual(inputs, ["Analyze my D9 chart", "16 February 2000, 11.29 AM, Prayagraj"]);
    assert.equal(f.calls.length, 0);
    if (extended) {
      for (const view of chart.divisionalCharts.filter(({ division }) => division !== 9)) {
        await js(`[...document.querySelectorAll("button")].find(b => b.textContent.includes("(D${view.division})")).click()`);
        await until(svg(view.ascendantSign), "D" + view.division + " SVG");
      }
      await until("document.body.innerText.includes('Birth Panchang') && document.body.innerText.includes('Moon Nakshatra / Pada')", "calculated summary panel");
      await submit("Please show my D10 and birth Panchang");
      await until("document.body.innerText.includes('Private astrology') && document.body.innerText.includes('Tithi:')", "combined private interpretation");
      assert.equal(f.calls.length, 0);
    }
    const other = await openTab(rohan);
    await other.until("globalThis.roomSocketCount?.() === 1", "other consultant room socket");
    await other.until(`document.body.innerText.includes(${JSON.stringify(chart.chart.ascendantSign)})`, "follow-on room chart");
    await other.js('[...document.querySelectorAll("button")].find(b => b.textContent.includes("Kundali")).click()');
    await other.until("document.body.innerText.includes('11:29')", "other tab initial time");
    assert.equal(await other.js("document.body.innerText.includes('Traditional Jyotish interpretation')"), false);
    await other.js('[...document.querySelectorAll("button")].find(b => b.textContent.trim() === "Edit").click()');
    await other.until("Boolean(document.querySelector('input[type=time]'))", "birth editor");
    await other.js(`(() => {
      const field = document.querySelector('input[type=time]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(field, "14:00");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    })()`);
    await other.js('[...document.querySelectorAll("button")].find(b => b.textContent.trim() === "Update and recompute").click()');
    await until("document.body.innerText.includes('14:00')", "other browser session receives edited time");

    const samples = [];
    for (let i = 1; i <= 20; i++) {
      const tob = "14:" + String(i).padStart(2, "0");
      const started = performance.now();
      const response = await f.editPrivateChart(rohan.id, { tob, expectedRevision: f.profile().revision });
      assert.equal(response.status, 200);
      await f.drain();
      await deliverInvalidations();
      await until(`document.body.innerText.includes(${JSON.stringify(tob)})`, "remote edit " + i);
      samples.push(performance.now() - started);
    }
    samples.sort((a, b) => a - b);
    const p95 = samples[Math.ceil(samples.length * 0.95) - 1];
    assert.ok(p95 < 2_000, "local realtime p95 " + p95.toFixed(1) + "ms");
    await js("roomDeliver({ type: 'profile-invalidated', revision: 1 })");
    assert.equal(await js("document.body.innerText.includes('14:20')"), true);
    if (extended) {
      const westernTab = await openTab(western);
      const { chart: westernChart } = await (await f.privateChart(western.id)).json();
      await westernTab.until(`document.body.innerText.includes(${JSON.stringify(westernChart.chart.ascendantSign)})`, "Western natal snapshot");
      await westernTab.js('[...document.querySelectorAll("button")].find(b => b.textContent.includes("Kundali")).click()');
      await westernTab.until(svg(westernChart.chart.ascendantSign), "Western natal SVG");
      assert.equal(await westernTab.js("document.body.innerText.includes('Western Natal')"), true);
      assert.equal(await westernTab.js("document.body.innerText.includes('Navamsha (D9)')"), false);
      assert.equal(await westernTab.js("document.body.innerText.includes('Transits')"), true);
    }
    await other.js("roomDisconnect()");
    assert.equal((await f.editPrivateChart(priya.id, { tob: null, expectedRevision: f.profile().revision })).status, 200);
    // Miss the socket frame while disconnected. The new connection must fetch D1.
    await f.drain();
    delivered = f.published.length;
    await other.until("roomSocketCount() > 1", "reconnected room socket");
    await other.until("!document.querySelector('svg[aria-label^=Kundali]')", "cleared chart after reconnect");
    console.info("PASS Chrome intake, grounded interpretation, chart switching, cross-room edits and reconnect");
    console.info("Offline cross-room chart refresh p95 (" + samples.length + " edits): " + p95.toFixed(1) + "ms");

  } finally {
    browser.kill();
    await closed;
    await f.drain();
    await rm(profile, { recursive: true, force: true });
  }
});
