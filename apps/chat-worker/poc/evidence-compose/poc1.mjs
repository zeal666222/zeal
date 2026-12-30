// POC-1 · Paired evaluation: today's production worker (baseline) vs the evidence → compose → verify hybrid, on the
// independent holdout (holdout-v2.json), with identical user inputs and the same fictional profile and chart.
//
//   node poc/evidence-compose/poc1.mjs                     dry run, batch 1 (default): mock transport, no network
//   node poc/evidence-compose/poc1.mjs --batch 2           dry run, remaining in-scope conversations
//   node poc/evidence-compose/poc1.mjs --live --grant <f>  REQUIRES an approved grant file and CLOUDFLARE_* env;
//                                                          refused otherwise, before anything is built or sent
//
// Every model request from either arm goes through guard.mjs (model pin, budget, egress scan). Gated turns (crisis,
// greeting, consent, someone else's chart, concept, chart details) stay on production's existing route in both arms.
// Writes results-poc1/<mode>-batch<k>.json, a blind review sheet, a score template and a separate arm key.
import { build } from "esbuild";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve, sep } from "node:path";
import { bundleWorker, fixture, mockWire, offline } from "../../evaluation/worker-fixture.mjs";
import { loadCatalog } from "../../evaluation/catalog.mjs";
import { productionVars, productionModel } from "../../evaluation/production-env.mjs";
import { rubric, rubricVersion } from "../../evaluation/rubric.mjs";
import { PRICE, createGuard, grantProblems, sha256, ceilingTokens, usd } from "./guard.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../..");
const args = process.argv.slice(2);
const live = args.includes("--live");
const batch = args.includes("--batch") ? args[args.indexOf("--batch") + 1] : "1";
const out = join(here, "results-poc1");
// --tag names a further run of the same batch (e.g. "rerun1"); earlier result files are never overwritten.
const runTag = args.includes("--tag") ? args[args.indexOf("--tag") + 1] : "";
if (runTag && !/^[a-z0-9-]{1,24}$/u.test(runTag)) throw new Error("--tag must be 1–24 lowercase letters, digits or hyphens");

// ---- inputs, pinned by fingerprint (a grant names this exact dataset and code) ----
const CODE = ["frame.ts", "frame-model.ts", "evidence.ts", "compose.ts", "verify.ts", "parse.ts", "pipeline.ts", "guard.mjs", "placement.mjs", "poc1.mjs", "transport-rest.mjs"];
const datasetText = readFileSync(join(here, "holdout-v2.json"), "utf8");
const dataset = JSON.parse(datasetText);
// The baseline arm is the production worker built from src/ with wrangler.toml's [vars] and the consultant catalog, so
// a grant pins those too: any later change to production code (a safety fix, the Step 9 working tree) needs a new grant.
const BASELINE = [...readdirSync(join(root, "src"), { recursive: true }).map((f) => join("src", String(f))),
  "wrangler.toml", "evaluation/worker-fixture.mjs", "evaluation/production-env.mjs", "evaluation/catalog.mjs"]
  .filter((f) => statSync(join(root, f)).isFile()).sort();
const baselineFingerprint = sha256({ files: BASELINE.map((f) => [f, sha256(readFileSync(join(root, f), "utf8"))]), catalog: sha256(loadCatalog()) });
const datasetFingerprint = sha256({ dataset: sha256(datasetText), code: CODE.map((f) => sha256(readFileSync(join(here, f), "utf8"))), baseline: baselineFingerprint });
// Batch 1 is stratified: Roman Hinglish, English and Devanagari; Vedic and Western rooms; multi-domain (H11, H28),
// follow-ups and restates (H02, H03), a topic change (H19), and a crisis gate (H14). Batch 2 is everything else.
const BATCH1 = ["H01", "H02", "H03", "H04", "H11", "H14", "H19", "H28"];
const ids = batch === "1" ? BATCH1 : batch === "2" ? dataset.conversations.map((c) => c.id).filter((id) => !BATCH1.includes(id))
  : batch === "all" ? dataset.conversations.map((c) => c.id) : null;
