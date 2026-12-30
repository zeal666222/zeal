// Playwright driver for the live Zeal chat UI.
// - Uses the locally installed Google Chrome (channel "chrome"); no browser download.
// - Auth comes only from a storageState file the user captured by signing in themselves.
// - Every product call is made from inside the signed-in page with the app's own
//   same-origin routes, exactly as the "Start chat" button does; no token is read,
//   copied or logged by this code.
import { createRequire } from "node:module";
import { existsSync, mkdirSync, chmodSync } from "node:fs";
import { dirname } from "node:path";
import { parseSse } from "./sse.mjs";

export async function loadPlaywright() {
  try { return await import("playwright"); } catch { /* fall through */ }
  try {
    const require = createRequire(new URL("../package.json", import.meta.url));
    return require("playwright");
  } catch {
    throw new Error("Playwright is not installed. See README: npm install --prefix apps/web/e2e/ai-consultants");
  }
}

export async function launch({ headed = false, storageState, channel = process.env.ZEAL_E2E_CHROME_CHANNEL ?? "chrome" } = {}) {
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch({ channel, headless: !headed });
  const context = await browser.newContext({
    storageState: storageState && existsSync(storageState) ? storageState : undefined,
    viewport: { width: 1280, height: 900 },
    locale: "en-IN",
    timezoneId: "Asia/Kolkata",
    serviceWorkers: "block",
  });
  await context.addInitScript(captureScript);
  return { browser, context };
}

// Test-browser instrumentation (never shipped to production): tees the body of every
// POST /api/chat/ai/* stream so the runner can read the full SSE text even though the app
// cancels its own reader right after the `done` event (which makes Chrome discard the
// body for CDP/Playwright). The app still receives an identical stream.
function captureScript() {
  if (window.__zealE2E) return;
  const orig = window.fetch;
  window.__zealE2E = { captures: [] };
  // Completed captures are mirrored to sessionStorage so a reload/navigation of the tab
  // after a send cannot lose them.
  const KEY = "__zealE2E_captures";
  try { window.__zealE2E.captures = JSON.parse(sessionStorage.getItem(KEY) || "[]"); } catch {}
  const persist = () => { try { sessionStorage.setItem(KEY, JSON.stringify(window.__zealE2E.captures.slice(-30))); } catch {} };
  window.__zealE2E.persist = persist;
  // Milliseconds from send for each delivery milestone; `stalledMs` is the quiet time since the last byte.
  window.__zealE2E.timing = (c) => c && ({
    headersMs: c.headersAt && c.headersAt - c.startedAt, firstChunkMs: c.firstChunkAt && c.firstChunkAt - c.startedAt,
    firstDeltaMs: c.firstDeltaAt && c.firstDeltaAt - c.startedAt, lastChunkMs: c.lastChunkAt && c.lastChunkAt - c.startedAt,
    endedMs: c.endedAt && c.endedAt - c.startedAt, stalledMs: c.done || c.sawDone ? null : Date.now() - (c.lastChunkAt || c.headersAt || c.startedAt),
    chunks: c.chunks, bytes: c.bytes, sawDone: c.sawDone, closedBy: c.closedBy, status: c.status, opener: c.opener,
  });
  window.fetch = async function (input, init) {
    let rec = null;
    try {
      const url = typeof input === "string" ? input : (input && input.url) || "";
      const method = (init && init.method) || (input && input.method) || "GET";
      if (method.toUpperCase() === "POST" && /\/api\/chat\/ai\/[^/?]+/.test(url)) {
        let body = {};
        try { body = JSON.parse((init && init.body) || "{}"); } catch {}
        // Recorded when the request is SENT, so a server slow to return headers is still visible.
        rec = { content: typeof body.content === "string" ? body.content : "", opener: !!body.opener, status: null, retryAfter: null,
          text: "", done: false, sawDone: false, doc: performance.timeOrigin, startedAt: Date.now(), headersAt: null, firstChunkAt: null, firstDeltaAt: null, lastChunkAt: null, chunks: 0, bytes: 0, endedAt: null, closedBy: null, error: null };
        window.__zealE2E.captures.push(rec);
        persist();
      }
    } catch { rec = null; }
    let res;
    try { res = await orig.apply(this, arguments); }
    catch (e) { if (rec) { rec.error = String(e && e.message || e); rec.done = true; rec.endedAt = Date.now(); persist(); } throw e; }
    if (!rec) return res;
    try {
      rec.status = res.status; rec.retryAfter = res.headers.get("Retry-After"); rec.headersAt = Date.now();
      persist();
      if (!res.body) { rec.done = true; rec.endedAt = Date.now(); persist(); return res; }
      const [forApp, forTest] = res.body.tee();
      (async () => {
        const reader = forTest.getReader(); const dec = new TextDecoder();
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) { rec.closedBy = "close"; break; }
            // Delivery timing only (Step 7 delivery diagnostics): no headers, cookies or tokens are read.
            const now = Date.now();
            if (!rec.firstChunkAt) rec.firstChunkAt = now;
            rec.lastChunkAt = now; rec.chunks++; rec.bytes += value.byteLength;
            rec.text += dec.decode(value, { stream: true });
            if (!rec.firstDeltaAt && rec.text.includes('"delta"')) rec.firstDeltaAt = Date.now();
            if (!rec.sawDone && /"done"\s*:\s*true/.test(rec.text)) { rec.sawDone = true; rec.endedAt = Date.now(); persist(); }
          }
        } catch (e) { rec.error = String(e && e.message || e); rec.closedBy = "error"; }
        rec.done = true; if (!rec.endedAt) rec.endedAt = Date.now();
        persist();
      })();
      return new Response(forApp, { status: res.status, statusText: res.statusText, headers: res.headers });
    } catch { return res; }
  };
}

