// Baseline-first A/B: today's production worker (A) vs the same worker with AI_CHART_NARRATION="consultation-v1" (B),
// on unseen synthetic conversations in the one room chart egress allows (Priya; migration 011 and privateKundaliEnabled). Both arms are the real handler in the worker fixture; every model
// request passes guard.call (model pin, grant, budget, egress scan for birth identifiers). Fictional profile only.
//   node poc/evidence-compose/ab-consult.mjs                 dry run (mock transport, no network)
//   node --env-file=.env.live-test poc/evidence-compose/ab-consult.mjs --live --grant <file outside the repo>
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { bundleWorker, fixture, mockWire, offline } from "../../evaluation/worker-fixture.mjs";
import { loadCatalog } from "../../evaluation/catalog.mjs";
import { productionVars, productionModel } from "../../evaluation/production-env.mjs";
import { PRICE, createGuard, grantProblems, sha256 } from "./guard.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../..");
const args = process.argv.slice(2);
const live = args.includes("--live");
const out = join(here, "results-poc1");
const dataFile = args.includes("--data") ? args[args.indexOf("--data") + 1] : "holdout-v2.json";
const datasetText = readFileSync(join(here, dataFile), "utf8");
const IDS = (args.includes("--only") ? args[args.indexOf("--only") + 1]
  : dataFile === "holdout-v2.json" ? "H16,H21,H26" : JSON.parse(datasetText).conversations.map((c) => c.id).join(",")).split(",");
const conversations = JSON.parse(datasetText).conversations.filter((c) => IDS.includes(c.id));
const SRC = readdirSync(join(root, "src"), { recursive: true }).map((f) => join("src", String(f))).filter((f) => /\.(ts|json)$/u.test(f)).sort();
const fingerprint = sha256({ dataset: sha256(datasetText), runner: ["ab-consult.mjs", "guard.mjs", "transport-rest.mjs"].map((f) => sha256(readFileSync(join(here, f), "utf8"))),
  src: SRC.map((f) => [f, sha256(readFileSync(join(root, f), "utf8"))]), catalog: sha256(loadCatalog()) });
const tag = (live ? "live" : "dry") + "-ab-consult" + (args.includes("--tag") ? "-" + args[args.indexOf("--tag") + 1] : "");

let grant = null, transport;
if (live) {
  const grantPath = args.includes("--grant") ? args[args.indexOf("--grant") + 1] : null;
  try { grant = JSON.parse(readFileSync(grantPath, "utf8")); } catch { grant = null; }
  const problems = grantProblems(grant, { datasetFingerprint: fingerprint, conversationIds: conversations.map((c) => c.id) });
  if (grantPath && resolve(grantPath).startsWith(resolve(root, "../..") + sep)) problems.push("grant file is inside the repository");
  const files = readdirSync(out).filter((f) => /^live-.*\.json$/u.test(f));
  const recorded = files.reduce((n, f) => n + (JSON.parse(readFileSync(join(out, f), "utf8")).summary?.spend?.upperBoundUsd ?? 0), 0);
  if (grant && recorded > (grant.priorSpendUsd ?? 0) + 1e-9) problems.push(`priorSpendUsd below recorded ${recorded.toFixed(5)}`);
  if (existsSync(join(out, tag + ".json"))) problems.push(tag + ".json exists");
  if (problems.length) { console.error("Live run refused: " + problems.join(", ") + "\nfingerprint: " + fingerprint); process.exit(2); }
  transport = (await import("./transport-rest.mjs")).restTransport();
} else {
  transport = async () => ({ body: new Response(mockWire.reply("Scripted consultant reply. It has two sentences and enough length to pass the reply length checks.")).body,
    usage: Promise.resolve(null), firstByteMs: 0 });
}
if (args.includes("--fingerprint")) { console.log(fingerprint); process.exit(0); }
if (productionModel() !== PRICE.model) throw new Error("model differs from priced model");

const consultants = loadCatalog().manifest.consultants;
// The fictional POC-1 profile.
const profile = { revision: 2, mirror_reconciled: 1, mirrored_revision: 2, consultant_consent: 1, name: "Rahul Fictional",
  dob: "2000-08-15", tob: "10:30", pob: "Delhi, India", latitude: 28.6139, longitude: 77.209, timezone: "Asia/Kolkata" };
const privateValues = [profile.name, "Rahul", profile.dob, "15/08/2000", "15-08-2000", "15.08.2000", "15 August 2000", "August 15, 2000",
  "15 Aug 2000", profile.tob, "10.30", profile.pob, "Delhi", "28.6139", "77.209"];
const owner = "00000000-0000-4000-8000-000000000001";
const guard = createGuard({ grant, transport, privateValues, dryRun: !live });
const { worker, ChatRoom } = await bundleWorker();
const records = [];