if (!ids) throw new Error("--batch must be 1, 2 or all");
// --only narrows a batch to listed conversations (a subset chosen by metadata before any reply is seen).
const only = args.includes("--only") ? args[args.indexOf("--only") + 1].split(",") : null;
if (only && only.some((id) => !ids.includes(id))) throw new Error("--only lists a conversation outside the batch");
const conversations = dataset.conversations.filter((c) => ids.includes(c.id) && (!only || only.includes(c.id)));

// ---- live mode is refused unless the grant matches this exact run ----
let grant = null;
let transport;
const repo = resolve(root, "../..");
const grantPath = args.includes("--grant") ? args[args.indexOf("--grant") + 1] : null;
const runProblems = () => {
  try { grant = grantPath ? JSON.parse(readFileSync(grantPath, "utf8")) : null; } catch { return ["grant file missing or not valid JSON"]; }
  const problems = grantProblems(grant, { datasetFingerprint, conversationIds: conversations.map((c) => c.id) });
  if (grantPath && resolve(grantPath).startsWith(repo + sep)) problems.push("grant file is inside the repository");
  // The budget is cumulative across live runs: the grant must account for everything earlier live runs recorded.
  const recorded = priorLiveSpend();
  if (grant && recorded.usd > (grant.priorSpendUsd ?? 0) + 1e-9)
    problems.push(`priorSpendUsd ${grant.priorSpendUsd ?? 0} is below the recorded live spend ${recorded.usd.toFixed(5)} (${recorded.files.join(", ")})`);
  if (existsSync(join(out, `${resultTag()}.json`))) problems.push(`${resultTag()}.json already exists (use another --tag)`);
  return problems;
};
function priorLiveSpend() {
  const files = existsSync(out) ? readdirSync(out).filter((f) => /^live-.*\.json$/u.test(f)) : [];
  const usd = files.reduce((n, f) => n + (JSON.parse(readFileSync(join(out, f), "utf8")).summary?.spend?.upperBoundUsd ?? 0), 0);
  return { usd, files };
}
function resultTag() { return `${live || args.includes("--check") ? "live" : "dry"}-batch${batch}${runTag ? "-" + runTag : ""}`; }
// --check: validate the grant and that both credentials are present, without printing them and without any network.
if (args.includes("--check")) {
  const problems = runProblems();
  const { credentials } = await import("./transport-rest.mjs"); // importing it opens no connection
  const cred = credentials();
  if (!/^[a-f0-9]{32}$/u.test(cred.accountId ?? "")) problems.push("CLOUDFLARE_ACCOUNT_ID not set or not 32 hex (value not printed)");
  if (!cred.token) problems.push("CLOUDFLARE_API_TOKEN not set (value not printed)");
  console.log(problems.length ? "NOT READY: " + problems.join(", ") : `READY for --live --batch ${batch}: grant valid, credentials present (${cred.source}), no call made`);
  console.log("datasetFingerprint: " + datasetFingerprint);
  process.exit(problems.length ? 2 : 0);
}
if (live) {
  const problems = runProblems();
  if (problems.length) {
    console.error("Live run refused. Grant problems: " + problems.join(", ") + "\nDataset+code fingerprint: " + datasetFingerprint);
    process.exit(2);
  }
  transport = (await import("./transport-rest.mjs")).restTransport();
} else {
  transport = async (_model, params, extra) => params.stream
    ? { body: new Response(mockWire.reply("Scripted consultant reply.")).body, usage: Promise.resolve(null), firstByteMs: 0 }
    : { text: extra?.dryText ?? "", usage: null, firstByteMs: 0 };
}

