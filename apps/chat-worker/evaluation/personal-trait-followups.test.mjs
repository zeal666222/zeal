// Production regression (after 2465e0b): "Meri personality kaisi hai?" repeated the whole D1 overview and
// "Meri strengths aur weaknesses batao" reached the model, which offered chart analysis again although a
// personalized D1 reading had just been given. Exact live queries, production flags, fictional profile.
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
const ARJUN = "ai-astro-arjun";
const PRIYA = "ai-astro-priya";
const PERSONALITY = "Meri personality kaisi hai?";
const STRENGTHS = "Meri strengths aur weaknesses batao";
const savedProfile = () => ({ revision: 2, mirror_reconciled: 1, mirrored_revision: 2, consultant_consent: 1, name: "Asha Fictional",
  dob: "2000-02-16", tob: "08:30", pob: "Meerut, Uttar Pradesh, India", latitude: 28.9845, longitude: 77.7064, timezone: "Asia/Kolkata" });
const missingProfile = () => ({ revision: 1, mirror_reconciled: 1, mirrored_revision: 1 });
const PRIVATE_VALUES = ["2000-02-16", "08:30", "Meerut", "Asha Fictional", "28.98", "77.70"];
function graphDb() {
  const db = new DatabaseSync(":memory:");
  for (const file of ["001_schema.sql", "003_consultant_identity.sql", "008_consultant_knowledge_graph.sql",
    "009_consultant_graph_roster.sql", "010_consultant_graph_release.sql"]) {
    db.exec(readFileSync(new URL("../migrations/" + file, import.meta.url), "utf8"));
  }
  return db;
}
const setup = (profile = savedProfile()) => fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(),
  vars: productionVars(), profile, graphDb: graphDb() });
const hasChart = (reply) => reply.events.some(({ type }) => type === "kundali_chart");
const systemOf = (call) => call.messages.filter(({ role }) => role === "system").map(({ content }) => content).join("\n");
// Markers of the full D1 overview, which a trait question must not repeat.
const OVERVIEW = /Ganana se mili sthitiyan|Calculated placements|गणना से प्राप्त स्थितियाँ|Paramparik Jyotish ki vyakhya|roz ke decisions par sochiye/u;
const HINGLISH_PERSONALITY = /Aapki D1 kundali mein Pisces lagna jazbaati signals pehchanne wale swabhav ki taraf ishara karta hai, aur bhav 4 mein Gemini Moon batata hai ki feelings aksar baat karke aur soch-vichar se suljhti hain\./u;
const HINGLISH_STRENGTHS = /Khoobiyan: sensitivity, emotional samajh aur situations ki bariki pehchanna\./u;
const HINGLISH_GROWTH = /Sudhar ke area: clear personal boundaries rakhna aur temporary moods mein long-term decisions na badalna\./u;
const assertNoPrivateValues = (f) => {
  const prompts = JSON.stringify(f.calls.map(({ messages }) => messages));
  for (const value of PRIVATE_VALUES) assert.ok(!prompts.includes(value), "private value reached the model: " + value);
};

test("exact live sequence: after the D1 overview, each trait question gets its own focused answer", async () => {
  await offline(async () => {
    const f = await setup();
    const overview = await f.chat(ARJUN, "Mere baare mein batao");
    assert.match(overview.text, OVERVIEW);
    assert.match(overview.text, /Method: yeh verified Vedic engine se bani Parashari \(Lahiri sidereal\)/u, "Arjun's method label stays");
    const personality = await f.chat(ARJUN, PERSONALITY);
    assert.ok(hasChart(personality));
    assert.match(personality.text, /^\*\*Aapka chart\*\*\n\*\*D1 · Rashi · Sidereal \(Lahiri\) · Whole-sign houses\*\*\n/u);
    assert.match(personality.text, HINGLISH_PERSONALITY);
    assert.match(personality.text, HINGLISH_STRENGTHS);
    assert.match(personality.text, HINGLISH_GROWTH);
    assert.doesNotMatch(personality.text, OVERVIEW, "the overview is not repeated");
    const traits = await f.chat(ARJUN, STRENGTHS);
    assert.ok(hasChart(traits));
    assert.match(traits.text, /Aapki D1 kundali ke Pisces lagna ke hisaab se:\nKhoobiyan:[^\n]+\nSudhar ke area:/u);
    assert.doesNotMatch(traits.text, OVERVIEW);
    assert.doesNotMatch(traits.text, HINGLISH_PERSONALITY, "a strengths question answers strengths, not the personality sketch");
    for (const reply of [personality, traits]) {
      assert.doesNotMatch(reply.text, /analy[sz]e (?:your|my) (?:D1|chart)|chart reading|Analyse my D1/iu, "no repeated offer to analyse");
      // The method label was given with the overview; follow-ups do not repeat it or the disclaimer.
      assert.doesNotMatch(reply.text, /Method: yeh verified Vedic engine|Inse events predict nahi hote/u, "no repeated footer");
    }
    assert.equal(f.calls.length, 0, "answered from the verified chart, never by the model");
    assert.equal(f.profile().revision, 2);
  });
});

test("the exact live queries also work as the first message of a consultation", async () => {
  await offline(async () => {
    const f = await setup();
    assert.match((await f.chat(ARJUN, PERSONALITY)).text, HINGLISH_PERSONALITY);
    const traits = await f.chat(PRIYA, STRENGTHS);
    assert.match(traits.text, HINGLISH_STRENGTHS);
    assert.match(traits.text, HINGLISH_GROWTH);
    assert.equal(f.calls.length, 0);
  });
});

