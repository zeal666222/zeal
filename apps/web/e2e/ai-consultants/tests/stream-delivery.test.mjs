// Offline diagnosis of the browser delivery failure (Step 7 release report, "Open: browser delivery failure").
// Runs the real sendToAI code from apps/web/hooks/useChat.ts against a scripted fetch and stream. There is no
// network, no app server, no production and no AI. Timers are compressed: the 30 s stream idle timeout fires after
// 60 ms of wall time and every other timer after at most 5 ms; the requested durations are recorded and checked.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const here = dirname(fileURLToPath(import.meta.url));
const web = resolve(here, "../../..");
const require = createRequire(resolve(web, "package.json"));
const { transpileModule, ModuleKind, ScriptTarget } = require("typescript");

// USECHAT_SOURCE lets a negative control run these tests against another copy of the hook.
const source = readFileSync(process.env.USECHAT_SOURCE || resolve(web, "hooks/useChat.ts"), "utf8");
const { outputText } = transpileModule(source, { compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 } });

const sse = (obj) => `data: ${JSON.stringify(obj)}\n\n`;
const done = (id = "m-1") => sse({ done: true, message: { id, senderId: "ai", content: "Reply.", createdAt: "2026-12-24T00:00:00Z" }, fullText: "Reply." });

// One scripted response: a list of chunks, then "close", "stall" (never closes) or "error".
function scripted(chunks, end, headers = { "X-Zeal-Turn-Idempotency": "1" }) {
  return () => {
    const enc = new TextEncoder();
    const body = new ReadableStream({
      start(ctrl) {
        for (const c of chunks) ctrl.enqueue(enc.encode(c));
        if (end === "close") ctrl.close();
        if (end === "error") ctrl.error(new TypeError("network error"));
      },
    });
    return new Response(body, { status: 200, headers });
  };
}

// Loads useChat with a minimal hook runtime, returns sendToAI plus what React state the hook set.
function load(responses) {
  const state = { isSending: [], errors: [], fetches: [], reloads: 0, messages: [], delays: [], deltas: [] };
  const effects = [];
  let slot = 0;
  const react = {
    useState(init) {
      const i = slot++;
      const value = typeof init === "function" ? init() : init;
      const set = (v) => {
        if (i === 2) state.isSending.push(v);
        if (i === 3 && v) state.errors.push(v);
        if (i === 4) state.reloads++;
        if (i === 0) state.messages = typeof v === "function" ? v(state.messages) : v;
      };
      return [value, set];
    },
    useRef: (v) => ({ current: v }),
    useCallback: (fn) => fn,
    useEffect: (fn) => { effects.push(fn); },
    useLayoutEffect: () => {},
    useMemo: (fn) => fn(),
  };
  const modules = {
    react,
    "@zeal/realtime": { useChannel() {}, useConnection: () => ({}), channels: { conversation: () => "c" } },
    "@/lib/chat/conversation-id": { isAiConversationId: (id) => typeof id === "string" && id.startsWith("ai-") },
    "@/lib/chat/private-kundali": { acceptConsentEvent: () => ({ accepted: false }), hideWithdrawnChartReplies: (m) => m },
    "@/hooks/use-worker-room": { useWorkerRoom: () => ({ connected: false }) },
    "@/hooks/use-human-chat": { useHumanChat: () => ({}) },
  };
  const fetch = async (url, init) => {
    const body = init?.body ? JSON.parse(init.body) : null;
    state.fetches.push({ url: String(url), body });
    state.lastSignal = init?.signal;
    if (!String(url).startsWith("/api/chat/ai/")) return new Response("{}", { status: 200 });
    const next = responses[Math.min(state.fetches.filter((f) => f.url.startsWith("/api/chat/ai/")).length - 1, responses.length - 1)];
    return next();
  };
  const module = { exports: {} };
  const timers = new Set();
  const sandbox = {
    module, exports: module.exports, require: (name) => { if (!(name in modules)) throw new Error(`unexpected import ${name}`); return modules[name]; },
    fetch, Response, ReadableStream, TextDecoder, TextEncoder, AbortController, DOMException, JSON, Math, Number, Array, Promise, Error, Object, String, Boolean, Set, Map, console,
    crypto: { randomUUID: () => "turn-1" },
    performance: { now: () => Date.now(), clearMeasures() {}, measure() {} },
    requestAnimationFrame: (fn) => fn(),
    setTimeout: (fn, ms) => {
      state.delays.push(ms);
      const t = setTimeout(() => { timers.delete(t); fn(); }, ms >= 30_000 ? 60 : Math.min(ms, 5));
      timers.add(t); return t;
    },
    clearTimeout: (t) => { timers.delete(t); clearTimeout(t); },
    setInterval: () => 0, clearInterval() {},
  };
  vm.runInNewContext(outputText, sandbox, { filename: "useChat.js" });
  const hook = module.exports.useChat({ conversationId: "ai-room", currentUserId: "u-1", isAI: true, pollMs: 0 });
  // Closing the chat screen = running the cleanup of the effect that owns in-flight requests (the only effect run here).
  const owner = effects.filter((fn) => fn.toString().includes("inFlightRequests"));
  if (owner.length > 1) throw new Error(`expected one in-flight effect, found ${owner.length}`);
  const cleanup = owner.length ? owner[0]() : () => {}; // older copies of the hook (negative control) have none
  return { sendToAI: hook.sendToAI, state, closeScreen: cleanup, idleMs: module.exports.STREAM_IDLE_MS,
    stop: () => { for (const t of timers) clearTimeout(t); } };
}