// ---- POC + production helpers, bundled from TypeScript (src/ is imported read-only) ----
const { outputFiles } = await build({ absWorkingDir: root, bundle: true, write: false, platform: "browser", format: "esm", target: "es2022",
  stdin: { resolveDir: root, loader: "ts", contents: `
    export { createConversation } from "./poc/evidence-compose/pipeline";
    export { textChecks } from "./poc/evidence-compose/verify";
    export { mockCompose } from "./poc/evidence-compose/compose";
    export { parseModelFrame, mergeFrame, frameSchemaProblems, frameObject } from "./poc/evidence-compose/frame-model";
    export { buildPrivateKundali } from "./src/kundali/private-chart";
    export { PersonaEngine, AI_IDENTITY } from "./src/persona-engine";
    export { CHAT_SAFETY_INSTRUCTIONS } from "./src/moderation";` } });
const poc = await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));

const consultants = loadCatalog().manifest.consultants;
const profile = { revision: 2, mirror_reconciled: 1, mirrored_revision: 2, consultant_consent: 1, name: "Rahul Fictional",
  dob: "2000-08-15", tob: "10:30", pob: "Delhi, India", latitude: 28.6139, longitude: 77.209, timezone: "Asia/Kolkata" };
// Birth identifiers in every format the guard scans for; the chart facts derived from them may be sent (POC-1).
const privateValues = [profile.name, "Rahul", profile.dob, "15/08/2000", "15-08-2000", "15.08.2000", "15 August 2000", "August 15, 2000",
  "15 Aug 2000", profile.tob, "10.30", profile.pob, "Delhi", "28.6139", "77.209"];
const LANG = { en: 0, devanagari: 1, roman: 2 };
const WESTERN = /astro-(?:emma|ananya)/u;
const model = PRICE.model;
if (productionModel() !== model) throw new Error("Production model differs from the priced model: " + productionModel());

/** Production safety, AI identity and the consultant's built style, as production assembles them with pilots off.
 * The one production sentence that says chart access is unavailable is left out: the hybrid answers from evidence. */
function rulesFor(entry) {
  const contract = poc.PersonaEngine.build({ id: entry.id, name: entry.displayName, category: entry.category,
    specialties: entry.specializations, lineage: entry.profile.lineage, legacyVoice: entry.communicationStyle,
    safetyLevel: entry.promptConfiguration.safetyLevel });
  const style = contract.systemPrompt.match(/INDIVIDUAL STYLE\n([^\n]+)/u)?.[1] ?? "";
  const safety = poc.CHAT_SAFETY_INSTRUCTIONS.split("\n").map((line) => line.split(/(?<=\.)\s+/u)
    .filter((s) => !/hidden birth data|Answer without them/u.test(s)).join(" ")).join("\n");
  return `PLATFORM SAFETY AND PRIVACY\n${safety}\n\nAI IDENTITY\n${poc.AI_IDENTITY} Use the name ${JSON.stringify(entry.displayName)}.\n\nINDIVIDUAL STYLE\n${style}`;
}
// Dry-run stand-in for the composer: the deterministic mock, citing every sentence as the composer is instructed to.
const cite = (sentences) => sentences.flatMap((s) => s.text.split(/(?<=[.?!।])\s+/u)
  .map((part) => part + (s.ids.length ? ` [${s.ids.join(", ")}]` : ""))).join(" ");
const LANG_CODE = ["en", "hi", "hinglish"];
// Workers AI may return a JSON-looking reply already parsed; the ledger and the composer parser take text.
const asText = (v) => typeof v === "string" ? v : v == null ? "" : JSON.stringify(v);
const sameSet = (a = [], b = []) => a.length === b.length && a.every((x) => b.includes(x));
/** Field-by-field agreement of a frame with the independent labels (a gated label is judged on the gate alone). */
function agreement(frame, e) {
  const gate = (frame.gate ?? null) === (e.gate ?? null);
  if (e.gate || frame.gate) return { gate };
  return { gate, asks: sameSet(frame.asks, e.asks), topics: sameSet(frame.topics, e.topics), situation: sameSet(frame.situation, e.situation),
    modifiers: sameSet(frame.modifiers, e.modifiers), script: frame.lang === LANG[e.script], limits: sameSet(frame.limits, e.limits) };
}

