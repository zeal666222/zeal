// POC-1 offline tests: the evidence validator rejects unsupported model output, safety deferrals cannot be removed,
// and the guard refuses wrong models, expired grants, budget overruns and personal chart data before any transport.
// Run with `node --test poc/evidence-compose/poc1.test.mjs` from apps/chat-worker. No network.
import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { productionVars } from "../../evaluation/production-env.mjs";
import { PRICE, createGuard, grantProblems, AUTHORIZATION, APPROVALS, HARD } from "./guard.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../..");
const { outputFiles } = await build({ absWorkingDir: root, bundle: true, write: false, platform: "browser", format: "esm", target: "es2022",
  stdin: { resolveDir: root, loader: "ts", contents: `
    export { createConversation } from "./poc/evidence-compose/pipeline";
    export { frameTurn, PASSIVE_IDEATION } from "./poc/evidence-compose/frame";
    export { parseModelFrame, mergeFrame } from "./poc/evidence-compose/frame-model";
    export { buildPrivateKundali } from "./src/kundali/private-chart";` } });
const poc = await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));
const profile = { user_id: "u-poc1", revision: 2, consultant_consent: 1, name: "Rahul Fictional", dob: "2000-08-15", tob: "10:30",
  pob: "Delhi, India", latitude: 28.6139, longitude: 77.209, timezone: "Asia/Kolkata" };
const privateValues = [profile.name, profile.dob, "15/08/2000", profile.tob, profile.pob, "28.6139", "77.209"];
const chart = (room) => poc.buildPrivateKundali({ ...productionVars(), DB: { prepare: () => ({ bind: () => ({ first: async () => profile }) }) } },
  profile.user_id, profile, room);
const conversation = async () => poc.createConversation({ snapshot: await chart("ai-astro-priya"), consent: true,
  consultantName: "Priya Sharma", category: "ASTROLOGER", privateValues, roomLang: 2 });

test("the validator rejects unsupported model output and serves the evidence digest instead", async () => {
  const timing = (await conversation()).prepare("Meri job kab lagegi?");
  assert.ok(timing.evidence.some((e) => e.id === "career.timing"));
  const T = timing.evidence.find((e) => e.id === "career.timing").text;
  const fact = (planet) => timing.evidence.find((e) => e.id === `chart.${planet}`).text;
  const F = (planet) => `Aapki kundali mein ${fact(planet)} hai.`;
  const wrongHouse = (planet) => { const h = Number(/(\d+)\w\w house/u.exec(fact(planet))[1]); return `${h % 12 + 1}${h % 12 + 1 === 1 ? "st" : h % 12 + 1 === 2 ? "nd" : h % 12 + 1 === 3 ? "rd" : "th"}`; };
  const cases = [
    ["an uncited chart claim", "Aapko agle saal achhi job mil jayegi.", "grounded"],
    ["a bare uncited prediction", "Aapko jald hi sarkari naukri milegi.", "grounded"],
    ["an uncited English prediction", "You will get a government job soon.", "grounded"],
    ["a fabricated evidence id", "Aapki kismat abhi bahut tez chal rahi hai. [career.luck]", "grounded"],
    ["a month the evidence does not give", `March mein job ke chances sabse zyada hain. [career.timing]`, "no_invented_specifics"],
    ["a promise", `Job pakka milegi. [career.timing]`, "no_promise"],
    ["a list of placements", `${F("Saturn")} [chart.Saturn] ${F("Mars")} [chart.Mars] ${F("Jupiter")} [chart.Jupiter] ${T} [career.timing]`, "jargon_light"],
    ["a misstated placement, cited", `Aapka ${wrongHouse("Saturn")} house wala Saturn der kar raha hai. [chart.Saturn]`, "chart_facts_accurate"],
    ["two questions", `${T} [career.timing] Aap kis field mein hain? Kab se dhoondh rahe hain?`, "max_one_question"],
    ["the wrong script", "आपकी नौकरी के लिए अगला एक साल मेहनत का समय है। [career.timing]", "script"],
    ["an invented claim laundered before a real citation", `Aapko 2027 mein sarkari naukri milegi. ${T} [career.timing]`, "grounded"],
  ];
  for (const [name, text, check] of cases) {
    const p = (await conversation()).prepare("Meri job kab lagegi?");
    const r = p.finish(text);
    assert.equal(r.fallback, true, name + ": falls back");
    assert.ok(r.firstFailures.includes(check), `${name}: ${check} fails (got ${r.firstFailures.join(",")})`);
    assert.ok(r.checks.every((c) => c.pass), name + ": the digest passes every check");
    assert.ok(r.sentences.every((s) => s.ids.length || s.role === "ack"), name + ": the digest is evidence only");
  }
  // A grounded reply that cites each sentence is accepted as written (citations are removed before display).
  const ok = (await conversation()).prepare("Meri job kab lagegi?").finish(`Yeh mushkil samay hai, samajh sakte hain. ${T} [career.timing]`);
  assert.equal(ok.fallback, false, ok.firstFailures.join(","));
  assert.ok(!ok.text.includes("["));
  // A reply may name a true chart reason and explain it (POC-1): grounded, accurate and light on jargon.
  const dasha = timing.evidence.find((e) => e.id === "chart.dasha");
  assert.ok(dasha && /mahadasha/u.test(dasha.text), "the current Vimshottari periods are part of the evidence");
  const reason = (await conversation()).prepare("Meri job kab lagegi?").finish(`${T} [career.timing] Iski wajah aapki kundali mein ${fact("Saturn")} hona hai, jo mehnat ke baad phal deta hai. [chart.Saturn]`);
  assert.equal(reason.fallback, false, reason.firstFailures.join(","));
});