// Resolves to "settled" or "pending" after `ms` of wall time.
const settleWithin = (promise, ms) => Promise.race([promise.then(() => "settled", () => "settled"), new Promise((r) => setTimeout(() => r("pending"), ms))]);

test("control: a complete stream settles and clears the busy flag", async () => {
  const { sendToAI, state, stop } = load([scripted([sse({ userMessageId: "u-m" }), sse({ delta: "Reply." }), done()], "close")]);
  const outcome = await settleWithin(sendToAI("c-1", "mere bhaiya ka career kaisa rahega", { onDelta() {} }), 500);
  stop();
  assert.equal(outcome, "settled");
  assert.deepEqual(state.isSending, [true, false]);
  assert.equal(state.fetches.length, 1);
});

test("an opener that stalls before any byte is cancelled after 30 s, retried, and frees the composer (Step 7e room 4)", async () => {
  const { sendToAI, state, idleMs, stop } = load([scripted([], "stall")]);
  const outcome = await settleWithin(sendToAI("c-1", "", { onDelta: (t) => state.deltas.push(t) }, 0, true), 2000);
  stop();
  assert.equal(idleMs, 30_000);
  assert.equal(outcome, "settled");
  assert.ok(state.delays.includes(30_000), "the idle timer asks for 30 s");
  assert.equal(state.fetches.filter((f) => f.url.startsWith("/api/chat/ai/")).length, 3, "no progress: retried up to MAX_RETRIES");
  assert.deepEqual(state.isSending, [true, false]);
  assert.match(state.deltas.at(-1), /trouble connecting/u, "after the last stalled attempt the existing connection message is shown");
});

test("a stalled first attempt is retried with the same turnId and the retry's reply is used", async () => {
  const good = scripted([sse({ userMessageId: "u-m" }), sse({ delta: "Reply." }), done()], "close");
  const { sendToAI, state, stop } = load([scripted([], "stall"), good]);
  const outcome = await settleWithin(sendToAI("c-1", "mere bhaiya ka career kaisa rahega", { onDelta: (t) => state.deltas.push(t) }), 2000);
  stop();
  assert.equal(outcome, "settled");
  const posts = state.fetches.filter((f) => f.url.startsWith("/api/chat/ai/"));
  assert.equal(posts.length, 2);
  assert.equal(posts[0].body.turnId, posts[1].body.turnId);
  assert.equal(state.deltas.at(-1), "Reply.");
  assert.deepEqual(state.isSending, [true, false]);
});

test("a turn that stalls after the reply text is cancelled after 30 s and recovered (Step 7d try 4 shape)", async () => {
  const stalled = scripted([sse({ userMessageId: "u-m" }), sse({ delta: "Reply." })], "stall");
  const { sendToAI, state, stop } = load([stalled]);
  const outcome = await settleWithin(sendToAI("c-1", "mere bhaiya ka career kaisa rahega", { onDelta() {} }), 2000);
  await new Promise((r) => setTimeout(r, 50));
  stop();
  assert.equal(outcome, "settled");
  assert.equal(state.fetches.filter((f) => f.url.startsWith("/api/chat/ai/")).length, 3, "idempotent turn: retried like any cut stream");
  assert.ok(state.reloads >= 1, "then falls back to reloading the persisted transcript");
  assert.deepEqual(state.isSending, [true, false]);
});