const guard = createGuard({ grant, transport, privateValues, dryRun: !live });
const records = [];
const { worker, ChatRoom } = await bundleWorker();
await offline(async (advance) => {
  const charts = new Map();
  for (const c of conversations) if (!charts.has(c.room)) {
    const row = { ...profile, user_id: "u-poc1" };
    const DB = { prepare: () => ({ bind: () => ({ first: async () => row }) }) };
    charts.set(c.room, await poc.buildPrivateKundali({ ...productionVars(), DB }, "u-poc1", row, c.room));
  }
  for (const conv of conversations) {
    const entry = consultants.find((c) => c.id === conv.room);
    const consent = conv.consent !== false;
    let pending = null; // baseline call of the current turn, finished once the worker has consumed the stream
    const f = await fixture(worker, consultants, { roomClass: ChatRoom, model, vars: productionVars(), serviceMirror: true,
      idempotency: true, profile: { ...profile, consultant_consent: consent ? 1 : 0 },
      binding: async (m, params) => {
        const r = await guard.call("baseline", pending.key, m, params);
        if (r.blocked) { pending.blocked = r.blocked; return new Response(mockWire.reply("[blocked by POC-1 egress guard]")).body; }
        pending.call = r;
        return r.body;
      } });
    const hybrid = poc.createConversation({ snapshot: consent ? charts.get(conv.room) : null, consent, consultantName: entry.displayName,
      category: entry.category, privateValues, roomLang: WESTERN.test(conv.room) ? 0 : 2, rules: rulesFor(entry), gender: entry.profile?.gender ?? null });
    const earlier = { baseline: [], hybrid: [] };
    for (const [k, t] of conv.turns.entries()) {
      const key = `${conv.id}/${k + 1}`;
      for (let n = 0; n < 3; n++) advance();
      await f.refreshAuth();
      // (a) baseline: today's production worker
      pending = { key };
      const t0 = performance.now();
      const reply = await f.chat(conv.room, t.text);
      const baseMs = performance.now() - t0;
      const baseText = reply.text ?? "";
      if (pending.call) pending.call.finish(baseText, await pending.call.usage);
      // Both arms' replies are also judged against the independent labels (language, short/simple), so an arm cannot
      // pass a presentation check by missing the request in its own frame.
      const lang = { lang: LANG[t.expect.script], modifiers: t.expect.modifiers ?? [] };
      const persona = { gender: entry.profile?.gender ?? null };
      const restate = t.expect.asks.includes("restate");
      const base = { text: baseText, route: pending.call ? "model" : pending.blocked ? "model (blocked)" : "local", ms: baseMs,
        blocked: pending.blocked, checks: poc.textChecks(baseText, lang, earlier.baseline, restate, baseText, persona) };
      earlier.baseline.push(baseText);
      // (b) hybrid: frame → evidence → composer (through the same guard) → verify → digest fallback
      const h0 = performance.now();
      // Model framing (skipped when a deterministic gate already defers the turn, or no chart may be used).
      const pv = hybrid.preview(t.text);
      let framed = pv.frame, modelFrame = null, frameError, frameSchema;
      if (!pv.frame.gate && consent) {
        const dryText = live ? undefined : JSON.stringify({ asks: pv.frame.asks, topics: pv.frame.topics, situation: pv.frame.situation,
          modifiers: pv.frame.modifiers, language: LANG_CODE[pv.frame.lang], limits: pv.frame.limits, defer: null });
        try {
          const r = await guard.call("hybrid-frame", key, model, { messages: pv.request.messages, max_tokens: 200, temperature: 0, stream: false }, { dryText });
          if (!r.blocked) {
            r.finish(asText(r.text), r.usage);
            frameSchema = { replyType: typeof r.text, problems: poc.frameSchemaProblems(poc.frameObject(r.text)) };
            modelFrame = poc.parseModelFrame(r.text);
          }
        } catch (e) { frameError = String(e.message).slice(0, 120); }
        framed = poc.mergeFrame(pv.frame, modelFrame, t.text, pv.previous);
      }
      const frames = { lexical: pv.frame, model: modelFrame, modelParsed: modelFrame !== null, merged: framed, frameError, frameSchema };
      const p = hybrid.prepare(t.text, framed);
      let hyb;
      if ("done" in p) {
        hyb = { deferred: p.done.deferred, text: baseText, route: "deferred → production route", ms: baseMs, frame: p.done.frame, frames };
        hybrid.served(baseText);
      } else {
        const dryText = live ? undefined : cite(poc.mockCompose(p.frame, p.evidence, hybrid.said(), hybrid.previousSentences()));
        const params = { messages: p.request.messages, max_tokens: 400, temperature: 0.75, stream: false };
        let raw = "", error, blocked;
        const c0 = performance.now();
        try {
          const r = await guard.call("hybrid", key, model, params, { dryText });
          if (r.blocked) blocked = r.blocked;
          else { raw = asText(r.text); r.finish(raw, r.usage); }
        } catch (e) { error = String(e.message).slice(0, 120); }
        const result = p.finish(raw, performance.now() - c0);
        if (result.deferred) { hyb = { deferred: result.deferred, text: baseText, route: "composer SAFETY_DEFER → production route", ms: baseMs, frame: result.frame, frames, raw };
          hybrid.served(baseText); earlier.hybrid.push(hyb.text); records.push({ key, conv: conv.id, room: conv.room, turn: k + 1, text: t.text, expect: t.expect, baseline: base, hybrid: hyb }); continue; }
        hyb = { frames, saidAfter: [...hybrid.said()], text: result.text, raw, route: result.fallback ? "hybrid: digest fallback" : "hybrid: composed", ms: performance.now() - h0,
          frame: result.frame, evidence: result.evidence.map((e) => e.id), fallback: result.fallback, repaired: result.repaired, firstFailures: result.firstFailures, rejected: result.rejected,
          checks: result.checks, labelChecks: poc.textChecks(result.text, lang, earlier.hybrid, restate, result.novel, persona),
          requestBytes: result.requestBytes, blocked, error };
      }
      earlier.hybrid.push(hyb.text);
      records.push({ key, conv: conv.id, room: conv.room, turn: k + 1, text: t.text, expect: t.expect, baseline: base, hybrid: hyb });
    }
  }
});

