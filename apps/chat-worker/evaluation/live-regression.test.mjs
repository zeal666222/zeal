// Regressions from production testing of seven consultants on baseline 970be90, using the exact production
// prompts under wrangler.toml's production flags. The model is the fixture binding (no inference); these tests
// pin the deterministic routing, local templates and prompt inputs that produced the observed replies.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { bundleWorker, fixture, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { productionVars, productionModel } from "./production-env.mjs";

const bundle = await bundleWorker();
const { worker, ChatRoom } = bundle;
const consultants = loadCatalog().manifest.consultants;
const savedProfile = () => ({ revision: 2, mirror_reconciled: 1, mirrored_revision: 2, consultant_consent: 1, name: "Asha Fictional",
  dob: "2000-02-16", tob: "08:30", pob: "Meerut, Uttar Pradesh, India", latitude: 28.9845, longitude: 77.7064, timezone: "Asia/Kolkata" });
function graphDb() {
  const db = new DatabaseSync(":memory:");
  for (const file of ["001_schema.sql", "003_consultant_identity.sql", "008_consultant_knowledge_graph.sql",
    "009_consultant_graph_roster.sql", "010_consultant_graph_release.sql"]) {
    db.exec(readFileSync(new URL("../migrations/" + file, import.meta.url), "utf8"));
  }
  return db;
}
const setup = (options = {}) => fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(),
  vars: productionVars(), profile: savedProfile(), ...options });
const chartEvent = (reply) => reply.events.find(({ type }) => type === "kundali_chart");
const genericError = /couldn't verify the (?:natal )?chart input|details verify nahi hui|पुष्टि नहीं हुई/u;
const EMMA_SHORT = "What is my Sun sign, Moon sign and Rising sign? Explain each one in Hinglish.";
const EMMA_FULL = "Using my saved birth details, explain my Western Sun, Moon and Rising signs together. Tell me about my personality, strengths and areas of improvement in simple Hinglish.";
const ARJUN_D9 = "Explain my D9 Navamsa chart in detail. Tell me about my strengths and areas of improvement in simple Hinglish.";

test("P0-1: Priya's D10 reply never shows graph guidance written for the model", async () => {
  await offline(async () => {
    const db = graphDb();
    const bodies = db.prepare("SELECT body FROM consultant_graph_node WHERE kind <> 'source'").all().map(({ body }) => body);
    assert.ok(bodies.some((body) => body.startsWith("Describe Vimshottari as a traditional period framework")));
    const f = await setup({ graphDb: db });
    for (const message of ["Explain my D10 career chart", "Which dasha period am I in and what does it mean for my career?"]) {
      const reply = await f.chat("ai-astro-priya", message);
      assert.ok(chartEvent(reply), reply.text);
      for (const body of bodies) assert.ok(!reply.text.includes(body), "graph body exposed: " + body);
      assert.doesNotMatch(reply.text, /Describe Vimshottari|only the private tool can supply/u);
    }
  });
});

test("P0-1: a model reply that copies graph guidance verbatim has those sentences removed", () => {
  const graph = { profile: "Calm and thoughtful.", evidence: [{ summary: "Describe Vimshottari as a traditional period framework. Discuss practical choices separately; only the private tool can supply verified personal periods." }] };
  const text = "Vimshottari is a traditional period system. Describe Vimshottari as a traditional period framework. Discuss practical choices separately; only the private tool can supply verified personal periods. Which choice is in front of you?";
  assert.equal(bundle.withoutGraphGuidance(text, graph), "Vimshottari is a traditional period system. Which choice is in front of you?");
  assert.equal(bundle.withoutGraphGuidance("A short reply.", graph), "A short reply.");
});

test("P0-2: Emma answers both exact production requests from the saved profile, in Hinglish", async () => {
  await offline(async () => {
    const f = await setup();
    for (const message of [EMMA_SHORT, EMMA_FULL]) {
      const reply = await f.chat("ai-astro-emma", message);
      assert.doesNotMatch(reply.text, genericError, message);
      assert.ok(chartEvent(reply), reply.text);
      assert.match(reply.text, /Rising \/ Ascendant — Pisces[\s\S]*Teenon ko saath dekhein/u, "Hinglish template");
    }
    assert.equal(f.profile().revision, 2, "the saved profile is read, never rewritten");
    assert.equal(f.calls.length, 0, "birth data never reaches the model");
  });
});

test("P0-2: the saved-details reference is not a disclosure; values and corrections still are", () => {
  assert.equal(bundle.redactBirthData(EMMA_FULL).disclosed, false);
  assert.equal(bundle.redactBirthData(EMMA_FULL).text, EMMA_FULL.normalize("NFKC"));
  assert.equal(bundle.redactBirthData("My birth time is 8:30 AM, explain my chart").disclosed, true);
  assert.equal(bundle.redactBirthData("My birth details are 16 Feb 2000, explain my chart").disclosed, true);
  assert.equal(bundle.classifyPrivateIntake(EMMA_FULL, null, false, true, true)?.kind, "start");
  assert.equal(bundle.classifyPrivateIntake("My saved birth details are wrong", null, false, true, true)?.kind, "form");
});

