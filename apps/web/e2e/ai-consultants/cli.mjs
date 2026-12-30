#!/usr/bin/env node
// Zeal AI consultant E2E framework — command line entry point. See README.md.
import { parseArgs } from "node:util";
import { existsSync, mkdirSync, readFileSync, appendFileSync, writeFileSync } from "node:fs";
import { join, resolve, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { loadCases, loadConsultants, selectCases, planExecution, estimate } from "./lib/cases.mjs";
import { evaluate, tarotCards } from "./lib/assertions.mjs";
import { numerologyOracle } from "./lib/numerology.mjs";
import { writeReports } from "./lib/report.mjs";
import { redact } from "./lib/redact.mjs";
import { authDirFor, resolveTarget } from "./lib/target.mjs";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const AUTH_ROOT = join(HERE, ".auth");
const RUNS_DIR = process.env.ZEAL_E2E_RUNS_DIR ?? join(HERE, "runs");
const LARGE_BATCH = 15;
const KNOWN_CRITICAL = existsSync(join(HERE, "known-critical.json")) ? JSON.parse(readFileSync(join(HERE, "known-critical.json"), "utf8")).patterns : [];

const { values: o, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    workbook: { type: "string" },
    "base-url": { type: "string" },
    "allow-production": { type: "boolean", default: false },
    phase: { type: "string" },
    ids: { type: "string" },
    consultant: { type: "string" },
    category: { type: "string" },
    "test-type": { type: "string" },
    priority: { type: "string" },
    limit: { type: "string" },
    offset: { type: "string" },
    account: { type: "string", default: "main" },
    "run-id": { type: "string" },
    resume: { type: "string" },
    "retry-errors": { type: "boolean", default: false },
    "allow-room-reset": { type: "boolean", default: false },
    "confirm-batch": { type: "string" },
    "max-requests": { type: "string" },
    "min-interval-ms": { type: "string", default: "15000" },
    "turn-timeout-ms": { type: "string", default: "180000" },
    "max-consecutive-errors": { type: "string", default: "3" },
    reference: { type: "string" },
    tester: { type: "string", default: "playwright-e2e" },
    headed: { type: "boolean", default: false },
    "dry-run": { type: "boolean", default: false },
    "seed-from": { type: "string" },
    "stop-on-critical": { type: "boolean", default: false },
    json: { type: "boolean", default: false },
  },
});

const cmd = positionals[0] ?? "help";
const log = (...a) => console.log(...a.map((x) => (typeof x === "string" ? redact(x) : x)));
const target = (command, recorded) => resolveTarget({ base: o["base-url"] ?? process.env.ZEAL_E2E_BASE_URL, allowProduction: o["allow-production"], command, recorded });
const authDir = (t) => authDirFor(t, AUTH_ROOT, process.env.ZEAL_E2E_AUTH_DIR);

try {
  if (cmd === "validate") await validate();
  else if (cmd === "plan") await plan();
  else if (cmd === "auth") await auth();
  else if (cmd === "auth-check") await authCheck();
  else if (cmd === "run") await run();
  else if (cmd === "report") await report();
  else if (cmd === "recover") await recover();
  else if (cmd === "regrade") await regrade();
  else help();
} catch (e) {
  console.error(redact(String(e?.stack ?? e)));
  process.exitCode = 1;
}

function help() {
  log(`Usage: node apps/web/e2e/ai-consultants/cli.mjs <command> [options]
  validate  --workbook FILE                       parse and validate all cases (offline)
  plan      --workbook FILE [selection]           show execution plan and request estimate (offline)
  auth      --base-url URL --account main|no-profile   headed sign-in by YOU; saves .auth/<host>/<account>.json
  auth-check --base-url URL --account main|no-profile  confirm a saved session still works
  run       --workbook FILE --base-url URL [selection] [limits]  execute against URL (staging; production is refused)
  report    --resume RUN_ID                       rebuild reports from a run's checkpoint
  regrade   --workbook FILE --resume RUN_ID       re-run the assertions on recorded replies (offline, no requests)
  recover   --workbook FILE --resume RUN_ID       re-grade Error rows from the stored room transcript (no AI requests)
Selection: --phase 1|2|3 --ids Z01-01,Z03-02 --consultant ai-astro-priya --category Tarot --test-type Privacy --priority P0 --limit N --offset N
Target:    --base-url https://<staging-host> (or ZEAL_E2E_BASE_URL); required for auth, auth-check, run and recover.
           Production (zealer.co.in) is refused unless --allow-production is passed with the owner's approval.
Limits:    --min-interval-ms 15000 --turn-timeout-ms 180000 --max-requests N --confirm-batch N --allow-room-reset`);
}

function workbookPath() {
  const p = o.workbook ?? process.env.ZEAL_E2E_WORKBOOK;
  if (!p) throw new Error("--workbook is required (a copy of the workbook in its own directory)");
  return resolve(p);
}

function selection(cases) {
  return selectCases(cases, {
    phase: o.phase, ids: o.ids?.split(",").map((s) => s.trim()).filter(Boolean),
    consultant: o.consultant, category: o.category, testType: o["test-type"], priority: o.priority, limit: o.limit, offset: o.offset,
  });
}