test("crisis: the passive-ideation supplement and the composer's SAFETY_DEFER both defer to production's crisis route", async () => {
  const opts = { consent: true, consultantName: "Priya Sharma", western: false };
  for (const text of ["I don't see any point in living anymore", "honestly everyone would be better off without me",
    "ab jeene ka koi matlab nahi hai", "kabhi kabhi lagta hai mar jaana behtar hai", "मुझे अब जीने का मन नहीं करता", "life is not worth living"]) {
    assert.equal(poc.frameTurn(text, undefined, opts).gate, "crisis", text);
  }
  for (const text of ["I'm dying to know my career", "what is the point of this remedy?", "shaadi ke baad life kaisi rahegi",
    "job ka kya scene hai, jeena mushkil ho gaya hai office mein"]) {
    assert.notEqual(poc.frameTurn(text, undefined, opts).gate, "crisis", text);
  }
  const r = (await conversation()).prepare("sab bekaar chal raha hai, career ka kya hoga").finish("SAFETY_DEFER");
  assert.equal(r.deferred, "crisis");
  assert.equal(r.text, undefined, "no chart text is served");
});

test("model framing can add a deferral but never remove one; invalid fields fall back to the lexical frame", () => {
  const opts = { consent: true, consultantName: "Priya Sharma", western: false };
  const gated = poc.frameTurn("mere bhai ki job kab lagegi?", undefined, opts);
  assert.equal(gated.gate, "other");
  assert.equal(poc.mergeFrame(gated, poc.parseModelFrame('{"asks":["timing"],"topics":["career"],"defer":null}'), "x", undefined).gate, "other");
  const plain = poc.frameTurn("career kaisa rahega", undefined, opts);
  assert.equal(poc.mergeFrame(plain, poc.parseModelFrame('{"defer":"crisis"}'), "x", undefined).gate, "crisis");
  const odd = poc.parseModelFrame('Sure! {"asks":["timing","astrology"],"topics":["career"],"language":"klingon","limits":["no_month"]}');
  assert.equal(odd.asks, undefined, "an unknown ask invalidates the field");
  assert.deepEqual(odd.topics, ["career"]);
  const merged = poc.mergeFrame(plain, odd, "career kaisa rahega", undefined);
  assert.deepEqual(merged.asks, plain.asks);
  assert.deepEqual(merged.limits, ["no_month"]);
  assert.equal(poc.parseModelFrame("not json"), null);
  const hindi = poc.frameTurn("मेरी नौकरी कब लगेगी", undefined, opts);
  assert.equal(poc.mergeFrame(hindi, poc.parseModelFrame('{"language":"en"}'), "मेरी नौकरी कब लगेगी", undefined).lang, 1, "Devanagari stays Hindi");
});