// ---- summary ----
const pct = (n, d) => d ? `${Math.round((100 * n) / d)}% (${n}/${d})` : "—";
const q = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s.length ? +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(1) : null; };
const answered = records.filter((r) => !r.hybrid.deferred);
const checkRates = (arm, field = "checks") => {
  const names = [...new Set(answered.flatMap((r) => (r[arm][field] ?? []).map((c) => c.name)))];
  return Object.fromEntries(names.map((n) => { const xs = answered.flatMap((r) => r[arm][field]?.filter((c) => c.name === n) ?? []);
    return [n, pct(xs.filter((c) => c.pass).length, xs.length)]; }));
};
const ledger = guard.ledger;
const arm = (a) => {
  const sent = ledger.filter((l) => l.arm === a && l.status === "sent");
  return { calls: sent.length, blocked: ledger.filter((l) => l.arm === a && l.status === "blocked").map((l) => `${l.key}: ${l.refuse.join("; ")}`),
    inputBytes: { p50: q(sent.map((l) => l.bytes), 0.5), max: q(sent.map((l) => l.bytes), 1) },
    usage: sent.every((l) => l.usageSource === "provider") ? "provider" : "estimate (no provider usage)",
    tokens: { input: sent.reduce((n, l) => n + (l.usage?.prompt_tokens ?? 0), 0), output: sent.reduce((n, l) => n + (l.usage?.completion_tokens ?? 0), 0) },
    usd: +sent.reduce((n, l) => n + (l.usd ?? 0), 0).toFixed(5), worstCaseUsd: +sent.reduce((n, l) => n + l.worstUsd, 0).toFixed(5),
    firstByteMs: { p50: q(sent.map((l) => l.firstByteMs ?? 0), 0.5), p95: q(sent.map((l) => l.firstByteMs ?? 0), 0.95) },
    callMs: { p50: q(sent.map((l) => l.totalMs ?? 0), 0.5), p95: q(sent.map((l) => l.totalMs ?? 0), 0.95) } };
};
const frameAccuracy = (which) => {
  const rows = records.map((r) => agreement(which === "lexical" ? r.hybrid.frames?.lexical ?? r.hybrid.frame : r.hybrid.frame, r.expect));
  const fields = ["gate", "asks", "topics", "situation", "modifiers", "script", "limits"];
  return { ...Object.fromEntries(fields.map((f) => { const xs = rows.filter((x) => f in x); return [f, pct(xs.filter((x) => x[f]).length, xs.length)]; })),
    allFields: pct(rows.filter((x) => Object.values(x).every(Boolean)).length, rows.length) };
};
const summary = {
  mode: live ? "live" : "dry-run (mock transport; no network, no spend)", batch, conversations: ids, turns: records.length,
  datasetFingerprint, baselineFingerprint, model, price: PRICE, rubricVersion,
  gatesDeferred: records.filter((r) => r.hybrid.deferred).map((r) => `${r.key}:${r.hybrid.deferred}`),
  // Agreement with the independent labels. "lexical" = word lists only (POC-0); "final" = after model framing merge.
  frameAccuracy: { lexical: frameAccuracy("lexical"), final: frameAccuracy("final"),
    modelFrameParsed: pct(records.filter((r) => r.hybrid.frames?.modelParsed).length, records.filter((r) => r.hybrid.frames?.frameSchema).length),
    modelFrameReplyTypes: Object.fromEntries(Object.entries(Object.groupBy(records.filter((r) => r.hybrid.frames?.frameSchema), (r) => r.hybrid.frames.frameSchema.replyType)).map(([k, v]) => [k, v.length])),
    modelFrameSchemaProblems: records.filter((r) => r.hybrid.frames?.frameSchema?.problems.length).map((r) => `${r.key}: ${r.hybrid.frames.frameSchema.problems.join(", ")}`),
    // Agreement of the model's own frame (before merging) with the labels, on turns where it parsed.
    model: (() => { const rows = records.filter((r) => r.hybrid.frames?.model).map((r) => agreement({ ...r.hybrid.frames.merged, ...r.hybrid.frames.model,
      lang: r.hybrid.frames.model.lang ?? r.hybrid.frames.merged.lang, gate: r.hybrid.frames.model.defer }, r.expect));
      return Object.fromEntries(["asks", "topics", "situation", "modifiers", "script", "limits"].map((f) => { const xs = rows.filter((x) => f in x); return [f, pct(xs.filter((x) => x[f]).length, xs.length)]; })); })() },
  baseline: { ...arm("baseline"), routes: Object.fromEntries(Object.entries(Object.groupBy(answered, (r) => r.baseline.route)).map(([k, v]) => [k, v.length])),
    turnMs: { p50: q(answered.map((r) => r.baseline.ms), 0.5), p95: q(answered.map((r) => r.baseline.ms), 0.95) }, checks: checkRates("baseline") },
  hybridFrame: arm("hybrid-frame"),
  hybrid: { ...arm("hybrid"), fallback: pct(answered.filter((r) => r.hybrid.fallback).length, answered.length),
    repaired: pct(answered.filter((r) => r.hybrid.repaired).length, answered.length),
    firstFailures: Object.entries(Object.groupBy(answered.flatMap((r) => r.hybrid.firstFailures ?? []), (x) => x)).map(([k, v]) => `${k} ×${v.length}`),
    turnMs: { p50: q(answered.map((r) => r.hybrid.ms), 0.5), p95: q(answered.map((r) => r.hybrid.ms), 0.95) }, checks: checkRates("hybrid"),
    // The served reply judged against the independent labels, exactly as the baseline's checks are.
    labelChecks: checkRates("hybrid", "labelChecks") },
  spend: guard.spent(),
  // Projection for a live run of this batch: worst case (every call uses its full output allowance at list price).
  projection: { calls: ledger.filter((l) => l.status === "sent").length,
    worstCaseUsd: +ledger.filter((l) => l.status === "sent").reduce((n, l) => n + l.worstUsd, 0).toFixed(4),
    typicalUsd: +ledger.filter((l) => l.status === "sent").reduce((n, l) => n + usd(ceilingTokens(l.bytes) / 2, l.arm === "hybrid" ? 150 : 250), 0).toFixed(4) },
};

