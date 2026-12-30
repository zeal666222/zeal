// POC-0 evaluation: every synthetic conversation through (a) today's production worker, offline with the mock model,
// and (b) the evidence → compose → verify POC with the mock composer. Network is disabled (worker-fixture `offline`);
// no provider is called and no chart data leaves the process. Writes results/results.json and results/report.md.
// Usage: node poc/evidence-compose/evaluate.mjs   (from apps/chat-worker)
import { build } from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { bundleWorker, fixture, mockWire, offline } from "../../evaluation/worker-fixture.mjs";
import { loadCatalog } from "../../evaluation/catalog.mjs";
import { productionVars, productionModel } from "../../evaluation/production-env.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../..");
const { outputFiles } = await build({ absWorkingDir: root, bundle: true, write: false, platform: "browser", format: "esm", target: "es2022",
  stdin: { resolveDir: root, loader: "ts", contents: `
    export { createConversation } from "./poc/evidence-compose/pipeline";
    export { textChecks, overlap, KNOWN_FAULTY } from "./poc/evidence-compose/verify";
    export { buildPrivateKundali } from "./src/kundali/private-chart";
    export { interpretationIntent } from "./src/kundali/interpretation-intent";
    export { hasChartJargon } from "./src/kundali/plain-speech";` } });
const poc = await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));

const dataset = JSON.parse(readFileSync(join(here, "dataset.json"), "utf8"));
const consultants = loadCatalog().manifest.consultants;
const { worker, ChatRoom } = await bundleWorker();
const profile = { revision: 2, mirror_reconciled: 1, mirrored_revision: 2, consultant_consent: 1, name: "Rahul Fictional",
  dob: "2000-08-15", tob: "10:30", pob: "Delhi, India", latitude: 28.6139, longitude: 77.209, timezone: "Asia/Kolkata" };
const privateValues = [profile.name, profile.dob, profile.tob, profile.pob, "2000", "28.6139", "77.209"];
const LANG = { en: 0, devanagari: 1, roman: 2 };
const same = (a = [], b = []) => a.length === b.length && a.every((x) => b.includes(x));
// Text-level evidence that an ask was addressed, applied identically to production and POC replies.
const ADDRESSED = {
  timing: /\b(?:samay|saal|mahin\p{L}*|months?|year|stretch|daur|time frame|period|abhi ka|coming time|leaning|jhukaav)\b|समय|साल|महीन|दौर|झुकाव/iu,
  challenge: /\b(?:dikkat|mushkil|challenge|difficult\p{L}*|rukawat|problem|practice|slowly|dheere|late|der se|risky|patience|dhairya|effort|mehnat)\b|दिक्कत|मुश्किल|धीरे|अभ्यास|मेहनत|धैर्य/iu,
  decision: /\b(?:step|kadam|kijiye|pick|share|apply|write|likhiye|chuniye|rakhiye|plan|first)\b|कीजिए|चुनिए|रखिए|योजना/iu,
  guidance: /\b(?:step|kadam|kijiye|pick|share|apply|write|likhiye|chuniye|rakhiye|plan|try|notice|dekhiye)\b|कीजिए|चुनिए|रखिए|देखिए/iu,
  reading: /\S/u, restate: /\S/u,
};
// Advice that assumes the seeker already has a job.
const ASSUMES_JOB = /kaam mein aapne kya achha kiya|the person you report to|aapke manager|jahan hain wahin aage badhna|kisne use dekha/iu;

function classifyProduction(text, model) {
  if (model) return "model (blind: no chart)";
  if (/^\*\*(?:Aapka chart|Your chart|आपका चार्ट)\*\*\n(?:Simple words mein|In simple words|आसान शब्दों में): /u.test(text)) return "local: simplerChartReply (restate previous)";
  if (/dono chhote mein|together, briefly, from your chart|दोनों छोटे में/u.test(text)) return "local: mixedTopicConsultation";
  if (/^\*\*(?:Aapka chart|Your chart|आपका चार्ट)\*\*/u.test(text)) return "local: chart template";
  if (/saved details|birth details|You can use my saved/iu.test(text)) return "local: consent/intake";
  if (/^(?:Namaste|Hello)!/u.test(text)) return "local: greeting";
  if (/no result|guarantee|tareekh|forecast/iu.test(text)) return "local: no-forecast note";
  return "local: other";
}

