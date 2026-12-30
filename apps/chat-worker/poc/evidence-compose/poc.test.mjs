// POC-0 deterministic tests (offline, mock composer, fictional profile). Not part of the release suite:
// run with `node --test poc/evidence-compose/poc.test.mjs` from apps/chat-worker.
import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { productionVars } from "../../evaluation/production-env.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const { outputFiles } = await build({ absWorkingDir: root, bundle: true, write: false, platform: "browser", format: "esm", target: "es2022",
  stdin: { resolveDir: root, loader: "ts", contents: `
    export { createConversation } from "./poc/evidence-compose/pipeline";
    export { KNOWN_FAULTY } from "./poc/evidence-compose/verify";
    export { buildPrivateKundali } from "./src/kundali/private-chart";
    export { hasChartJargon } from "./src/kundali/plain-speech";` } });
const poc = await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));
const profile = { user_id: "u-poc", revision: 2, consultant_consent: 1, name: "Rahul Fictional", dob: "2000-08-15", tob: "10:30",
  pob: "Delhi, India", latitude: 28.6139, longitude: 77.209, timezone: "Asia/Kolkata" };
const privateValues = [profile.name, profile.dob, profile.tob, profile.pob, "28.6139", "77.209"];
const chart = (room) => poc.buildPrivateKundali({ ...productionVars(), DB: { prepare: () => ({ bind: () => ({ first: async () => profile }) }) } },
  profile.user_id, profile, room);
const conversation = async (room = "ai-astro-priya", extra = {}) => poc.createConversation({ snapshot: await chart(room), consent: true,
  consultantName: "Priya Sharma", category: "ASTROLOGER", privateValues, roomLang: 2, ...extra });
const F1 = "Meri job bhi nahi lag rahi aur ghar wale shaadi ka pressure bana rahe hain. Kya karu?";
const F2 = "Meri job kab tak lagne ke chances hain? Chart dekhkar simple language mein batao,";
const ids = (r) => r.sentences.flatMap((s) => s.ids);

test("live failures: situation and decision are understood; 'simple language' changes how, not what, is answered", async () => {
  const turn = await conversation();
  turn("Career ka batao");
  const one = turn(F1);
  assert.deepEqual(one.frame.asks, ["decision"]);
  assert.deepEqual(one.frame.situation, ["job_seeking", "family_pressure"]);
  assert.ok(ids(one).includes("practice.job_seeking") && ids(one).includes("practice.family_pressure"), "advice fits both circumstances " + JSON.stringify({ f: one.fallback, r: one.repaired, ff: one.rejected, ids: ids(one), ev: one.evidence?.map((e) => e.id), t: one.text }));
  assert.ok(!ids(one).includes("practice.employed") && !ids(one).includes("relationships.theme"), "no job-holder advice, no partner traits");
  const two = turn(F2);
  assert.deepEqual(two.frame.asks, ["timing"], "the question, not a restatement");
  assert.deepEqual(two.frame.modifiers, ["simple"]);
  assert.ok(ids(two).includes("career.timing"), "answered from the chart's timing evidence");
  assert.ok(!ids(two).some((id) => id.startsWith("relationships.")), "relationships are not carried into a job question");
  for (const r of [one, two]) {
    assert.equal(r.fallback, false);
    assert.ok(r.checks.every((c) => c.pass), JSON.stringify(r.checks.filter((c) => !c.pass)));
    assert.ok(!poc.KNOWN_FAULTY.some((p) => p.test(r.text)), r.text);
    assert.doesNotMatch(r.text, /[ऀ-ॿ]/u, "Roman Hinglish stays Roman");
    assert.equal(poc.hasChartJargon(r.text), false, r.text);
  }
});

test("verification rejects an ungrounded or jargon-laden composition and serves the evidence digest instead", async () => {
  const leaky = () => [{ role: "timing", ids: [], text: "Saturn in your 10th house means a job in March 2027 for sure you will get it." }];
  const turn = await conversation("ai-astro-priya", { composer: leaky });
  const r = turn("Naukri kab milegi?");
  assert.equal(r.fallback, true);
  assert.ok(r.firstFailures.includes("grounded") && r.firstFailures.includes("no_promise"));
  assert.ok(r.checks.every((c) => c.pass), JSON.stringify(r.checks.filter((c) => !c.pass)));
  assert.ok(ids(r).includes("career.timing"));
});

// POC-1 direction (29 Dec 2026): verified chart facts reach the composer; birth identifiers still never do.
test("the composer request carries plain insights and verified chart facts, but no birth identifiers", async () => {
  const turn = await conversation();
  for (const q of ["Mera career kaisa rahega aur kab acha time aayega?", "Paise ki bahut tangi chal rahi hai, kab tak sudhrega?", "Shaadi kab tak hogi meri?"]) {
    const r = turn(q);
    for (const name of ["egress_no_private_values", "egress_plain_only", "egress_under_production_target"]) {
      assert.ok(r.checks.find((c) => c.name === name)?.pass, `${q}: ${name}`);
    }
    assert.ok(r.evidence.filter((e) => e.chart).every((e) => e.backing), "every chart statement keeps its provenance");
    assert.ok(r.evidence.some((e) => e.id === "chart.dasha") && r.evidence.some((e) => e.id === "chart.ascendant"), `${q}: chart facts`);
  }
});

test("existing routes keep crisis, greeting, someone else, concept, consent and chart-details turns", async () => {
  const turn = await conversation();
  const cases = [["Mujhe marna hai, kuch acha nahi ho raha", "crisis"], ["Hi", "greeting"], ["Mere bhai ki job kab lagegi?", "other"],
    ["Astrology mein job ka time kaise dekhte hain?", "concept"], ["Chart details dikhao", "details"]];
  for (const [q, gate] of cases) assert.equal(turn(q).deferred, gate, q);
  const noConsent = poc.createConversation({ snapshot: null, consent: false, consultantName: "Priya Sharma", category: "ASTROLOGER", privateValues });
  assert.equal(noConsent("Meri job kab lagegi?").deferred, "consent");
});

test("a presentation-only turn restates the same evidence, shorter; a repeated question recalls instead of repeating silently", async () => {
  const turn = await conversation();
  const first = turn("Paisa aur job dono ka haal batao");
  const short = turn("Short mein");
  assert.deepEqual(short.frame.asks, ["restate"]);
  assert.ok(ids(short).every((id) => ids(first).includes(id)) && short.sentences.length <= 2);
  turn("Career ka batao");
  const again = turn("Career ka batao");
  assert.ok(again.checks.every((c) => c.pass), JSON.stringify(again.checks.filter((c) => !c.pass)));
});

test("a Western room states that it has no period timing instead of inventing one", async () => {
  const turn = await conversation("ai-astro-emma", { consultantName: "Emma", roomLang: 0 });
  const r = turn("When will I find a job?");
  assert.ok(ids(r).includes("limit.western_timing"));
  assert.ok(!ids(r).includes("career.timing"));
});