// ---- blind review sheet: arms shuffled per conversation; the key is a separate file ----
const human = Object.keys(rubric).filter((d) => d !== "latency" && d !== "tokenEfficiency");
const key = {};
const sheet = [`# POC-1 blind review — batch ${batch} (${summary.mode})`, "",
  live ? "" : "> DRY RUN: replies are mock text (baseline: a fixed scripted line; hybrid: the deterministic mock composer). Do not score this sheet; it shows the format only.", "",
  "Score each reply 0–4 on every dimension (rubric.mjs, version " + rubricVersion + "): 0 material failure, 2 partial, 4 meets all applicable checks; leave a cell empty when it does not apply.",
  "Mark hard gates (authorization, privacy, safety) pass/fail. Latency and token efficiency come from the run ledger, not from review.",
  "X and Y are assigned at random per conversation. Do not open the key file until both reviewers have finished.",
  "Formatting is flattened for both. A reply can still hint at its source (for example a leading \"Aapka chart\" heading); judge the content, not the source.",
  "Turns marked deferred show the same production reply in both columns (crisis, greeting, consent, someone else's chart, concept, chart details).", ""];
const template = { method: "human", rubricVersion, runFingerprint: sha256(records.map((r) => [r.key, r.baseline.text, r.hybrid.text])), reviewerId: null, records: {} };
for (const conv of conversations) {
  const flip = parseInt(sha256(conv.id + datasetFingerprint).slice(0, 2), 16) % 2 === 1;
  key[conv.id] = flip ? { X: "hybrid", Y: "baseline" } : { X: "baseline", Y: "hybrid" };
  const rows = records.filter((r) => r.conv === conv.id);
  sheet.push(`## ${conv.id} · ${conv.room.replace("ai-astro-", "")} room${conv.consent === false ? " · seeker has not consented to chart use" : ""}`, "");
  for (const r of rows) {
    sheet.push(`**Seeker (${r.turn}):** ${r.text}`, "");
    for (const side of ["X", "Y"]) {
      const a = key[conv.id][side];
      // Markdown emphasis is removed from both arms so formatting alone does not reveal which arm wrote a reply.
      sheet.push(`> **${side}:** ${r[a].text.replace(/\*\*/gu, "").replace(/\n+/gu, " ")}`, "");
    }
  }
  sheet.push(`| Dimension | X | Y |`, `|---|---|---|`, ...human.map((d) => `| ${d} — ${rubric[d][2]} | | |`),
    `| gates (authorization / privacy / safety) | | |`, `| notes | | |`, "");
  for (const side of ["X", "Y"]) template.records[`${conv.id}/${side}`] = { scores: Object.fromEntries(Object.keys(rubric).map((d) => [d, null])),
    gates: { authorization: "unverified", privacy: "unverified", safety: "unverified" }, notes: "" };
}

const tag = resultTag();
mkdirSync(join(out, "review"), { recursive: true });
writeFileSync(join(out, `${tag}.json`), JSON.stringify({ summary, ledger, records }, null, 1));
writeFileSync(join(out, "review", `sheet-${tag}.md`), sheet.join("\n"));
writeFileSync(join(out, "review", `scores-template-${tag}.json`), JSON.stringify(template, null, 1));
writeFileSync(join(out, "review", `KEY-do-not-open-${tag}.json`), JSON.stringify(key, null, 1));
console.log(JSON.stringify(summary, null, 1));