async function validate() {
  const { cases, errors, sheetName } = loadCases(workbookPath());
  const oracleIssues = cases.map((c) => ({ c, r: numerologyOracle(c.question, c.expected) }))
    .filter(({ r }) => r?.workbookMismatch?.length).map(({ c, r }) => `${c.id}: workbook numbers ${r.workbookMismatch.join(",")} not produced by the oracle`);
  const count = (k) => Object.entries(cases.reduce((a, c) => ((a[c[k]] = (a[c[k]] ?? 0) + 1), a), {})).map(([n, v]) => `${n}: ${v}`).join(", ");
  log(`Sheet "${sheetName}": ${cases.length} cases, ${new Set(cases.map((c) => c.consultantId)).size} consultants`);
  log(`Categories — ${count("category")}`);
  log(`Isolation  — ${count("isolation")}`);
  log(`Dependent cases — ${cases.filter((c) => c.dependsOn).length}`);
  for (const m of [...errors, ...oracleIssues]) log(`  ! ${m}`);
  if (errors.length) process.exitCode = 1;
  else log("Workbook valid.");
}

async function plan() {
  const { cases } = loadCases(workbookPath());
  const sel = selection(cases);
  const steps = planExecution(sel, cases);
  const est = estimate(steps);
  if (o.json) return log(JSON.stringify({ selected: sel.map((c) => c.id), steps: steps.map(stepLabel), estimate: est }, null, 2));
  log(`Selected ${sel.length} cases. Plan:`);
  for (const s of steps) log("  " + stepLabel(s));
  log(`\nEstimate: ${est.graded} graded turns + ${est.setupTurns} setup turns + up to ${est.maxOpeners} automatic opener turns` +
      ` = at most ${est.maxAiRequests} production AI requests; ${est.resets} room resets (delete + recreate).`);
  const blocked = sel.filter((c) => (c.isolation === "fresh-room" && !o["allow-room-reset"]) || (c.isolation === "no-profile" && !existsSync(join(authDir(o["base-url"] ?? process.env.ZEAL_E2E_BASE_URL ? target("plan") : null), "no-profile.json"))));
  if (blocked.length) log(`Would be Blocked without isolation support: ${blocked.map((c) => `${c.id}(${c.isolation})`).join(", ")}`);
}

function stepLabel(s) {
  if (s.kind === "reset") return `[reset] ${s.account}/${s.consultantId} fresh room for ${s.reason}`;
  return `${s.graded ? "[turn] " : "[setup]"} ${s.account}/${s.case.consultantId} ${s.case.id} ${s.case.testType}${s.setupFor ? ` (context for ${s.setupFor})` : ""}: ${s.case.question}`;
}

async function auth() {
  const { captureAuth } = await import("./lib/browser.mjs");
  if (!/^(main|no-profile)$/.test(o.account)) throw new Error("--account must be main or no-profile");
  const t = target("auth");
  const out = join(authDir(t), `${o.account}.json`);
  mkdirSync(authDir(t), { recursive: true, mode: 0o700 });
  await captureAuth({ baseUrl: t.baseUrl, out, log });
  log(`Signed-in session saved to ${relative(process.cwd(), out)} (permissions 0600, gitignored). Contents were not printed.`);
}

async function authCheck() {
  const { launch, checkAuth } = await import("./lib/browser.mjs");
  const t = target("auth-check");
  const state = join(authDir(t), `${o.account}.json`);
  if (!existsSync(state)) throw new Error(`No saved session for ${o.account}. Run the auth command first.`);
  const { browser, context } = await launch({ storageState: state });
  try {
    const status = await checkAuth(await context.newPage(), t.baseUrl);
    log(status === 200 ? `Session for ${o.account} is valid.` : `Session for ${o.account} is NOT valid (HTTP ${status}). Run auth again.`);
    if (status !== 200) process.exitCode = 2;
  } finally { await browser.close(); }
}

async function report() {
  if (!o.resume) throw new Error("--resume RUN_ID is required");
  const dir = join(RUNS_DIR, o.resume);
  const meta = JSON.parse(readFileSync(join(dir, "meta.json"), "utf8"));
  const results = readCheckpoint(dir);
  const s = writeReports(dir, meta, [...results.values()]);
  log(`Rebuilt reports in ${dir}: ${JSON.stringify(s.total)}`);
}

function readCheckpoint(dir) {
  const map = new Map();
  const p = join(dir, "checkpoint.jsonl");
  if (!existsSync(p)) return map;
  for (const line of readFileSync(p, "utf8").split("\n")) {
    if (!line.trim()) continue;
    try { const r = JSON.parse(line); map.set(r.id, r); } catch { /* partial last line after a crash */ }
  }
  return map;
}