test("a slow stream that keeps sending data is not cancelled", async () => {
  // Chunks 40 ms apart under a 60 ms (scaled 30 s) idle limit, 200 ms in total: idle time, not total time, counts.
  const slow = () => {
    const enc = new TextEncoder();
    const parts = [sse({ userMessageId: "u-m" }), sse({ delta: "Re" }), sse({ delta: "ply." }), sse({ delta: "" }), done()];
    const body = new ReadableStream({ async start(ctrl) {
      for (const p of parts) { await new Promise((r) => setTimeout(r, 40)); ctrl.enqueue(enc.encode(p)); }
      ctrl.close();
    } });
    return new Response(body, { status: 200, headers: { "X-Zeal-Turn-Idempotency": "1" } });
  };
  const { sendToAI, state, stop } = load([slow]);
  const outcome = await settleWithin(sendToAI("c-1", "aur batao", { onDelta() {} }), 2000);
  stop();
  assert.equal(outcome, "settled");
  assert.equal(state.fetches.filter((f) => f.url.startsWith("/api/chat/ai/")).length, 1);
  assert.deepEqual(state.errors, []);
});

test("closing the chat screen cancels an in-flight reply quietly: no retry, no error, composer freed", async () => {
  const hanging = () => new Response(new ReadableStream({ start() {} }), { status: 200, headers: { "X-Zeal-Turn-Idempotency": "1" } });
  const { sendToAI, state, closeScreen, stop } = load([hanging]);
  const pending = sendToAI("c-1", "aur batao", { onDelta: (t) => state.deltas.push(t) });
  await new Promise((r) => setTimeout(r, 10));
  closeScreen();
  const outcome = await settleWithin(pending, 500);
  stop();
  assert.equal(outcome, "settled");
  assert.equal(state.fetches.filter((f) => f.url.startsWith("/api/chat/ai/")).length, 1, "no retry after the screen closed");
  assert.deepEqual(state.errors, []);
  assert.deepEqual(state.deltas, [], "no connection-error text is shown");
  assert.deepEqual(state.isSending, [true, false]);
});

test("closing the chat screen aborts the network request itself", async () => {
  const { sendToAI, state, closeScreen, stop } = load([() => new Response(new ReadableStream({ start() {} }), { status: 200 })]);
  const origFetches = state.fetches;
  const pending = sendToAI("c-1", "", { onDelta() {} }, 0, true);
  await new Promise((r) => setTimeout(r, 10));
  closeScreen();
  await settleWithin(pending, 500);
  stop();
  assert.equal(origFetches.length, 1);
  assert.equal(state.lastSignal.aborted, true);
});

test("current: a stream that closes after the text but before `done` is retried with the same turnId", async () => {
  const cut = scripted([sse({ userMessageId: "u-m" }), sse({ delta: "Reply." })], "close");
  const { sendToAI, state, stop } = load([cut, scripted([sse({ userMessageId: "u-m" }), sse({ delta: "Reply." }), done()], "close")]);
  const outcome = await settleWithin(sendToAI("c-1", "aur batao", { onDelta() {} }), 1500);
  stop();
  assert.equal(outcome, "settled");
  const posts = state.fetches.filter((f) => f.url.startsWith("/api/chat/ai/"));
  assert.equal(posts.length, 2, "the idempotency header makes a progressed-but-cut stream retryable");
  assert.equal(posts[0].body.turnId, posts[1].body.turnId);
  assert.deepEqual(state.isSending, [true, false]);
  assert.deepEqual(state.errors, []);
});

test("current: when every attempt is cut before `done`, the client gives up after 3 POSTs and reloads the transcript", async () => {
  const cut = scripted([sse({ userMessageId: "u-m" }), sse({ delta: "Reply." })], "close");
  const { sendToAI, state, stop } = load([cut]);
  const outcome = await settleWithin(sendToAI("c-1", "aur batao", { onDelta() {} }), 3000);
  await new Promise((r) => setTimeout(r, 50));
  stop();
  assert.equal(outcome, "settled");
  assert.equal(state.fetches.filter((f) => f.url.startsWith("/api/chat/ai/")).length, 3);
  assert.ok(state.reloads >= 1, "falls back to reloading the persisted transcript");
  assert.deepEqual(state.isSending, [true, false]);
});

test("current: a network error mid-stream is retried and recovers", async () => {
  const { sendToAI, state, stop } = load([scripted([sse({ userMessageId: "u-m" })], "error"), scripted([sse({ userMessageId: "u-m" }), sse({ delta: "Reply." }), done()], "close")]);
  const outcome = await settleWithin(sendToAI("c-1", "aur batao", { onDelta() {} }), 1500);
  stop();
  assert.equal(outcome, "settled");
  assert.equal(state.fetches.filter((f) => f.url.startsWith("/api/chat/ai/")).length, 2);
  assert.deepEqual(state.isSending, [true, false]);
});