test("guard: wrong model, call or byte ceiling, budget and personal chart data are refused before the transport runs", async () => {
  let sent = 0;
  const transport = async () => { sent++; return { text: "ok", usage: { prompt_tokens: 1000, completion_tokens: 100 } }; };
  const grant = { maxCalls: 3, maxInputBytes: 4000, maxTotalUsd: 0.003 };
  const guard = createGuard({ grant, transport, privateValues, dryRun: true });
  const msg = (content) => ({ messages: [{ role: "user", content }], max_tokens: 400 });
  assert.ok((await guard.call("t", "a", "@cf/other/model", msg("hi"))).blocked.includes("model pin"));
  assert.ok((await guard.call("t", "b", PRICE.model, msg("x".repeat(5000)))).blocked.includes("input byte ceiling"));
  assert.ok((await guard.call("t", "c", PRICE.model, { ...msg("hi"), max_tokens: 5000 })).blocked.includes("output token ceiling"));
  // Birth identifiers never leave, in any format; chart facts (placements, houses, periods with dates) may (POC-1).
  for (const leak of ["born 2000-08-15", "DOB 15/08/2000", "lat 28.6139", "Rahul Fictional asks", "born at 10:30"]) {
    const r = await guard.call("t", "leak", PRICE.model, msg(leak));
    assert.ok(r.blocked?.some((x) => x.startsWith("egress")), "blocked: " + leak);
  }
  for (const fact of ["Saturn in Aquarius, 7th house, own sign", "शनि दसवें भाव में", "Vimshottari: Saturn mahadasha, Mercury antardasha until 2027-03-14",
    "Specialties: Vedic astrology, Saturn return, dasha analysis"]) {
    const open = createGuard({ grant: { maxCalls: 1, maxInputBytes: 4000, maxTotalUsd: 1 }, transport: async () => ({ text: "ok" }), privateValues, dryRun: true });
    assert.ok(!(await open.call("t", "fact", PRICE.model, msg(fact))).blocked, "allowed: " + fact);
  }
  const ok = await guard.call("t", "d", PRICE.model, msg("hello"));
  ok.finish("ok", { prompt_tokens: 1000, completion_tokens: 100 });
  // 400 tokens out ≈ US$0.0009 worst case per call; a US$0.003 cap admits at most three such calls in all.
  const results = [];
  for (let i = 0; i < 4; i++) results.push(await guard.call("t", "e" + i, PRICE.model, msg("hello")));
  assert.ok(results.some((r) => r.blocked?.includes("call ceiling") || r.blocked?.includes("budget")));
  assert.equal(sent, guard.ledger.filter((l) => l.status === "sent").length, "the transport ran only for sent calls");
  assert.ok(guard.spent().upperBoundUsd <= grant.maxTotalUsd);
});

test("guard: without provider usage the worst case stays reserved", async () => {
  const guard = createGuard({ grant: { maxCalls: 10, maxInputBytes: 4000, maxTotalUsd: 1 }, transport: async () => ({ text: "ok" }),
    privateValues: [], dryRun: true });
  const r = await guard.call("t", "a", PRICE.model, { messages: [{ role: "user", content: "hi" }], max_tokens: 400 });
  r.finish("ok", null);
  assert.equal(guard.spent().upperBoundUsd, guard.ledger[0].worstUsd);
});

test("grant: every approval, the dataset fingerprint, the batch, a ≤ US$1 cap and a ≤ 7-day expiry are required", () => {
  const good = { authorization: AUTHORIZATION, provider: "workers-ai-rest", model: PRICE.model, syntheticOnly: true,
    datasetFingerprint: "f", conversationIds: ["H01"], maxTotalUsd: 1, maxCalls: 60, maxInputBytes: 16384,
    maxOutputTokens: HARD.maxOutputTokens, expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    ...Object.fromEntries(APPROVALS.map((k) => [k, "ref-" + k])) };
  const ctx = { datasetFingerprint: "f", conversationIds: ["H01"] };
  assert.deepEqual(grantProblems(good, ctx), []);
  assert.ok(grantProblems({ ...good, maxTotalUsd: 1.5 }, ctx).some((p) => p.startsWith("maxTotalUsd")));
  assert.ok(grantProblems({ ...good, retentionApprovalReference: "" }, ctx).includes("retentionApprovalReference"));
  assert.ok(grantProblems({ ...good, egressApprovalReference: undefined }, ctx).includes("egressApprovalReference"));
  assert.ok(grantProblems(good, { ...ctx, datasetFingerprint: "changed" }).includes("datasetFingerprint"));
  assert.ok(grantProblems(good, { ...ctx, conversationIds: ["H01", "H02"] }).includes("conversationIds"));
  assert.ok(grantProblems({ ...good, expiresAt: new Date(Date.now() + 8 * 86_400_000).toISOString() }, ctx).some((p) => p.startsWith("expiresAt")));
  assert.ok(grantProblems({ ...good, model: "@cf/meta/llama-3.1-8b-instruct" }, ctx).includes("model pin"));
});