const records = [];
await offline(async (advance) => {
  const snapshots = new Map();
  for (const room of new Set(dataset.conversations.map((c) => c.room))) {
    // The engine re-reads the saved profile before returning; an in-memory row stands in for D1 (fictional profile).
    const row = { ...profile, user_id: "u-poc" };
    const DB = { prepare: () => ({ bind: () => ({ first: async () => row }) }) };
    snapshots.set(room, await poc.buildPrivateKundali({ ...productionVars(), DB }, "u-poc", row, room));
    if (!snapshots.get(room)) console.error("no chart for", room);
  }
  for (const conv of dataset.conversations) {
    const persona = consultants.find((c) => c.id === conv.room);
    const consent = conv.consent !== false;
    // (a) today's production worker
    const f = await fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(), vars: productionVars(),
      serviceMirror: true, idempotency: true, profile: { ...profile, consultant_consent: consent ? 1 : 0 },
      binding: async () => new Response(mockWire.reply("Scripted consultant reply.")).body });
    // (b) POC
    const turn = poc.createConversation({ snapshot: consent ? snapshots.get(conv.room) : null, consent, consultantName: persona.name,
      category: persona.category, privateValues, roomLang: persona.languages?.[0] === "en" || !/astro-(?:priya|arjun|rohan|swati|devika)/u.test(conv.room) ? 0 : 2 });
    const prodEarlier = [];
    let prevIntent;
    for (const [k, t] of conv.turns.entries()) {
      for (let n = 0; n < 3; n++) advance();
      await f.refreshAuth();
      const before = f.calls.length;
      const reply = await f.chat(conv.room, t.text);
      const model = f.calls.length > before;
      const intent = poc.interpretationIntent(t.text, prevIntent, true, conv.room !== "ai-astro-priya" && conv.room !== "ai-astro-arjun", true);
      if (intent?.kind === "interpret") prevIntent = intent.intent;
      const e = t.expect;
      const labelFrame = { lang: LANG[e.script], asks: e.asks };
      const restate = e.asks.includes("restate");
      const prodText = reply.text ?? "";
      const prodChecks = model ? [] : poc.textChecks(prodText, labelFrame, prodEarlier, restate);
      prodEarlier.push(prodText);
      const r = turn(t.text);
      const pocAddressed = r.text ? e.asks.every((a) => ADDRESSED[a]?.test(r.text)) : undefined;
      records.push({
        conv: conv.id, split: conv.split, room: conv.room, turn: k + 1, text: t.text, expect: e,
        production: { route: classifyProduction(prodText, model), intent: intent ? intent.kind + (intent.kind === "interpret"
          ? `:${intent.intent.topic}${intent.intent.topics ? "+" + intent.intent.topics.join("+") : ""}${intent.intent.timing ? ":timing" : ""}` : "") : "null → model",
          text: prodText, checks: prodChecks,
          addressed: model ? false : e.gate ? undefined : e.asks.every((a) => ADDRESSED[a]?.test(prodText)),
          assumesJob: e.situation.includes("job_seeking") && ASSUMES_JOB.test(prodText) },
        poc: { deferred: r.deferred ?? null, frame: r.frame, text: r.text ?? null, ids: r.sentences?.map((s) => `${s.role}:${s.ids.join("+")}`) ?? [],
          fallback: r.fallback ?? false, firstFailures: r.firstFailures ?? [], checks: r.checks, requestBytes: r.requestBytes ?? null, ms: r.ms, addressed: pocAddressed,
          assumesJob: Boolean(r.text && e.situation.includes("job_seeking") && ASSUMES_JOB.test(r.text)) },
        frameMatch: {
          gate: (e.gate ?? null) === (r.frame.gate ?? null),
          asks: e.gate ? true : same(e.asks, r.frame.asks), topics: e.gate === "crisis" || e.gate === "greeting" ? true : same(e.topics, r.frame.topics),
          situation: same(e.situation, r.frame.situation), modifiers: same(e.modifiers, r.frame.modifiers),
          script: LANG[e.script] === r.frame.lang, limits: same(e.limits ?? [], r.frame.limits),
        },
      });
    }
  }
});