await offline(async (advance) => {
  for (const conv of conversations) {
    const consent = conv.consent !== false;
    const arms = {};
    for (const name of ["A", "B"]) {
      const state = { pending: null };
      const f = await fixture(worker, consultants, { roomClass: ChatRoom, model: PRICE.model, serviceMirror: true, idempotency: true,
        vars: productionVars(name === "B" ? { AI_CHART_NARRATION: "consultation-v1" } : {}),
        profile: { ...profile, consultant_consent: consent ? 1 : 0 },
        binding: async (m, params) => {
          const r = await guard.call(name, state.pending.key, m, params);
          const context = params.messages.find(({ content }) => typeof content === "string" && content.startsWith("READ-ONLY CONTEXT DATA"));
          state.pending.chartSent = context ? JSON.parse(context.content.slice("READ-ONLY CONTEXT DATA\n".length)).verifiedChart ?? null : null;
          state.pending.requestBytes = Buffer.byteLength(JSON.stringify(params.messages));
          if (r.blocked) { state.pending.blocked = r.blocked; return new Response(mockWire.reply("[blocked by egress guard]")).body; }
          state.pending.call = r;
          return r.body;
        } });
      if (name === "B") {
        // Synthetic approval and this room's consent receipts (D1 and D9) for the fictional profile, as the release audit does.
        const db = new DatabaseSync(":memory:");
        db.exec(readFileSync(join(root, "migrations/011_chart_egress_policy.sql"), "utf8"));
        const now = Date.now(), until = now + 3 * 86_400_000;
        db.prepare("INSERT INTO chart_egress_approval VALUES (?, ?, 'cfBinding', ?, NULL)").run("synthetic-policy", PRICE.model, until);
        for (const division of [1, 9]) db.prepare("INSERT INTO chart_egress_consent VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)")
          .run("synthetic-consent-" + division, owner, conv.room, f.roomFor(conv.room), profile.revision, division, "synthetic-policy", now - 1000, until);
        const saved = f.env.DB.prepare.bind(f.env.DB);
        f.env.DB.prepare = (query) => query.includes("FROM chart_egress_consent c") ? {
          bind: (...values) => ({ first: async () => db.prepare(query).get(...values) ?? null }),
        } : saved(query);
      }
      arms[name] = { f, state };
    }
    for (const [k, t] of conv.turns.entries()) {
      const key = `${conv.id}/${k + 1}`;
      for (let n = 0; n < 3; n++) advance();
      const turn = { key, conv: conv.id, room: conv.room, turn: k + 1, text: t.text };
      for (const name of ["A", "B"]) {
        const { f, state } = arms[name];
        await f.refreshAuth();
        state.pending = { key };
        const t0 = performance.now();
        const reply = await f.chat(conv.room, t.text);
        const ms = performance.now() - t0;
        const text = reply.text ?? "";
        if (state.pending.call) state.pending.call.finish(text, await state.pending.call.usage);
        const p = state.pending;
        turn[name] = { text, ms: Math.round(ms), source: reply.source, route: p.call ? "model" : p.blocked ? "blocked" : "local",
          chartSent: p.chartSent ?? null, requestBytes: p.requestBytes ?? null, blocked: p.blocked };
      }
      // B fell back when it sent chart facts but served the local template.
      turn.B.chartFallback = Boolean(turn.B.chartSent) && turn.B.source === "local";
      records.push(turn);
      console.error(`${key} A:${turn.A.route}/${turn.A.source} B:${turn.B.route}/${turn.B.source}${turn.B.chartSent ? " +chart" : ""}${turn.B.chartFallback ? " FALLBACK" : ""}`);
    }
  }
});

const q = (xs, p) => { const s = xs.filter((x) => x != null).sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : null; };
const arm = (a) => {
  const sent = guard.ledger.filter((l) => l.arm === a && l.status === "sent");
  return { calls: sent.length, blocked: guard.ledger.filter((l) => l.arm === a && l.status === "blocked").length,
    usd: +sent.reduce((n, l) => n + (l.usd ?? 0), 0).toFixed(5), maxRequestBytes: q(records.map((r) => r[a].requestBytes), 1),
    replyMs: { p50: q(records.map((r) => r[a].ms), 0.5), p95: q(records.map((r) => r[a].ms), 0.95) },
    firstByteMs: { p50: q(sent.map((l) => l.firstByteMs), 0.5), p95: q(sent.map((l) => l.firstByteMs), 0.95) } };
};
const chartTurns = records.filter((r) => r.B.chartSent);
const summary = { mode: live ? "live" : "dry", fingerprint, model: PRICE.model, conversations: IDS, turns: records.length,
  chartTurns: chartTurns.map((r) => r.key), chartFallbacks: chartTurns.filter((r) => r.B.chartFallback).map((r) => r.key),
  A: arm("A"), B: arm("B"), spend: guard.spent() };
mkdirSync(out, { recursive: true });
writeFileSync(join(out, tag + ".json"), JSON.stringify({ summary, ledger: guard.ledger, records }, null, 1));
console.log(JSON.stringify(summary, null, 1));