test("P0-3: Priya gives a capability limit for Western astrology, not a profile error or a chart frame", async () => {
  await offline(async () => {
    const f = await setup();
    for (const message of [EMMA_FULL, "What is my Western Sun sign, Moon sign and Rising sign?"]) {
      const reply = await f.chat("ai-astro-priya", message);
      assert.doesNotMatch(reply.text, genericError);
      assert.match(reply.text, /Vedic \(Lahiri sidereal\)[\s\S]*Western astrologer on Zeal|Western astrologer/u);
      assert.equal(chartEvent(reply), undefined);
      assert.doesNotMatch(reply.text, /Western natal · Tropical/u);
    }
    const vedic = await f.chat("ai-astro-priya", "Explain my D10 career chart");
    assert.ok(chartEvent(vedic), "Vedic charts are unaffected");
  });
});

test("P1-4: Arjun answers the exact D9 request in Hinglish ('in simple Hinglish')", async () => {
  await offline(async () => {
    const f = await setup();
    const reply = await f.chat("ai-astro-arjun", ARJUN_D9);
    assert.ok(chartEvent(reply), reply.text);
    assert.match(reply.text, /\*\*D9 · Navamsha · Sidereal \(Lahiri\) · Whole-sign houses\*\*[\s\S]*Aapke chart mein grah[\s\S]*Iska matlab/u);
  });
});

test("P1-5: Amara's Life Path reading explains the strengths and areas to work on that were asked for", async () => {
  await offline(async () => {
    const f = await setup({ profile: { ...savedProfile(), consultant_consent: null } });
    await f.chat("ai-numero-amara", "Calculate my life path number and explain my strengths and weaknesses in Hinglish.");
    const reply = await f.chat("ai-numero-amara", "Use my saved profile for this numerology reading");
    assert.match(reply.text, /- Life Path — 11\n  Parampara mein 11 se judi khoobiyan: .+\. Sudhar ke area: .+\./u);
    const plain = await setup({ profile: { ...savedProfile(), consultant_consent: null } });
    await plain.chat("ai-numero-amara", "Calculate my life path number");
    const unasked = await plain.chat("ai-numero-amara", "Use my saved profile for this numerology reading");
    assert.match(unasked.text, /- Life Path — 11/u);
    assert.doesNotMatch(unasked.text, /Strengths traditionally|khoobiyan/u, "traits only when asked");
  });
});

test("P1-6: Sophia's reading requests use the deterministic deck; a card follow-up is told to discuss only that card", async () => {
  await offline(async () => {
    const f = await setup();
    const first = await f.chat("ai-tarot-sophia", "Can you do a three card reading for my career?");
    const second = await f.chat("ai-tarot-sophia", "Can you do another three card reading for my career?");
    const spreads = [first, second].map((reply) => reply.events.find(({ type }) => type === "tarot_spread"));
    assert.ok(spreads.every(Boolean), "both readings draw from the deck");
    assert.ok(spreads.every((spread) => spread.cards.length === 3));
    await f.chat("ai-tarot-sophia", "Tell me more about the second card");
    const prompt = JSON.stringify(f.calls.at(-1));
    const target = spreads[1].cards[1];
    assert.ok(prompt.includes('focusCardIds\\":[\\"' + target.id), "the second card is the focus");
    assert.match(prompt, /discuss only those cards\./u);
    for (const text of ["Can you do a three card reading for my career?", "Do a new tarot reading about my relationships"]) {
      assert.equal(bundle.classifyTarotIntent(text), "draw", text);
    }
    assert.notEqual(bundle.classifyTarotIntent("Can you explain how a three card reading works?"), "draw");
  });
});

test("P1-6/7/8: prompts avoid gendered self-reference and age assumptions; fallback oracle makes no guarantees", () => {
  const source = readFileSync(new URL("../src/persona-engine.ts", import.meta.url), "utf8");
  assert.match(source, /Don't assume gender or age; use neutral phrasing, including for yourself in Hindi/u);
  const oracle = readFileSync(new URL("../src/ai-engine/hardcoded-oracle.ts", import.meta.url), "utf8");
  assert.doesNotMatch(oracle, /pay off permanently|results permanent honge/u);
  assert.doesNotMatch(oracle, /karti hoon|sakti hoon/u);
});

test("final polish: strengths/growth/practical guidance appear only when requested, with a single disclaimer", async () => {
  await offline(async () => {
    const f = await setup();
    const emmaFull = await f.chat("ai-astro-emma", EMMA_FULL);
    assert.match(emmaFull.text, /Teenon ko saath dekhein[\s\S]*Khoobiyan:[\s\S]*Sudhar ke area:/u);
    const disclaimers = emmaFull.text.match(/aage kya hoga|what will happen|आगे क्या होगा/gu) ?? [];
    assert.equal(disclaimers.length, 1, "only one non-predictive disclaimer");

    const emmaPlain = await f.chat("ai-astro-emma", "Using my saved birth details, show my Sun, Moon and Rising signs in Hinglish.");
    assert.doesNotMatch(emmaPlain.text, /Khoobiyan:|Sudhar ke area:|Ek practical kadam:/u);

    const arjunPractical = await f.chat("ai-astro-arjun", "Explain my D9 Navamsa chart in detail with strengths, growth areas and practical suggestions in Hinglish.");
    assert.match(arjunPractical.text, /Khoobiyan:[\s\S]*Sudhar ke area:[\s\S]*Ek practical kadam:/u);
    assert.equal(f.calls.length, 0, "private chart data stays local");
  });
});