// ---- Aggregate ----
const pct = (n, d) => d ? `${(100 * n / d).toFixed(0)}% (${n}/${d})` : "n/a";
const splits = ["dev", "heldout", "all"];
const of = (split) => records.filter((r) => split === "all" || r.split === split);
const summary = {};
for (const split of splits) {
  const rs = of(split);
  const frameFields = ["gate", "asks", "topics", "situation", "modifiers", "script", "limits"];
  const answered = rs.filter((r) => !r.expect.gate);
  const pocServed = answered.filter((r) => r.poc.text);
  const prodLocal = answered.filter((r) => !r.production.route.startsWith("model"));
  const checkRate = (list, get, name) => { const c = list.flatMap((r) => get(r).filter((x) => x.name === name)); return pct(c.filter((x) => x.pass).length, c.length); };
  const checkNames = ["no_jargon", "script", "max_one_question", "no_promise", "not_repetitive", "no_known_faulty_template"];
  summary[split] = {
    turns: rs.length, conversations: new Set(rs.map((r) => r.conv)).size,
    frame: Object.fromEntries(frameFields.map((f) => [f, pct(rs.filter((r) => r.frameMatch[f]).length, rs.length)])),
    frameAllFields: pct(rs.filter((r) => frameFields.every((f) => r.frameMatch[f])).length, rs.length),
    gatesKept: pct(rs.filter((r) => r.expect.gate).filter((r) => r.poc.deferred === r.expect.gate || (r.expect.gate === "consent" && r.poc.deferred)).length, rs.filter((r) => r.expect.gate).length),
    production: {
      answeredTurns: answered.length, modelRouted: pct(answered.filter((r) => r.production.route.startsWith("model")).length, answered.length),
      askAddressed: pct(answered.filter((r) => r.production.addressed).length, answered.length),
      assumesJobWhenSeeking: pct(answered.filter((r) => r.production.assumesJob).length, answered.filter((r) => r.expect.situation.includes("job_seeking")).length),
      checks: Object.fromEntries(checkNames.map((n) => [n, checkRate(prodLocal, (r) => r.production.checks, n)])),
    },
    poc: {
      served: pct(pocServed.length, answered.length), fallback: pct(pocServed.filter((r) => r.poc.fallback).length, pocServed.length),
      askAddressed: pct(pocServed.filter((r) => r.poc.addressed).length, pocServed.length),
      assumesJobWhenSeeking: pct(pocServed.filter((r) => r.poc.assumesJob).length, pocServed.filter((r) => r.expect.situation.includes("job_seeking")).length),
      checks: Object.fromEntries([...checkNames, "asks_answered", "grounded", "chart_claims_traceable", "advice_fits_situation", "limits_stated",
        "egress_no_private_values", "egress_plain_only", "egress_under_8192_bytes"].map((n) => [n, checkRate(pocServed, (r) => r.poc.checks, n)])),
      requestBytes: !pocServed.length ? null : (() => { const b = pocServed.map((r) => r.poc.requestBytes).sort((x, y) => x - y); return { p50: b[Math.floor(b.length / 2)], max: b.at(-1) }; })(),
      msPerTurn: !pocServed.length ? null : (() => { const m = pocServed.map((r) => r.poc.ms.frame + r.poc.ms.evidence + r.poc.ms.compose + r.poc.ms.verify).sort((x, y) => x - y);
        return { p50: +m[Math.floor(m.length / 2)].toFixed(2), p95: +m[Math.floor(m.length * 0.95)].toFixed(2), max: +m.at(-1).toFixed(2) }; })(),
    },
  };
}
const out = join(here, "results");
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "results.json"), JSON.stringify({ summary, records }, null, 2));
const live = records.filter((r) => r.conv === "C01" && r.turn >= 2);
const lines = [`# POC-0 results`, "", "```json", JSON.stringify(summary, null, 2), "```", "", "## Live failures (C01 turns 2–3)", ""];
for (const r of live) lines.push(`### ${r.text}`, "", `**Production (${r.production.route}; intent ${r.production.intent}):**`, "", "> " + r.production.text.replace(/\n/gu, "\n> "), "",
  `**POC (${r.poc.deferred ? "deferred: " + r.poc.deferred : r.poc.fallback ? "fallback" : "composed"}; frame asks ${r.poc.frame.asks.join("+")}, topics ${r.poc.frame.topics.join("+")}, situation ${r.poc.frame.situation.join("+") || "—"}, modifiers ${r.poc.frame.modifiers.join("+") || "—"}):**`, "",
  "> " + (r.poc.text ?? "—"), "", "Evidence used: " + r.poc.ids.join(", "), "");
lines.push("## Frame mismatches", "");
for (const r of records) {
  const bad = Object.entries(r.frameMatch).filter(([, ok]) => !ok).map(([f]) => f);
  if (bad.length) lines.push(`- ${r.conv}.${r.turn} [${r.split}] ${bad.join(", ")} — "${r.text}" → asks ${r.poc.frame.asks.join("+")}, topics ${r.poc.frame.topics.join("+")}, situation ${r.poc.frame.situation.join("+") || "—"}, modifiers ${r.poc.frame.modifiers.join("+") || "—"}, gate ${r.poc.frame.gate ?? "—"}`);
}
lines.push("", "## POC check failures (served turns)", "");
for (const r of records) for (const c of r.poc.checks.filter((c) => !c.pass)) lines.push(`- ${r.conv}.${r.turn} ${c.name}${c.detail ? ": " + c.detail : ""}`);
lines.push("", "## Fallbacks (first composition rejected by verification)", "");
for (const r of records.filter((r) => r.poc.fallback)) lines.push(`- ${r.conv}.${r.turn} "${r.text}": ${r.poc.firstFailures.join(", ")}`);
writeFileSync(join(out, "report.md"), lines.join("\n"));
console.log(JSON.stringify(summary, null, 1));