/** Headed sign-in by the user; saves storageState (cookies + localStorage) with 0600 perms. */
export async function captureAuth({ baseUrl, out, timeoutMs = 10 * 60_000, log = console.log }) {
  const { browser, context } = await launch({ headed: true });
  try {
    const page = await context.newPage();
    await page.goto(new URL("/login", baseUrl).href);
    log("A Chrome window is open on the Zeal sign-in page. Sign in to the dedicated TEST account there.");
    log("This script never reads or prints what you type; it waits until the app reports a signed-in session.");
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      await page.waitForTimeout(2000);
      if (page.isClosed()) throw new Error("Sign-in window was closed before sign-in completed");
      const ok = await page.evaluate(async () => {
        try { return (await fetch("/api/users/me/profile", { cache: "no-store" })).status === 200; } catch { return false; }
      }).catch(() => false);
      if (ok && !/\/login|\/signup|\/auth/.test(new URL(page.url()).pathname)) {
        mkdirSync(dirname(out), { recursive: true, mode: 0o700 });
        await context.storageState({ path: out });
        chmodSync(out, 0o600);
        return true;
      }
    }
    throw new Error("Timed out waiting for sign-in");
  } finally {
    await browser.close();
  }
}

export async function checkAuth(page, baseUrl) {
  await page.goto(new URL("/chat", baseUrl).href, { waitUntil: "domcontentloaded" });
  return page.evaluate(async () => (await fetch("/api/users/me/profile", { cache: "no-store" })).status);
}

/**
 * Open (or reset and reopen) the signed-in user's room with a consultant, mirroring
 * lib/chat/start-chat-flow.ts. Returns { conversationId, name, rate, balance }.
 */