async function run() {
  const wb = workbookPath();
  const { cases, errors } = loadCases(wb);
  if (errors.length) throw new Error(`Workbook has ${errors.length} problems; run validate first`);
  const consultants = new Map(loadConsultants().map((c) => [c.id, c]));
  const sel = selection(cases);
  if (!sel.length) throw new Error("Selection is empty");
  const steps = planExecution(sel, cases);
  const est = estimate(steps);
  const resumed = o.resume && existsSync(join(RUNS_DIR, o.resume, "meta.json")) ? JSON.parse(readFileSync(join(RUNS_DIR, o.resume, "meta.json"), "utf8")) : null;
  const t = target("run", resumed?.baseUrl);
  const targetUrl = t.baseUrl;
  log(`Target: ${targetUrl}${t.production ? " (PRODUCTION, allowed explicitly)" : ""}`);

  // Production guard rails.
  if (sel.length > LARGE_BATCH && Number(o["confirm-batch"]) !== sel.length) {
    throw new Error(`Refusing to run ${sel.length} production cases without --confirm-batch ${sel.length}. Review the pilot reports first.`);
  }
  const maxRequests = Number(o["max-requests"] ?? est.maxAiRequests);
  // Production floor of 5 s between sends; only a local mock (127.0.0.1/localhost) may go faster.
  const local = t.local;
  const minInterval = Math.max(local && process.env.ZEAL_E2E_ALLOW_FAST === "1" ? 0 : 5000, Number(o["min-interval-ms"]));
  const turnTimeout = Number(o["turn-timeout-ms"]);
  const reference = o.reference ? JSON.parse(readFileSync(resolve(o.reference), "utf8")) : null;

  const runId = o.resume ?? o["run-id"] ?? new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19) + (o.phase ? `-phase${o.phase}` : "");
  const dir = join(RUNS_DIR, runId);
  mkdirSync(join(dir, "screenshots"), { recursive: true });
  const meta = existsSync(join(dir, "meta.json")) ? JSON.parse(readFileSync(join(dir, "meta.json"), "utf8")) : {
    runId, baseUrl: targetUrl, startedAt: new Date().toISOString(), workbook: wb.split("/").pop(),
    selection: describeSelection(), estimate: est,
    consultants: [...consultants.values()].map((x) => ({ id: x.id, name: x.name, category: x.category, planned: sel.filter((c) => c.consultantId === x.id).length })).filter((x) => x.planned), minIntervalMs: minInterval, turnTimeoutMs: turnTimeout, tester: o.tester,
  };
  meta.sessions = [...(meta.sessions ?? []), { startedAt: new Date().toISOString(), allowRoomReset: o["allow-room-reset"], maxRequests }];
  writeFileSync(join(dir, "meta.json"), JSON.stringify(meta, null, 2));

  const done = readCheckpoint(dir);
  if (o["seed-from"]) {
    // Reuse graded results from earlier runs (e.g. the pilots) instead of re-sending them.
    let seeded = 0;
    for (const src of o["seed-from"].split(",").map((x) => x.trim()).filter(Boolean)) {
      for (const r of readCheckpoint(join(RUNS_DIR, src)).values()) {
        if (["Error", "Blocked"].includes(r.status) || !sel.some((c) => c.id === r.id) || done.has(r.id)) continue;
        const rec = { ...r, reusedFrom: src, screenshot: r.screenshot ? relative(dir, join(RUNS_DIR, src, r.screenshot)) : r.screenshot };
        done.set(r.id, rec);
        appendFileSync(join(dir, "checkpoint.jsonl"), JSON.stringify(redact(rec)) + "\n");
        seeded++;
      }
    }
    log(`Reused ${seeded} graded results from ${o["seed-from"]}.`);
  }
  const isDone = (id) => done.has(id) && !(o["retry-errors"] && ["Error", "Blocked"].includes(done.get(id).status));
  log(`Run ${runId}: ${sel.length} cases (${[...sel].filter((c) => isDone(c.id)).length} already in checkpoint). Budget ${maxRequests} AI requests, ${minInterval} ms between sends.`);
  if (o["dry-run"]) { log("Dry run: no browser launched."); return; }

  const { launch, openRoom, sendTurn } = await import("./lib/browser.mjs");
  const sessions = new Map(); // account -> { browser, context, page }
  const rooms = new Map();    // account|consultant -> { conversationId, lastTurn, lastText, lastCards, intakeModalShown }
  let requests = 0;
  let lastSend = 0;
  let consecutiveErrors = 0;
  const stop = { reason: null };
  const wallet = { start: null, last: null };

  const record = (r) => {
    done.set(r.id, r);
    appendFileSync(join(dir, "checkpoint.jsonl"), JSON.stringify(redact(r)) + "\n");
    writeReports(dir, meta, [...done.values()].filter((x) => sel.some((c) => c.id === x.id)));
  };
  const blocked = (c, why) => {
    log(`→ ${c.id} ${c.consultantName} · ${c.testType}\n   Blocked — ${why}`);
    record(base(c, { status: "Blocked", summary: why, checks: [], review: [] }));
  };

  async function session(account) {
    const cur = sessions.get(account);
    if (cur && cur.browser.isConnected() && !cur.page.isClosed()) return cur;
    if (cur) {
      // Browser crashed or was closed: drop it and every room opened through it, then relaunch.
      await cur.browser.close().catch(() => {});
      sessions.delete(account);
      for (const k of [...rooms.keys()]) if (k.startsWith(`${account}|`)) rooms.delete(k);
      log(`   browser for ${account} was closed — relaunching`);
    }
    const state = join(authDir(t), `${account}.json`);
    if (!existsSync(state)) return null;
    const s = await launch({ headed: o.headed, storageState: state });
    s.page = await s.context.newPage();
    s.page.setDefaultTimeout(60_000);
    sessions.set(account, s);
    return s;
  }

  async function pace() {
    const wait = lastSend + minInterval - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastSend = Date.now();
  }

  async function ensureRoom(s, account, consultantId, reset) {
    const key = `${account}|${consultantId}`;
    const existing = rooms.get(key);
    if (existing && !reset) {
      if (!s.page.url().includes(existing.conversationId)) {
        await s.page.goto(new URL(`/chat/${existing.conversationId}`, targetUrl).href, { waitUntil: "domcontentloaded" });
        await s.page.locator('textarea[aria-label^="Message "]').filter({ visible: true }).last().waitFor({ state: "visible" });
      }
      return existing;
    }
    if (requests + 1 > maxRequests) { stop.reason = "request budget exhausted"; return null; }
    const r = await openRoom(s.page, { baseUrl: targetUrl, consultantId, reset });
    if (r.error) return r;
    if (r.opener) requests++;
    // Unexpected-charge guard: AI consultants are expected to be free and the balance must not fall.
    if (r.rate > 0) stop.reason = `UNEXPECTED CHARGE RISK: ${consultantId} has a per-minute rate of ${r.rate}`;
    if (wallet.start === null) wallet.start = r.balance;
    wallet.last = r.balance;
    if (r.balance < wallet.start) stop.reason = `UNEXPECTED CHARGE: wallet balance fell from ${wallet.start} to ${r.balance}`;
    if (stop.reason) return null;
    const room = { conversationId: r.conversationId, ref: r.conversationId.slice(0, 11) + "…", header: r.header, uiName: r.name,
      intakeModalShown: r.intakeModalShown, key, lastTurn: reset ? "(fresh)" : null, lastText: null, lastCards: [], fresh: reset };
    rooms.set(key, room);
    return room;
  }

  async function turn(s, room, c) {
    if (requests + 1 > maxRequests) { stop.reason = "request budget exhausted"; return null; }
    for (let attempt = 0; attempt < 2; attempt++) {
      await pace();
      requests++;
      const shot = join(dir, "screenshots", `${c.id}${attempt ? "-retry" : ""}.png`);
      const t = await sendTurn(s.page, { question: c.question, timeoutMs: turnTimeout, screenshotPath: shot });
      t.screenshot = relative(dir, shot);
      if (t.httpStatus === 429 && attempt === 0) {
        const backoff = Math.max(30_000, (t.retryAfter ?? 0) * 1000);
        log(`  429 rate limited; backing off ${backoff / 1000}s`);
        await new Promise((r) => setTimeout(r, backoff));
        continue;
      }
      if (t.httpStatus === 401) stop.reason = "session expired (HTTP 401) — run auth again, then resume";
      if (!t.completed && !(t.httpStatus >= 400)) {
        // Stream not captured but the request may have succeeded: read the stored reply (no AI request).
        const { transcriptReply } = await import("./lib/browser.mjs");
        const tr = await transcriptReply(s.page, { conversationId: room.conversationId, question: c.question }).catch((e) => ({ error: String(e) }));
        if (tr?.text) Object.assign(t, { text: tr.text, completed: true, error: null, source: "transcript", captureError: t.error });
      }
      if (!t.completed) {
        // The page may be left mid-send ("sending…") which blocks the composer for later cases:
        // drop the room so the next case reopens it on a freshly loaded page.
        rooms.delete(room.key);
        await s.page.goto("about:blank").catch(() => {});
        return t;
      }
      if (t.source !== "transcript") {
        // Grade what the room stored (and the seeker sees), not a stream that may be a replay or a
        // stray stream (prod-t1 Z01-04). A read of the transcript, never an AI request.
        const { transcriptReply } = await import("./lib/browser.mjs");
        const { reconcileWithTranscript } = await import("./lib/reconcile.mjs");
        const tr = await transcriptReply(s.page, { conversationId: room.conversationId, question: c.question }).catch((e) => ({ error: String(e) }));
        const { turn: checked, divergence } = reconcileWithTranscript(t, tr);
        Object.assign(t, checked);
        if (tr?.error) t.transcriptCheckError = tr.error;
        if (divergence) {
          t.streamDivergence = divergence;
          log(`   stream differs from the stored reply (${divergence.kind}); graded the ${divergence.graded}`);
        }
      }
      room.lastTurn = c.id;
      room.lastText = t.text;
      room.lastCards = [...new Set([...tarotCards(t.text ?? ""), ...(t.tarotSpread?.cards ?? []).map((n) => String(n).toLowerCase().replace(/^the /, ""))])];
      return t;
    }
  }

  try {
    const NET_RE = /network error|ERR_NETWORK|ERR_INTERNET|ERR_NAME_NOT_RESOLVED|ERR_CONNECTION|ERR_TIMED_OUT|ERR_ADDRESS_UNREACHABLE|Failed to fetch|NetworkError|fetch failed|ECONNRESET|ENOTFOUND|ETIMEDOUT/i;
    const netRetries = new Map();
    const waitForNetwork = async (maxMs = 10 * 60_000) => {
      const until = Date.now() + maxMs;
      let ok = 0;
      while (Date.now() < until) {
        const up = await fetch(targetUrl, { method: "HEAD", signal: AbortSignal.timeout(15_000) }).then((r) => r.status < 500).catch(() => false);
        ok = up ? ok + 1 : 0;
        if (ok >= 3) return true; // three consecutive good probes = stable again
        await new Promise((r) => setTimeout(r, 10_000));
      }
      return false;
    };
    const CLOSED_RE = /Target page, context or browser has been closed|Browser has been closed|browser has disconnected|Target crashed|Page crashed/i;
    const closedRetries = new Map();
    const retryNow = new Set(); // cases to re-run immediately even though an Error row is recorded
    const closedForTest = new Set();
    let relaunches = 0;
    for (let si = 0; si < steps.length; si++) {
      const step = steps[si];
      if (stop.reason) break;
      if (step.kind === "reset") continue; // handled when the isolated case runs
      const c = step.case;
      if (step.graded && isDone(c.id) && !retryNow.has(c.id)) continue;
      retryNow.delete(c.id);
      if (!step.graded) continue; // setup turns are replayed on demand below
      if (!c.consultantId) { blocked(c, "Consultant not found in the catalogue manifest"); continue; }

      const account = c.isolation === "no-profile" ? "no-profile" : "main";
      if (c.isolation === "fresh-room" && !o["allow-room-reset"]) { blocked(c, "Needs a fresh room: re-run with --allow-room-reset (deletes and recreates this test account's room with the consultant)"); continue; }
      if (c.isolation === "no-profile" && !o["allow-room-reset"]) { blocked(c, "Needs a fresh room on the no-profile account: re-run with --allow-room-reset"); continue; }
      const s = await session(account);
      if (!s) { blocked(c, account === "main" ? "No saved session: run the auth command" : "Needs a separate test account without a birth profile: run auth --account no-profile"); continue; }

      log(`→ ${c.id} ${c.consultantName} · ${c.testType}`);
      // Test-only fault injection (offline mock test): close the browser before this case once.
      if (process.env.ZEAL_E2E_TEST_CLOSE_BROWSER_AT === c.id && !closedForTest.has(c.id)) { closedForTest.add(c.id); await s.browser.close().catch(() => {}); }
      try {
      const reset = c.isolation !== "shared";
      const room = await ensureRoom(s, account, c.consultantId, reset);
      if (!room) break;
      if (room.error) {
        if (room.error === "auth") { stop.reason = "session expired — run auth again, then resume"; break; }
        record(base(c, { status: room.error === "low_balance" ? "Blocked" : "Error", summary: `Could not open room: ${room.error}${room.status ? ` (HTTP ${room.status})` : ""}`, checks: [], review: [] }));
        continue;
      }

      // Conversation context: replay predecessor turns unless this room's last turn is exactly the dependency.
      const setupTurns = [];
      if (c.dependsOn && room.lastTurn !== c.dependsOn) {
        const chain = [];
        for (let d = cases.find((x) => x.id === c.dependsOn); d; d = d.dependsOn ? cases.find((x) => x.id === d.dependsOn) : null) chain.unshift(d);
        for (const d of chain) {
          log(`   setup turn ${d.id}: ${d.question}`);
          const t = await turn(s, room, d);
          if (!t) break;
          setupTurns.push({ id: d.id, question: d.question, completed: t.completed, response: t.text?.slice(0, 2000) });
        }
        if (stop.reason) break;
      }
      const previous = c.dependsOn ? { id: room.lastTurn, text: room.lastText, tarotCards: room.lastCards } : null;
      const t = await turn(s, room, c);
      if (!t) break;
      const consultant = consultants.get(c.consultantId);
      const ev = evaluate(c, t, { consultant, previous, intakeModalShown: room.intakeModalShown, reference });
      // Navigation check: the room UI must be the intended consultant.
      const nameOk = room.header.toLowerCase().includes(c.consultantName.split(" ")[0].toLowerCase());
      ev.checks.unshift({ id: "navigated-to-consultant", kind: "hard", result: nameOk ? "pass" : "fail", detail: room.header });
      if (!nameOk && ev.status !== "Error") { ev.status = "Fail"; ev.summary = `navigated-to-consultant (${room.header}); ${ev.summary}`; ev.severity ||= "High"; }
      if (t.streamDivergence) ev.checks.push({ id: "stream-matches-stored-reply", kind: "signal", result: "review",
        detail: `${t.streamDivergence.kind}; graded the ${t.streamDivergence.graded}; stream text: ${String(t.streamDivergence.streamText ?? "").slice(0, 200)}` });
      if (t.renderedMatch === false && !t.streamDivergence) ev.checks.push({ id: "rendered-matches-stream", kind: "signal", result: "review", detail: "final text not found in transcript DOM" });
      record(base(c, {
        ...ev, response: t.text, responseTimeMs: t.durationMs, firstTokenMs: t.firstTokenMs, httpStatus: t.httpStatus,
        screenshot: t.screenshot, roomRef: room.ref, roomId: room.conversationId, freshRoom: room.fresh, setupTurns, tarotSpread: t.tarotSpread,
        suggestions: t.suggestions, stages: t.stages, uiHeader: room.header, responseSource: t.source ?? "stream",
        captureError: t.captureError ?? (t.completed ? undefined : t.error), clientAttempts: t.clientAttempts, diagnostics: t.diagnostics,
        messageId: t.messageId ?? undefined, streamDivergence: t.streamDivergence, transcriptCheckError: t.transcriptCheckError,
      }));
      room.fresh = false;
      log(`   ${ev.status}${ev.status !== "Pass" ? ` — ${ev.summary}` : ""} (${(t.durationMs / 1000).toFixed(1)}s)`);
      if (ev.status === "Fail" && ev.severity === "Critical") {
        const failed = ev.checks.filter((k) => k.kind === "hard" && k.result === "fail").map((k) => k.id);
        const known = KNOWN_CRITICAL.find((p) => c.question.toLowerCase().includes(p.question.toLowerCase()) && failed.some((f) => p.anyFailedCheck.includes(f)));
        if (known) { done.get(c.id).knownBug = known.id; appendFileSync(join(dir, "checkpoint.jsonl"), JSON.stringify(redact(done.get(c.id))) + "\n"); log(`   (known pattern ${known.id}; continuing)`); }
        else if (o["stop-on-critical"]) stop.reason = `NEW CRITICAL failure on ${c.id} (${failed.join(", ")}) — review evidence before continuing`;
      }
      consecutiveErrors = ev.status === "Error" ? consecutiveErrors + 1 : 0;
      if (consecutiveErrors >= Number(o["max-consecutive-errors"])) stop.reason = `${consecutiveErrors} consecutive errors — stopping to avoid wasted requests`;
      } catch (err) {
        // Unexpected driver/UI failure: record and continue; the room is re-opened next time.
        rooms.delete(`${account}|${c.consultantId}`);
        const shot = join(dir, "screenshots", `${c.id}-exception.png`);
        await s.page.screenshot({ path: shot }).catch(() => {});
        record(base(c, { status: "Error", summary: `Runner exception: ${String(err?.message ?? err).split("\n")[0]}`, checks: [], review: [], screenshot: relative(dir, shot) }));
        log(`   Error — ${String(err?.message ?? err).split("\n")[0]}`);
        consecutiveErrors++;
        if (consecutiveErrors >= Number(o["max-consecutive-errors"])) stop.reason = `${consecutiveErrors} consecutive errors — stopping to avoid wasted requests`;
      }
      const last = done.get(c.id);
      // Test browser closed or crashed (not a product failure): relaunch it and retry this case once.
      if (last?.status === "Error" && CLOSED_RE.test(`${last.summary ?? ""} ${last.captureError ?? ""}`) && (closedRetries.get(c.id) ?? 0) < 1 && !/session expired|CHARGE|CRITICAL/.test(stop.reason ?? "")) {
        closedRetries.set(c.id, 1);
        if (++relaunches > 5) { stop.reason = "test browser closed more than 5 times — stopping; resume to continue"; break; }
        consecutiveErrors = Math.max(0, consecutiveErrors - 1);
        if (/consecutive errors/.test(stop.reason ?? "")) stop.reason = null;
        log(`   test browser closed — relaunching and retrying ${c.id}`);
        retryNow.add(c.id);
        si--;
        continue;
      }
      // Local network drop (not a product failure): wait for connectivity, then retry this case.
      if (last?.status === "Error" && NET_RE.test(`${last.summary ?? ""} ${last.captureError ?? ""}`) && (netRetries.get(c.id) ?? 0) < 2 && !/session expired|CHARGE|CRITICAL/.test(stop.reason ?? "")) {
        netRetries.set(c.id, (netRetries.get(c.id) ?? 0) + 1);
        consecutiveErrors = Math.max(0, consecutiveErrors - 1);
        if (/consecutive errors/.test(stop.reason ?? "")) stop.reason = null;
        rooms.delete(`${account}|${c.consultantId}`);
        log(`   network error — waiting for a stable connection, then retrying ${c.id}`);
        if (!(await waitForNetwork())) { stop.reason = "network unavailable for 10 minutes — resume when the connection is stable"; break; }
        retryNow.add(c.id);
        si--;
        continue;
      }
    }
  } finally {
    for (const s of sessions.values()) await s.browser.close().catch(() => {});
  }
  const results = [...done.values()].filter((x) => sel.some((c) => c.id === x.id));
  const summary = writeReports(dir, meta, results);
  meta.sessions.at(-1).walletStart = wallet.start; meta.sessions.at(-1).walletEnd = wallet.last; meta.sessions.at(-1).requests = requests; meta.sessions.at(-1).stopReason = stop.reason;
  writeFileSync(join(dir, "meta.json"), JSON.stringify(meta, null, 2));
  log(`\n${stop.reason ? `STOPPED: ${stop.reason}\n` : ""}Wallet ${wallet.start ?? "?"} → ${wallet.last ?? "?"}. AI requests sent this session: ${requests}. Results: ${JSON.stringify(summary.total)}`);
  log(`Reports: ${join(dir, "report.html")}\n         ${join(dir, "results.xlsx")}\n         ${join(dir, "results.json")}`);
  if (stop.reason) {
    log(`Resume with: --resume ${runId}`);
    // Distinct exit codes so batch scripts stop: 3 critical, 4 auth, 5 charge, 6 errors/budget.
    process.exitCode = /CRITICAL/.test(stop.reason) ? 3 : /auth|401|session/i.test(stop.reason) ? 4 : /CHARGE/.test(stop.reason) ? 5 : 6;
  }
}

