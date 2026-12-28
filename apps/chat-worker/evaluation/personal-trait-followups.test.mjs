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
const OVERVIEW = /Aapke chart mein grah|Your placements|आपके चार्ट में ग्रह|Iska matlab|roz ke decisions par sochiye/u;
const HINGLISH_PERSONALITY = /Aapki D1 kundali mein Pisces lagna mann ki baatein pehchanne wale swabhav ki taraf ishara karta hai, aur house 4 mein Gemini Moon batata hai ki feelings aksar baat karke aur soch-vichar se suljhti hain\./u;
const HINGLISH_STRENGTHS = /Khoobiyan: sensitivity, emotional samajh aur situations ki bariki pehchanna\./u;
const HINGLISH_GROWTH = /Sudhar ke area: clear personal boundaries rakhna aur temporary moods mein long-term decisions na badalna\./u;
// Owner review 28 Dec 2026: normal answers are plain; details on request. The chart terms a plain answer leaves out
// (the KP/Nadi answer keeps its method label and D1 block).
const JARGON = /\b(?:Sun|Moon|Mercury|Venus|Mars|Jupiter|Saturn|Rahu|Ketu|Aries|Taurus|Gemini|Cancer|Leo|Virgo|Libra|Scorpio|Sagittarius|Capricorn|Aquarius|Pisces)\b|\bD-?\d{1,2}\b|\b(?:house|ghar) \d|\d(?:st|nd|rd|th) house|\b(?:lagna|ascendant|rising|dasha|vimshottari|combust|debilitat\w*|neech|ka malik|ruler of|rules your|Chart details|Method)\b|\d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4}|दशा|लग्न|का मालिक|तरीका:/iu;
const questions = (text) => (text.match(/\?/gu) ?? []).length;
// A plain trait answer: local, under the chart header in the asked language, no chart terms, one question at most.
const assertPlain = (reply, header, label) => {
  assert.ok(hasChart(reply), label);
  assert.ok(reply.text.startsWith(header + "\n"), label + ": " + reply.text);
  assert.doesNotMatch(reply.text, JARGON, label);
  assert.doesNotMatch(reply.text, OVERVIEW, label);
  assert.ok(questions(reply.text) <= 1, label + ": " + reply.text);
  assert.match(reply.text, /pakke faisle nahi|not fixed judgements|पक्के फ़ैसले नहीं/u, label + ": caution line");
};
// A personality question is answered with a temperament sketch in everyday words, not only the strengths list
// (the plain counterpart of the old "Pisces lagna ... swabhav" sentence).
const PLAIN_SKETCH = /swabhav|mizaaj|temperament|by nature|स्वभाव|मिज़ाज/iu;
const assertNoPrivateValues = (f) => {
  const prompts = JSON.stringify(f.calls.map(({ messages }) => messages));
  for (const value of PRIVATE_VALUES) assert.ok(!prompts.includes(value), "private value reached the model: " + value);
};

