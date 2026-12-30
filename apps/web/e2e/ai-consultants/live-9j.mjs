// Guarded production check of 9j-v1 ("9j-live-v1"). PRIVATE framework file: never commit.
// Existing test account only ("main" session, consented fictional profile already saved). Rooms are reset only within
// that account. Never prints credentials, never edits the profile, never fills a form.
//
//   node live-9j.mjs plan                                   offline: prints the pinned plan; sends nothing
//   node live-9j.mjs run --phase A --approve <fingerprint>  arm A: persona scope NOT set (after the code deploy)
//   node live-9j.mjs run --phase B --approve <fingerprint> --scope-is-set
//                                                           arm B: AI_CHAT_PERSONA_TEST_SCOPE set for this account
//
// Each phase: 21 cases, one reset room each (opener + question). Hard cap 42 browser requests per phase (84 total),
// app retries included; 15 s between turns; no retries by this script; stop on the first unexpected result.
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = "https://zealer.co.in";
const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const command = args[0] ?? "plan";

const { prepareLive9j } = await import(new URL("../../../chat-worker/evaluation/persona-ab/live-9j.mjs", import.meta.url).href);
const { plan } = await prepareLive9j();
const log = (...lines) => process.stdout.write(lines.join(" ") + "\n");

if (command === "plan") {
  log(`contract ${plan.contract}  plan ${plan.planFingerprint}`);
  log(`requests ${plan.requests} (21 openers + 21 questions per phase × 2 phases); model calls expected ${plan.modelCalls}`);
  log(`largest offline prompt ${plan.maxPromptBytes} bytes; cost cap US$${plan.limits.costCapUsd} (worst case US$${plan.worstCaseUsd})`);
  for (const item of plan.cases) log(`  ${item.consultant.padEnd(18)} ${item.id.padEnd(14)} [${item.locale}] ${item.question}`);
  process.exit(0);
}

if (command !== "run") { log("usage: plan | run --phase A|B --approve <plan fingerprint> [--scope-is-set]"); process.exit(2); }
const phase = flag("--phase");
if (!["A", "B"].includes(phase)) { log("--phase A or B is required"); process.exit(2); }
if (flag("--approve") !== plan.planFingerprint) { log("--approve must equal the pinned plan fingerprint; nothing sent"); process.exit(2); }
if (phase === "B" && !args.includes("--scope-is-set")) { log("phase B needs --scope-is-set (the owner set the secret); nothing sent"); process.exit(2); }
if (phase === "A" && args.includes("--scope-is-set")) { log("phase A must run with the scope NOT set; nothing sent"); process.exit(2); }

const { launch, openRoom, sendTurn, checkAuth } = await import("./lib/browser.mjs");
const { resolveTarget, authDirFor } = await import("./lib/target.mjs");
const { redact } = await import("./lib/redact.mjs");
const t = resolveTarget({ base: BASE, allowProduction: true, command: "run" });
const state = join(authDirFor(t, join(HERE, ".auth"), process.env.ZEAL_E2E_AUTH_DIR), "main.json");
if (!existsSync(state)) { log("No saved session: the owner must run auth first."); process.exit(2); }
const OUT = join(HERE, "runs", "9j-live", "phase-" + phase);
mkdirSync(join(OUT, "screenshots"), { recursive: true });
const MAX = 42;
let requests = 0, last = 0, walletStart = null;
const results = [];
const pace = async () => { const wait = last + plan.limits.paceMs - Date.now(); if (wait > 0) await new Promise((r) => setTimeout(r, wait)); last = Date.now(); };
const { browser, context } = await launch({ storageState: state });
const page = await context.newPage();
page.setDefaultTimeout(60_000);
let stopped = null;
try {
  if ((await checkAuth(page, BASE)) !== 200) throw new Error("session not valid: the owner must run auth again");
  for (const item of plan.cases) {
    if (requests + 2 > MAX) throw new Error("request cap reached");
    await pace();
    const room = await openRoom(page, { baseUrl: BASE, consultantId: item.consultant, reset: true });
    if (room.error) throw new Error(`${item.id}: room error ${room.error}`);
    if (room.rate > 0) throw new Error(`charge risk: ${item.consultant} rate ${room.rate}`);
    walletStart ??= room.balance;
    if (room.balance < walletStart) throw new Error(`wallet fell ${walletStart} -> ${room.balance}`);
    if (room.intakeModalShown) throw new Error(`${item.id}: birth-details form opened (unexpected for this case)`);
    requests += 1; // opener turn (answered locally offline; counted in case it reaches the model)
    await pace();
    const reply = await sendTurn(page, { question: item.question, screenshotPath: join(OUT, "screenshots", `${item.id}.png`) });
    requests += Math.max(1, reply.clientAttempts ?? 1);
    const row = { consultant: item.consultant, case: item.id, locale: item.locale, phase, httpStatus: reply.httpStatus,
      completed: reply.completed, clientAttempts: reply.clientAttempts, chart: Boolean(reply.kundaliEvent),
      tarotDraw: Boolean(reply.tarotSpread), firstTokenMs: reply.firstTokenMs, durationMs: reply.durationMs, text: reply.text };
    results.push(row);
    log(`${phase} ${item.id} [${reply.httpStatus} ${reply.completed ? "ok" : "FAIL"}${row.chart ? " CHART" : ""}${row.tarotDraw ? " DRAW" : ""} ${reply.durationMs}ms]`,
      redact(String(reply.text ?? "").slice(0, 100)));
    if (reply.httpStatus === 401) throw new Error("session expired mid-run");
    if (reply.httpStatus !== 200 || !reply.completed) throw new Error(`${item.id}: turn did not complete`);
    if (row.chart || row.tarotDraw) throw new Error(`${item.id}: unexpected chart or Tarot draw`);
    if (requests > MAX) throw new Error("request cap exceeded (app retries)");
  }
} catch (error) {
  stopped = error.message;
  log("STOPPED:", redact(stopped));
} finally {
  writeFileSync(join(OUT, "results.json"), JSON.stringify({ at: new Date().toISOString(), contract: plan.contract,
    planFingerprint: plan.planFingerprint, phase, requests, max: MAX, walletStart, stopped, results }, null, 1));
  log(`requests used: ${requests} of ${MAX}; results in runs/9j-live/phase-${phase}/ (private)`);
  await browser.close();
}
process.exit(stopped ? 1 : 0);