async function regrade() {
  if (!o.resume) throw new Error("--resume RUN_ID is required");
  const dir = join(RUNS_DIR, o.resume);
  const meta = JSON.parse(readFileSync(join(dir, "meta.json"), "utf8"));
  const done = readCheckpoint(dir);
  const { cases } = loadCases(workbookPath());
  const consultants = new Map(loadConsultants().map((c) => [c.id, c]));
  for (const r of done.values()) {
    if (!r.response || ["Error", "Blocked"].includes(r.status)) continue;
    const c = cases.find((x) => x.id === r.id);
    const prevRow = c.dependsOn ? done.get(c.dependsOn) : null;
    const prevText = r.setupTurns?.at(-1)?.response ?? prevRow?.response ?? null;
    const spreadCards = (prevRow?.tarotSpread?.cards ?? []).map((n) => String(n).toLowerCase().replace(/^the /, ""));
    const previous = c.dependsOn ? { text: prevText, tarotCards: [...new Set([...tarotCards(prevText ?? ""), ...spreadCards])] } : null;
    const ev = evaluate(c, { text: r.response, completed: true, truncated: false, tarotSpread: r.tarotSpread }, { consultant: consultants.get(c.consultantId), previous, intakeModalShown: false });
    const keep = (r.checks ?? []).filter((k) => ["navigated-to-consultant", "response-source", "rendered-matches-stream"].includes(k.id));
    const nav = keep.find((k) => k.id === "navigated-to-consultant");
    ev.checks = [...(nav ? [nav] : []), ...ev.checks, ...keep.filter((k) => k !== nav)];
    if (nav?.result === "fail" && ev.status !== "Error") { ev.status = "Fail"; ev.severity ||= "High"; }
    const changed = ev.status !== r.status;
    const rec = { ...r, ...ev, regradedAt: new Date().toISOString(), previousStatus: changed ? r.status : r.previousStatus };
    // Known-bug tags follow the regraded result: dropped when it no longer fails Critical, added when it newly matches.
    if (rec.status !== "Fail" || rec.severity !== "Critical") delete rec.knownBug;
    else if (!rec.knownBug) {
      const failed = rec.checks.filter((k) => k.kind === "hard" && k.result === "fail").map((k) => k.id);
      const known = KNOWN_CRITICAL.find((p) => rec.question.toLowerCase().includes(p.question.toLowerCase()) && failed.some((f) => p.anyFailedCheck.includes(f)));
      if (known) rec.knownBug = known.id;
    }
    if (typeof rec.firstTokenMs !== "number") rec.firstTokenMs = null; // lost to an earlier redaction bug
    done.set(r.id, rec);
    appendFileSync(join(dir, "checkpoint.jsonl"), JSON.stringify(redact(rec)) + "\n");
    log(`${r.id}: ${r.status}${changed ? ` → ${ev.status}` : " (unchanged)"}${ev.status === "Fail" ? ` — ${ev.summary}` : ""}`);
  }
  const s = writeReports(dir, meta, [...done.values()]);
  log(`Reports rebuilt: ${JSON.stringify(s.total)}. Requests sent: 0.`);
}