test("exact live sequence: after the D1 overview, each trait question gets its own focused answer", async () => {
  await offline(async () => {
    const f = await setup();
    // Owner review 28 Dec 2026: normal answers are plain; details on request. The overview and the trait answers
    // are plain; the method note is kept for an explicit KP/Nadi request (last test).
    const overview = await f.chat(ARJUN, "Mere baare mein batao");
    assert.match(overview.text, /^\*\*Aapka chart\*\*\nZaroor\. Aapki kundali dekhi/u);
    assert.doesNotMatch(overview.text, JARGON);
    const overviewBody = overview.text.split("\n\n").slice(1, 2)[0];
    const personality = await f.chat(ARJUN, PERSONALITY);
    assertPlain(personality, "**Aapka chart**", PERSONALITY);
    assert.match(personality.text, HINGLISH_STRENGTHS);
    assert.match(personality.text, HINGLISH_GROWTH);
    assert.ok(!personality.text.includes(overviewBody), "the overview is not repeated");
    assert.match(personality.text, PLAIN_SKETCH, "a personality question gets a temperament sketch: " + personality.text);
    const traits = await f.chat(ARJUN, STRENGTHS);
    assertPlain(traits, "**Aapka chart**", STRENGTHS);
    assert.match(traits.text, /Khoobiyan:[^\n]+\s+Sudhar ke area:/u);
    assert.ok(!traits.text.includes(overviewBody), "the overview is not repeated");
    assert.notEqual(traits.text, personality.text, "a strengths question answers strengths, not a repeat of the personality answer");
    for (const reply of [personality, traits]) {
      assert.doesNotMatch(reply.text, /analy[sz]e (?:your|my) (?:D1|chart)|chart reading|Analyse my D1/iu, "no repeated offer to analyse");
      // The method label was given with the overview; follow-ups do not repeat it or the disclaimer.
      assert.doesNotMatch(reply.text, /Method: yeh verified Vedic engine|aage kya hoga, yeh chart se tay nahi hota/u, "no repeated footer");
    }
    assert.equal(f.calls.length, 0, "answered from the verified chart, never by the model");
    assert.equal(f.profile().revision, 2);
  });
});

test("the exact live queries also work as the first message of a consultation", async () => {
  await offline(async () => {
    const f = await setup();
    // Owner review 28 Dec 2026: normal answers are plain; details on request.
    const personality = await f.chat(ARJUN, PERSONALITY);
    assertPlain(personality, "**Aapka chart**", PERSONALITY);
    assert.match(personality.text, PLAIN_SKETCH, "a personality question gets a temperament sketch: " + personality.text);
    const traits = await f.chat(PRIYA, STRENGTHS);
    assertPlain(traits, "**Aapka chart**", STRENGTHS);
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
    // Owner review 28 Dec 2026: normal answers are plain; details on request.
    assertPlain(strengths, "**Your chart**", "What about my strengths?");
    assert.match(strengths.text, /^\*\*Your chart\*\*\nStrengths: empathy/u);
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
    // Owner review 28 Dec 2026: normal answers are plain; details on request. Same focus, same language, no chart
    // terms; a personality question still gets a temperament sketch in everyday words.
    const EN = "**Your chart**", HI = "**आपका चार्ट**", HG = "**Aapka chart**";
    const cases = [
      ["What are my strengths and weaknesses?", EN, /^\*\*Your chart\*\*\nStrengths: empathy[^\n]+\s+Growth areas: setting clear personal boundaries/u],
      ["What is my personality like?", EN, PLAIN_SKETCH],
      ["मेरा स्वभाव कैसा है?", HI, PLAIN_SKETCH],
      ["मेरी कमज़ोरियाँ क्या हैं?", HI, /^\*\*आपका चार्ट\*\*\nसुधार के क्षेत्र:/u],
      ["Meri personaliti kesi he", HG, PLAIN_SKETCH],
      ["meri kamjoriyan batao", HG, /^\*\*Aapka chart\*\*\nSudhar ke area:/u],
      ["My strenghts?", EN, /^\*\*Your chart\*\*\nStrengths: empathy/u],
      ["mujhe meri khoobiyan batao", HG, /^\*\*Aapka chart\*\*\nKhoobiyan:/u],
    ];
    const failures = [];
    for (const [message, header, expected] of cases) {
      const reply = await f.chat(PRIYA, message);
      assertPlain(reply, header, message);
      if (!expected.test(reply.text)) failures.push(message + " -> " + reply.text);
    }
    const western = await f.chat("ai-astro-emma", "What is my personality like?");
    assertPlain(western, "**Your chart**", "Emma personality");
    if (!PLAIN_SKETCH.test(western.text)) failures.push("Emma: What is my personality like? -> " + western.text);
    assert.deepEqual(failures, [], "each variant gets its focused answer");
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