export async function openRoom(page, { baseUrl, consultantId, reset = false, timeoutMs = 60_000 }) {
  if (!page.url().startsWith(baseUrl)) await page.goto(new URL("/chat", baseUrl).href, { waitUntil: "domcontentloaded" });
  const start = await page.evaluate(async ({ consultantId, reset }) => {
    const j = async (r) => { try { return await r.json(); } catch { return null; } };
    const me = await fetch("/api/users/me/profile", { cache: "no-store" });
    if (me.status === 401) return { error: "auth", status: 401 };
    const cRes = await fetch(`/api/consultants/${encodeURIComponent(consultantId)}/status`, { cache: "no-store" });
    if (!cRes.ok) return { error: "consultant_status", status: cRes.status };
    const c = await j(cRes);
    if (!c?.isAI) return { error: "not_ai_consultant" };
    const w = await j(await fetch("/api/wallet/balance", { cache: "no-store" }));
    const balance = Number(w?.wallet?.balance ?? 0);
    if (balance < Number(c.perMinuteRate ?? 0)) return { error: "low_balance", balance, rate: c.perMinuteRate };
    const open = async () => {
      const r = await fetch("/api/chat/conversations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ partnerId: c.userId, isAI: true }) });
      const b = await j(r);
      return r.ok && typeof b?.conversationId === "string" && b.conversationId.startsWith("ai-") ? b.conversationId : null;
    };
    let id = await open();
    if (!id) return { error: "conversation_failed" };
    let previousId = null;
    if (reset) {
      // Same call as the room's own "Delete conversation" button.
      const del = await fetch(`/api/chat/${id}`, { method: "DELETE" });
      if (!del.ok) return { error: "reset_failed", status: del.status };
      previousId = id;
      id = await open();
      if (!id || id === previousId) return { error: "reset_not_fresh" };
    }
    return { conversationId: id, resetFrom: previousId ? "previous room deleted" : null, name: c.name, rate: Number(c.perMinuteRate ?? 0), balance };
  }, { consultantId, reset });
  if (start.error) return start;

  await page.goto(new URL(`/chat/${start.conversationId}`, baseUrl).href, { waitUntil: "domcontentloaded" });
  const composer = page.locator('textarea[aria-label^="Message "]').filter({ visible: true }).last();
  await composer.waitFor({ state: "visible", timeout: timeoutMs });
  const header = (await page.locator("h2", { hasText: "Chat with" }).first().textContent({ timeout: 10_000 }).catch(() => "")) ?? "";

  // The birth-details form may open on astrology rooms; it is evidence, not something
  // this framework fills in. Dismiss it (no data entered) so the conversation can proceed.
  let intakeModalShown = false;
  const dialog = page.getByRole("dialog");
  if (await dialog.isVisible({ timeout: 4000 }).catch(() => false)) {
    intakeModalShown = true;
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden", timeout: 5000 }).catch(() => {});
  }
  const opener = await waitOpener(page, timeoutMs);
  await waitIdle(page);
  return { ...start, header: header.trim(), intakeModalShown, opener };
}

async function waitOpener(page, timeoutMs) {
  // An empty room auto-sends an opener turn; wait for it to finish (or for 12 s of quiet).
  const started = await page.waitForFunction(() => window.__zealE2E?.captures.some((c) => c.opener), null, { timeout: 12_000 }).then(() => true).catch(() => false);
  if (!started) return null;
  await page.waitForFunction(() => window.__zealE2E.captures.filter((c) => c.opener).every((c) => c.done || c.sawDone), null, { timeout: timeoutMs }).catch(() => {});
  return page.evaluate(() => {
    const c = window.__zealE2E.captures.find((x) => x.opener);
    const busy = document.querySelector('button[aria-label="Send message"]')?.disabled ?? null;
    return { completed: c.sawDone, status: c.status, timing: window.__zealE2E.timing(c), sendDisabledAfter: busy };
  });
}

const isAiPost = (req) => req.method() === "POST" && /\/api\/chat\/ai\/[^/?]+/.test(new URL(req.url()).pathname);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitIdle(page) {
  await page.locator(".animate-cursor-blink").first().waitFor({ state: "detached", timeout: 30_000 }).catch(() => {});
  await page.waitForTimeout(400);
}

/** Send one question and wait for the complete streamed reply. */
export async function sendTurn(page, { question, timeoutMs = 180_000, screenshotPath }) {
  const composer = page.locator('textarea[aria-label^="Message "]').filter({ visible: true }).last();
  await composer.waitFor({ state: "visible", timeout: 30_000 });
  await waitIdle(page);
  await composer.fill(question);

  const before = await page.evaluate(() => window.__zealE2E?.captures.length ?? -1);
  // Composer state at send: a disabled Send button with an unfinished opener is the Step 7e room 4 shape.
  const atSend = await page.evaluate(() => ({
    sendDisabled: document.querySelector('button[aria-label="Send message"]')?.disabled ?? null,
    unfinished: (window.__zealE2E?.captures ?? []).filter((c) => !(c.done || c.sawDone)).map((c) => window.__zealE2E.timing(c)),
  })).catch(() => null);
  if (before < 0) return { completed: false, error: "stream capture not installed in page" };
  const t0 = Date.now();
  const sendAfter = t0 - 1000;
  await page.locator('button[aria-label="Send message"]').filter({ visible: true }).last().click();
  const want = question.trim().replace(/\s+/g, " ");
  // Match on content and send time (not array index) so a reload that restores captures
  // from sessionStorage still matches.
  const started = (ms) => page.waitForFunction(({ want, sendAfter }) =>
    (window.__zealE2E?.captures ?? []).some((c) => !c.opener && (c.content ?? "").trim().replace(/\s+/g, " ") === want && c.startedAt >= sendAfter),
  { want, sendAfter }, { timeout: ms, polling: 250 }).then(() => true).catch(() => false);
  let startedOk = await started(8_000);
  if (!startedOk) {
    // No request was made. If the question is still in the composer the click did not register:
    // click Send once more (safe — nothing was sent), then press Enter as a last resort.
    const pendingText = (await composer.inputValue().catch(() => "")).trim();
    if (pendingText === question.trim()) {
      await page.locator('button[aria-label="Send message"]').filter({ visible: true }).last().click({ timeout: 10_000 }).catch(() => {});
      startedOk = await started(10_000);
      if (!startedOk && (await composer.inputValue().catch(() => "")).trim() === question.trim()) {
        await composer.press("Enter").catch(() => {});
        startedOk = await started(10_000);
      }
    } else startedOk = await started(15_000);
  }
  let got = null;
  if (startedOk) {
    got = await page.waitForFunction(({ want, sendAfter }) => {
      const mine = (window.__zealE2E?.captures ?? []).filter((c) => !c.opener && (c.content ?? "").trim().replace(/\s+/g, " ") === want && c.startedAt >= sendAfter);
      const last = mine.at(-1);
      // The app may retry after an error response; settle on the last attempt once it ends.
      if (!last) return null;
      if (last.done || last.sawDone) return { ...last, attempts: mine.length };
      // Started by a document that has since been reloaded: it can never finish here.
      if (last.doc !== performance.timeOrigin) return { ...last, attempts: mine.length, orphaned: true };
      return null;
    }, { want, sendAfter }, { timeout: timeoutMs, polling: 250 }).then((h) => h.jsonValue()).catch(() => null);
  }
  const durationMs = got?.endedAt ? got.endedAt - got.startedAt : Date.now() - t0;
  await waitIdle(page);
  const shoot = async () => {
    if (!screenshotPath) return;
    await page.locator('[role="log"]').evaluate((el) => { el.scrollTop = el.scrollHeight; }).catch(() => {});
    await page.screenshot({ path: screenshotPath, fullPage: false }).catch(() => {});
  };
  if (!got) {
    await shoot();
    const diag = await page.evaluate(() => ({
      url: location.pathname, captures: (window.__zealE2E?.captures ?? []).slice(-4).map((c) => ({ opener: c.opener, len: (c.content ?? "").length, status: c.status, done: c.done, sawDone: c.sawDone, ageMs: Date.now() - c.startedAt, timing: window.__zealE2E.timing?.(c) ?? null })),
      composer: document.querySelector('textarea[aria-label^="Message "]')?.value?.length ?? null, navEntries: performance.getEntriesByType("navigation").length,
    })).catch((e) => ({ error: String(e) }));
    return { completed: false, error: startedOk ? `no complete chat stream within ${timeoutMs} ms` : "send produced no chat request (click and Enter retried)", durationMs, diagnostics: { ...diag, atSend }, roomUnhealthy: true };
  }

  if (got.orphaned) {
    await shoot();
    return { completed: false, error: "page reloaded while the reply was streaming", durationMs, orphaned: true };
  }
  const httpStatus = got.status;
  let parsed = parseSse(got.text);
  if (httpStatus >= 400) {
    let msg = `HTTP ${httpStatus}`;
    try { const j = JSON.parse(got.text); if (j?.error) msg += `: ${j.error}`; } catch { /* not JSON */ }
    parsed = { ...parsed, completed: false, error: msg };
  } else if (!got.sawDone && got.error) {
    parsed = { ...parsed, completed: false, error: got.error };
  }
  const ft = got.firstDeltaAt ? got.firstDeltaAt - got.startedAt : null;
  const headersMs = got.headersAt ? got.headersAt - got.startedAt : null;
  const res = { headers: () => ({ "retry-after": got.retryAfter }) };
  const attempts = got.attempts;

  // Cross-check the rendered transcript contains the streamed reply.
  const domText = await page.locator('[role="log"]').innerText().catch(() => "");
  // Compare letters/digits only, so Markdown, bullets and line breaks don't matter.
  const squash = (x) => x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const probe = squash(parsed.text).slice(-60);
  const renderedMatch = probe ? squash(domText).includes(probe) : null;

  await shoot();
  return {
    ...parsed,
    headersMs,
    httpStatus,
    retryAfter: Number(res.headers()["retry-after"]) || null,
    durationMs,
    firstTokenMs: ft,
    clientAttempts: attempts,
    renderedMatch,
    atSend,
    delivery: await page.evaluate((c) => window.__zealE2E.timing(c), got).catch(() => null),
  };
}

/**
 * Read the consultant's stored reply to `question` from the room transcript
 * (GET /api/chat/{id}/messages — a read, not an AI request). Used to recover a turn
 * whose stream could not be captured.
 */
export async function transcriptReply(page, { conversationId, question }) {
  return page.evaluate(async ({ conversationId, question }) => {
    const r = await fetch(`/api/chat/${conversationId}/messages?limit=100`, { cache: "no-store" });
    if (!r.ok) return { error: `HTTP ${r.status}` };
    const { messages = [] } = await r.json();
    const sorted = [...messages].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
    const qi = sorted.map((m) => m.content?.trim()).lastIndexOf(question.trim());
    if (qi < 0) return { error: "question not found in transcript" };
    const user = sorted[qi].senderId;
    const reply = sorted.slice(qi + 1).find((m) => m.senderId !== user);
    return reply ? { text: reply.content, messageId: reply.id, questionAt: sorted[qi].createdAt, replyAt: reply.createdAt, type: reply.type } : { error: "no reply after question" };
  }, { conversationId, question });
}