test("contextual follow-ups continue the reading; without one, a bare follow-up stays conversation", async () => {
  await offline(async () => {
    const f = await setup();
    await f.chat(PRIYA, "Explain my D1 chart");
    const weaknesses = await f.chat(PRIYA, "Aur weaknesses?");
    assert.ok(hasChart(weaknesses));
    assert.match(weaknesses.text, /Sudhar ke area:|Growth areas:/u);
    assert.doesNotMatch(weaknesses.text, /Khoobiyan:|Strengths:/u);
    const strengths = await f.chat(PRIYA, "What about my strengths?");
    assert.match(strengths.text, /Read from your Pisces lagna in the D1:\nStrengths: empathy/u);
    assert.doesNotMatch(strengths.text, /Growth areas:/u);
    assert.equal(f.calls.length, 0);
  });
  await offline(async () => {
    const f = await setup();
    const bare = await f.chat(PRIYA, "Aur weaknesses?");
    assert.ok(!hasChart(bare));
    assert.equal(f.calls.length, 1);
  });
});

test("English, Hindi, Hinglish and spelling variants get the focused answer in the asked language", async () => {
  await offline(async () => {
    const f = await setup();
    const cases = [
      ["What are my strengths and weaknesses?", /Read from your Pisces lagna in the D1:\nStrengths: empathy[^\n]+\nGrowth areas: setting clear personal boundaries/u],
      ["What is my personality like?", /In your D1, the Pisces lagna points to a temperament built around noticing emotional signals, and the Gemini Moon in house 4 suggests feelings are often processed by talking/u],
      ["मेरा स्वभाव कैसा है?", /आपकी D1 कुंडली में Pisces लग्न भावनात्मक संकेत पहचानने वाले स्वभाव की ओर संकेत करता है/u],
      ["मेरी कमज़ोरियाँ क्या हैं?", /आपकी D1 कुंडली के Pisces लग्न के आधार पर:\nसुधार के क्षेत्र:/u],
      ["Meri personaliti kesi he", HINGLISH_PERSONALITY],
      ["meri kamjoriyan batao", /ke hisaab se:\nSudhar ke area:/u],
      ["My strenghts?", /\nStrengths: empathy/u],
      ["mujhe meri khoobiyan batao", /ke hisaab se:\nKhoobiyan:/u],
    ];
    for (const [message, expected] of cases) {
      const reply = await f.chat(PRIYA, message);
      assert.ok(hasChart(reply), message);
      assert.match(reply.text, expected, message);
      assert.doesNotMatch(reply.text, OVERVIEW, message);
    }
    const western = await f.chat("ai-astro-emma", "What is my personality like?");
    assert.match(western.text, /In your natal chart, the Pisces Rising points to a temperament/u);
    assert.equal(f.calls.length, 0);
  });
});

test("not a reading: other people, concern statements and concept questions", async () => {
  await offline(async () => {
    const f = await setup();
    await f.chat(PRIYA, "Explain my D1 chart");
    for (const message of ["Meri behen ki personality kaisi hai?", "Meri weakness hai ki main overthink karta hoon",
      "What are the strengths of Pisces?", "What is the nature of Saturn?"]) {
      const reply = await f.chat(PRIYA, message);
      assert.doesNotMatch(reply.text, /Khoobiyan:|Strengths:|Sudhar ke area:|Growth areas:/u, message);
    }
  });
});

test("after a reading the model is told not to offer chart analysis again; private values never reach it", async () => {
  await offline(async () => {
    const f = await setup();
    await f.chat(ARJUN, "What is Nadi astrology?");
    // Before a reading: answer the question itself; a chart-specific need gets a one-sentence pointer, never a
    // clarifying question about which chart, division or life area (production, 24 Dec: Arjun asked "D1 ya D9?").
    assert.match(systemOf(f.calls[0]), /Answer the question itself\. If it needs their chart, say in one sentence/u);
    assert.match(systemOf(f.calls[0]), /Never reply with only a clarifying question, and never ask which chart, division or life area to use/u);
    await f.chat(ARJUN, "Mere baare mein batao");
    await f.chat(ARJUN, "Can you help me understand this better?");
    const system = systemOf(f.calls.at(-1));
    assert.match(system, /A reading from it is already in this conversation: never offer to analyse the chart again; answer the question asked\./u);
    assert.doesNotMatch(system, /If it needs their chart, say in one sentence/u);
    assert.match(system, /Never reply with only a clarifying question/u);
    assert.equal((await f.chat(ARJUN, PERSONALITY, { who: "outsider" })).status, 403);
    assertNoPrivateValues(f);
  });
});

test("missing profile asks for details; KP/Nadi wording keeps its method label and calculation limit", async () => {
  await offline(async () => {
    const f = await setup(missingProfile());
    const reply = await f.chat(ARJUN, PERSONALITY);
    assert.ok(!hasChart(reply));
    assert.match(reply.text, /Abhi birth date, exact birth time aur birthplace chahiye/u);
  });
  await offline(async () => {
    const f = await setup();
    const nadi = await f.chat(ARJUN, "Nadi ke hisaab se meri personality kaisi hai?");
    assert.match(nadi.text, /^\*\*Aapka chart\*\*\nNadi ki calculation is chat mein available nahi hai[^\n]+Yeh Nadi result nahi hai\.\n\n\*\*D1 · Rashi · Sidereal \(Lahiri\) · Whole-sign houses\*\*\n/u);
    assert.match(nadi.text, HINGLISH_PERSONALITY);
    const kp = await f.chat(ARJUN, "Mere KP sub-lords se meri strengths batao");
    assert.ok(!hasChart(kp));
    assert.match(kp.text, /alag calculations hain jo is chat mein nahi ho sakti|separate calculations this chat can't make/u);
    assert.equal(f.calls.length, 0);
  });
});