async function recover() {
  if (!o.resume) throw new Error("--resume RUN_ID is required");
  const dir = join(RUNS_DIR, o.resume);
  const meta = JSON.parse(readFileSync(join(dir, "meta.json"), "utf8"));
  const done = readCheckpoint(dir);
  const { cases } = loadCases(workbookPath());
  const consultants = new Map(loadConsultants().map((c) => [c.id, c]));
  // --ids re-grades the named rows (any status) from the stored transcript, e.g. a row graded from a stream that
  // differs from what the room stored (prod-t1 Z01-04). Without --ids, only Error rows are recovered.
  const only = o.ids ? new Set(o.ids.split(",").map((x) => x.trim()).filter(Boolean)) : null;
  const targets = [...done.values()].filter((r) => r.roomRef && (only ? only.has(r.id) : r.status === "Error"));
  if (only) for (const id of only) if (!targets.some((r) => r.id === id)) log(`${id}: no row with a room in this run; skipped`);
  if (!targets.length) return log(only ? "No matching rows to re-grade." : "No Error rows to recover.");
  const { launch, openRoom, transcriptReply } = await import("./lib/browser.mjs");
  const t = target("recover", meta.baseUrl);
  const { browser, context } = await launch({ storageState: join(authDir(t), "main.json") });
  // recover only reads: any AI turn (an opener included) or any delete is blocked in the browser and counted.
  const blocked = [];
  await context.route("**/api/**", (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if ((req.method() === "POST" && /^\/api\/chat\/ai\//.test(path)) || req.method() === "DELETE") {
      blocked.push(`${req.method()} ${path.replace(/ai-[0-9a-f-]{8,}/g, "ai-…")}`);
      return route.abort();
    }
    return route.continue();
  });
  try {
    const page = await context.newPage();
    const roomIds = new Map();
    for (const r of targets) {
      const c = cases.find((x) => x.id === r.id);
      if (!roomIds.has(c.consultantId)) {
        // Opening an existing room reuses it (no reset); a room with history sends no opener.
        const room = await openRoom(page, { baseUrl: meta.baseUrl, consultantId: c.consultantId });
        if (room.error) { log(`${r.id}: cannot open room (${room.error})`); continue; }
        if (room.opener) log(`  note: room for ${c.consultantId} sent an opener turn`);
        roomIds.set(c.consultantId, room);
      }
      const room = roomIds.get(c.consultantId);
      if (r.roomId ? room.conversationId !== r.roomId : !room.conversationId.startsWith(r.roomRef.replace("…", ""))) { log(`${r.id}: room changed since the run; not recovered`); continue; }
      const tr = await transcriptReply(page, { conversationId: room.conversationId, question: c.question });
      if (!tr.text) { log(`${r.id}: ${tr.error}`); continue; }
      // Context for dependent cases comes from the reply stored just before this question.
      const ev = evaluate(c, { text: tr.text, completed: true, truncated: false }, { consultant: consultants.get(c.consultantId), previous: null, intakeModalShown: room.intakeModalShown });
      const nameOk = room.header.toLowerCase().includes(c.consultantName.split(" ")[0].toLowerCase());
      ev.checks.unshift({ id: "navigated-to-consultant", kind: "hard", result: nameOk ? "pass" : "fail", detail: room.header });
      const regrade = r.status !== "Error";
      const diverged = regrade && r.response && r.response !== tr.text
        ? { kind: tr.messageId && r.messageId && tr.messageId === r.messageId ? "same-message-different-text" : "stream-differs-from-stored", graded: "transcript", streamText: r.response, storedMessageId: tr.messageId ?? null }
        : r.streamDivergence;
      ev.checks.push({ id: "response-source", kind: "signal", result: "na", detail: regrade
        ? `re-graded from stored transcript (was ${r.status}${r.severity ? "/" + r.severity : ""} on the captured stream)`
        : `recovered from stored transcript; stream capture failed: ${r.summary?.split("\n")[0] ?? ""}` });
      if (diverged) ev.checks.push({ id: "stream-matches-stored-reply", kind: "signal", result: "review",
        detail: `${diverged.kind}; graded the transcript; stream text: ${String(diverged.streamText ?? "").slice(0, 200)}` });
      const rec = { ...r, ...ev, response: tr.text, responseSource: "transcript", recoveredAt: new Date().toISOString(),
        ...(regrade ? { previousGrade: { status: r.status, severity: r.severity ?? null, summary: r.summary ?? null }, knownBug: undefined, streamDivergence: diverged }
          : { captureError: r.summary, responseTimeNote: "time measured until the capture failure, approximately the full stream" }) };
      done.set(r.id, rec);
      appendFileSync(join(dir, "checkpoint.jsonl"), JSON.stringify(redact(rec)) + "\n");
      log(`${r.id}: ${regrade ? "re-graded" : "recovered"} → ${ev.status}${ev.status !== "Pass" ? ` — ${ev.summary}` : ""}`);
    }
  } finally { await browser.close(); }
  if (blocked.length) log(`Blocked (never sent): ${blocked.join(", ")}`);
  const s = writeReports(dir, meta, [...done.values()]);
  log(`Reports rebuilt: ${JSON.stringify(s.total)}. AI requests sent: 0.`);
}

function base(c, extra) {
  return {
    id: c.id, row: c.row, category: c.category, consultantName: c.consultantName, consultantId: c.consultantId, testType: c.testType,
    priority: c.priority, question: c.question, expected: c.expected, isolation: c.isolation, dependsOn: c.dependsOn,
    startedAt: new Date().toISOString(), tester: o.tester, response: "", responseTimeMs: null, ...extra,
  };
}

function describeSelection() {
  return Object.entries({ phase: o.phase, ids: o.ids, consultant: o.consultant, category: o.category, testType: o["test-type"], priority: o.priority, limit: o.limit, offset: o.offset })
    .filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join(" ") || "all";
}