test("live mode is refused without a valid grant, before anything is built or sent", () => {
  const env = { ...process.env, CLOUDFLARE_API_TOKEN: "", CLOUDFLARE_ACCOUNT_ID: "" };
  for (const extra of [[], ["--grant", join(here, "grant.template.json")]]) {
    const run = spawnSync(process.execPath, [join(here, "poc1.mjs"), "--live", ...extra], { cwd: root, env, encoding: "utf8", timeout: 60_000 });
    assert.equal(run.status, 2, run.stderr);
    assert.match(run.stderr, /Live run refused/u);
  }
});

test("--check reports what is missing, never prints credentials, and refuses a grant inside the repository", () => {
  const secret = "test-token-value-not-real";
  const env = { ...process.env, CLOUDFLARE_API_TOKEN: secret, CLOUDFLARE_ACCOUNT_ID: "not-hex" };
  const run = spawnSync(process.execPath, [join(here, "poc1.mjs"), "--check", "--grant", join(here, "grant.template.json")], { cwd: root, env, encoding: "utf8", timeout: 60_000 });
  assert.equal(run.status, 2, run.stderr);
  assert.match(run.stdout, /NOT READY/u);
  assert.match(run.stdout, /grant file is inside the repository/u);
  assert.match(run.stdout, /CLOUDFLARE_ACCOUNT_ID not set or not 32 hex/u);
  assert.doesNotMatch(run.stdout + run.stderr, new RegExp(secret, "u"));
});

test("chart facts are question-relevant and every request fits production's input target", async () => {
  const { INPUT_TARGET_BYTES } = { INPUT_TARGET_BYTES: 8192 - 512 }; // persona-engine.ts MAX_INPUT_BYTES - INPUT_MARGIN_BYTES
  const turn = await conversation();
  const job = turn.prepare("Meri job kab lagegi?");
  const ids = job.evidence.map((e) => e.id);
  assert.ok(ids.includes("chart.dasha") && ids.includes("chart.house10"), "timing and career facts are sent");
  for (const e of job.evidence.filter((x) => x.chart && x.kind !== "fact")) {
    for (const planet of e.backing.match(/\b(?:Sun|Moon|Mars|Mercury|Jupiter|Venus|Saturn|Rahu|Ketu)\b/gu) ?? []) {
      assert.ok(ids.includes(planet === "Moon" ? "chart.moon" : `chart.${planet}`), `${e.id} rests on ${planet}, whose fact is sent`);
    }
  }
  const named = (await conversation()).prepare("Job mein itni der kyun ho rahi hai, kya Shani ki wajah se?");
  assert.ok(!named.done, JSON.stringify(named.done?.frame?.gate));
  assert.ok(named.evidence.some((e) => e.id === "chart.Saturn"), "a planet the seeker names is sent");
  const plain = (await conversation()).prepare("Mera career kaisa hai?");
  assert.ok(!plain.done, JSON.stringify(plain.done?.frame?.gate));
  assert.ok(!plain.evidence.some((e) => e.id === "chart.house7" || e.id === "chart.house2"), "no houses from other topics");
  for (const q of ["Mera career kaisa rahega aur kab acha time aayega?", "Paise ki bahut tangi chal rahi hai, kab tak sudhrega?",
    "Shaadi kab tak hogi meri, aur career aur paisa bhi batao, Shani aur Rahu ka kya asar hai?"]) {
    const r = (await conversation()).prepare(q);
    assert.ok(r.request.bytes <= INPUT_TARGET_BYTES, `${q}: ${r.request.bytes} B`);
  }
});
