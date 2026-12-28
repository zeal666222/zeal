// Production regression: Arjun (KP and Nadi) answered "Nadi astrology ke hisaab se mere baare mein batao" with a
// fixed KP limit and no next step, and "Mere baare mein batao" reached the model, which said no personal
// information was available. Exact customer messages, production flags, saved and missing profiles.
// The model is the fixture binding (no inference): these tests pin routing, local templates and prompt inputs.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { bundleWorker, fixture, offline, mockWire } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { productionVars, productionModel } from "./production-env.mjs";

const bundle = await bundleWorker();
const { worker, ChatRoom } = bundle;
const consultants = loadCatalog().manifest.consultants;
const ARJUN = "ai-astro-arjun";
const NADI_ABOUT_ME = "Nadi astrology ke hisaab se mere baare mein batao";
const ABOUT_ME = "Mere baare mein batao";
const savedProfile = () => ({ revision: 2, mirror_reconciled: 1, mirrored_revision: 2, consultant_consent: 1, name: "Asha Fictional",
  dob: "2000-02-16", tob: "08:30", pob: "Meerut, Uttar Pradesh, India", latitude: 28.9845, longitude: 77.7064, timezone: "Asia/Kolkata" });
// A signed-in customer whose reconciled profile has no birth details yet.
const missingProfile = () => ({ revision: 1, mirror_reconciled: 1, mirrored_revision: 1 });
const PRIVATE_VALUES = ["2000-02-16", "16 February 2000", "08:30", "8:30", "Meerut", "Asha Fictional", "28.98", "77.70"];
function graphDb() {
  const db = new DatabaseSync(":memory:");
  for (const file of ["001_schema.sql", "003_consultant_identity.sql", "008_consultant_knowledge_graph.sql",
    "009_consultant_graph_roster.sql", "010_consultant_graph_release.sql"]) {
    db.exec(readFileSync(new URL("../migrations/" + file, import.meta.url), "utf8"));
  }
  return db;
}
const setup = (profile, options = {}) => fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(),
  vars: productionVars(), profile, graphDb: graphDb(), ...options });
const hasChart = (reply) => reply.events.some(({ type }) => type === "kundali_chart");
const OLD_LIMIT = /KP cusps aur sub-lords yahan samjhe ja sakte hain|cannot calculate them or verify personal Nadi timing/u;
const NO_INFO = /no personal information|koi personal jaankari nahi/iu;
const INTAKE = /birth date, exact birth time (?:and|aur) birthplace|जन्म तिथि, जन्म का सही समय और जन्म स्थान/u;
// Owner review 28 Dec 2026: normal answers are plain; details on request. The chart terms a plain answer leaves out.
const JARGON = /\b(?:Sun|Moon|Mercury|Venus|Mars|Jupiter|Saturn|Rahu|Ketu|Aries|Taurus|Gemini|Cancer|Leo|Virgo|Libra|Scorpio|Sagittarius|Capricorn|Aquarius|Pisces)\b|\bD-?\d{1,2}\b|\b(?:house|ghar) \d|\d(?:st|nd|rd|th) house|\b(?:lagna|ascendant|dasha|mahadasha|antardasha|vimshottari|combust|debilitat\w*|neech|ka malik|ruler of|rules your|Chart details|Method)\b|\d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4}|विंशोत्तरी|दशा|लग्न|शनि|बुध|का मालिक|तरीका:/iu;
const questions = (text) => (text.match(/\?/gu) ?? []).length;
const assertPlainOverview = (reply, header, caution, label) => {
  assert.ok(hasChart(reply), label);
  assert.ok(reply.text.startsWith(header + "\n"), label + ": " + reply.text);
  assert.doesNotMatch(reply.text, JARGON, label);
  assert.match(reply.text, caution, label);
  assert.ok(questions(reply.text) <= 1, label + ": " + reply.text);
};
const assertNoPrivateValues = (f) => {
  const prompts = JSON.stringify(f.calls.map(({ messages }) => messages));
  for (const value of PRIVATE_VALUES) assert.ok(!prompts.includes(value), "private value reached the model: " + value);
};

test("exact messages, saved profile: Nadi request gets a labelled Parashari reading, the follow-up a D1 overview", async () => {
  await offline(async () => {
    const f = await setup(savedProfile());
    const nadi = await f.chat(ARJUN, NADI_ABOUT_ME);
    assert.ok(hasChart(nadi), nadi.text);
    assert.doesNotMatch(nadi.text, OLD_LIMIT);
    assert.match(nadi.text, /^\*\*Aapka chart\*\*\nNadi ki calculation is chat mein available nahi hai, isliye yeh reading aapki saved birth details se verified Parashari \(Lahiri sidereal\) paddhati par hai\. Yeh Nadi result nahi hai\.\n\n\*\*D1 · Rashi · Sidereal \(Lahiri\) · Whole-sign houses\*\*/u);
    assert.match(nadi.text, /Lagna — Pisces/u, "verified D1 placements in the Hinglish template");

    const followUp = await f.chat(ARJUN, ABOUT_ME);
    // Owner review 28 Dec 2026: normal answers are plain; details on request. The plain follow-up has no D1 block.
    assertPlainOverview(followUp, "**Aapka chart**", /Ise ishaara maaniye, vaada nahi\./u, ABOUT_ME);
    assert.match(followUp.text, /Aapki kundali/u, "read in Hinglish from the saved chart");
    assert.doesNotMatch(followUp.text, NO_INFO);
    assert.equal(f.calls.length, 0, "personal readings come from the verified chart, not the model");
    assert.equal(f.profile().revision, 2, "the saved profile is read, never rewritten");
  });
});

test("exact messages, missing profile: birth details are requested naturally, never a validation error", async () => {
  await offline(async () => {
    const f = await setup(missingProfile());
    const nadi = await f.chat(ARJUN, NADI_ABOUT_ME);
    assert.ok(!hasChart(nadi));
    assert.match(nadi.text, /Abhi birth date, exact birth time aur birthplace chahiye/u);
    assert.match(nadi.text, /Nadi ki calculation is chat mein available nahi hai; details milne par reading verified Parashari/u);
    const plain = await f.chat(ARJUN, ABOUT_ME);
    assert.ok(!hasChart(plain));
    assert.match(plain.text, /Abhi birth date, exact birth time aur birthplace chahiye/u);
    for (const reply of [nadi, plain]) assert.doesNotMatch(reply.text, /verify nahi hui|couldn't verify/u);
    assert.equal(f.calls.length, 0);
  });
});

test("English, Hindi and Hinglish personal-reading requests use the same verified D1 overview", async () => {
  await offline(async () => {
    const f = await setup(savedProfile());
    // Owner review 28 Dec 2026: normal answers are plain; details on request. Each language gets the same plain
    // overview from the saved chart, in that language, with no placements, method note or chart terms.
    const cases = [
      ["Tell me about myself", "**Your chart**", /Take this as a tendency, not a promise\./u, /I've looked at your chart/u],
      ["मेरे बारे में बताइए", "**आपका चार्ट**", /इसे संकेत मानिए, वादा नहीं।/u, /आपकी कुंडली देखी/u],
      ["Mere baare mein aur batao", "**Aapka chart**", /Ise ishaara maaniye, vaada nahi\./u, /Aapki kundali dekhi/u],
      ["Describe my personality from my chart", "**Your chart**", /Take this as a tendency, not a promise\./u, /I've looked at your chart/u],
    ];
    for (const [message, header, caution, language] of cases) {
      const reply = await f.chat(ARJUN, message);
      assertPlainOverview(reply, header, caution, message);
      assert.match(reply.text, language, message);
      assert.doesNotMatch(reply.text, /सायन/u, "Lahiri is sidereal, never सायन (tropical)");
    }
    // The method note is never added to a plain answer, however often it is asked.
    assert.doesNotMatch((await f.chat(ARJUN, "मेरे बारे में बताइए")).text, /तरीका:/u);
    assert.equal(f.calls.length, 0);
  });
});

test("genuine KP/Nadi calculations get a specific limit with an offer; accepting it continues the consultation", async () => {
  await offline(async () => {
    const f = await setup(savedProfile());
    for (const message of ["Calculate my KP sub-lords", "What is my 7th cusp sub-lord?", "Nadi ke hisaab se meri shaadi kab hogi",
      "Meri Nadi leaf reading karo", "KP chart nikalo mera"]) {
      const reply = await f.chat(ARJUN, message);
      assert.ok(!hasChart(reply), message);
      assert.match(reply.text, /separate calculations this chat can't make|alag calculations hain jo is chat mein nahi ho sakti/u, message);
      assert.match(reply.text, /Shall I start with the D1 overview\?|Kya D1 overview se shuru karein\?/u, message);
    }
    const hindi = await f.chat(ARJUN, "मेरी KP सब-लॉर्ड की गणना कीजिए");
    assert.match(hindi.text, /^KP सब-लॉर्ड, कस्प और नाड़ी पत्ती[\s\S]*क्या D1 अवलोकन से शुरू करें\?$/u);
    const accepted = await f.chat(ARJUN, "haan");
    assert.ok(hasChart(accepted), accepted.text);
    assert.match(accepted.text, /\*\*D1 · Rashi · Sidereal \(Lahiri\) · Whole-sign houses\*\*/u);
    assert.equal(f.calls.length, 0, "no KP/Nadi request reaches the model to be guessed");
  });
  await offline(async () => {
    const f = await setup(missingProfile());
    const limit = await f.chat(ARJUN, "Calculate my KP sub-lords");
    assert.match(limit.text, /With your birth date, time and place, the verified Parashari \(Lahiri sidereal\) method can read your D1 chart[\s\S]*Would you like to share them privately here\?$/u);
    const accepted = await f.chat(ARJUN, "yes please");
    assert.ok(!hasChart(accepted));
    assert.match(accepted.text, INTAKE);
  });
});

test("an affirmative reply without the KP offer is not treated as a chart request", async () => {
  await offline(async () => {
    const f = await setup(savedProfile());
    await f.chat(ARJUN, "What is Nadi astrology?");
    const reply = await f.chat(ARJUN, "haan");
    assert.ok(!hasChart(reply));
    assert.equal(f.calls.length, 2, "conceptual turns and plain replies stay with the model");
  });
});

test("conceptual KP/Nadi questions still reach the model, which is told the chart is available on request", async () => {
  await offline(async () => {
    const f = await setup(savedProfile());
    const reply = await f.chat(ARJUN, "What is Nadi astrology?");
    assert.ok(!hasChart(reply));
    assert.equal(f.calls.length, 1);
    const system = f.calls[0].messages.filter(({ role }) => role === "system").map(({ content }) => content).join("\n");
    assert.match(system, /the app reads it for them on request[\s\S]*Never ask for birth details again, invent placements, or say no personal information is available/u);
    assert.match(system, /call them Parashari, never KP or Nadi/u, "Arjun's capability limit is unchanged");
    assertNoPrivateValues(f);
  });
  await offline(async () => {
    const f = await setup(missingProfile());
    await f.chat(ARJUN, "What is Nadi astrology?");
    const system = f.calls[0].messages.filter(({ role }) => role === "system").map(({ content }) => content).join("\n");
    assert.match(system, /No birth details are saved yet[\s\S]*never claim to know them already/u);
    assert.doesNotMatch(system, /verified chart is already in their private chart panel/u);
  });
});

test("the reply guard blocks KP/Nadi calculation claims but keeps Parashari statements", async () => {
  await offline(async () => {
    const parashari = "I can calculate your Parashari D1 chart from your saved details, including your Moon sign. Would you like that?";
    const fabricated = "Your 7th cusp sub-lord is Venus, which shows a strong marriage promise.";
    const claimed = "I have calculated your KP sub-lords and they look favourable.";
    const f = await setup(savedProfile(), { wires: [parashari, fabricated, claimed].map(mockWire.reply) });
    assert.equal((await f.chat(ARJUN, "What is KP astrology?")).text, parashari);
    for (const message of ["How does KP differ from Parashari?", "What is a Nadi reading like?"]) {
      const reply = await f.chat(ARJUN, message);
      // A Nadi question also learns what Nadi is (BUG-017).
      assert.match(reply.text, /^(?:Nadi astrology is a South Indian tradition[^.]*\. )?KP sub-lords, cusps and Nadi leaf or timing readings are separate calculations/u, message);
    }
  });
});

test("cross-user privacy: another account cannot read this room or its chart, and no birth value reaches the model", async () => {
  await offline(async () => {
    const f = await setup(savedProfile());
    await f.chat(ARJUN, NADI_ABOUT_ME);
    await f.chat(ARJUN, "What is Nadi astrology?");
    assert.equal((await f.chat(ARJUN, ABOUT_ME, { who: "outsider" })).status, 403);
    assert.equal((await f.privateChart(ARJUN, "outsider")).status, 403);
    assert.equal(f.calls.length, 1);
    assertNoPrivateValues(f);
  });
});

test("shared routing across representative consultants", async () => {
  await offline(async () => {
    const f = await setup(savedProfile());
    const priya = await f.chat("ai-astro-priya", ABOUT_ME);
    // Owner review 28 Dec 2026: normal answers are plain; details on request.
    assertPlainOverview(priya, "**Aapka chart**", /Ise ishaara maaniye, vaada nahi\./u, "Priya " + ABOUT_ME);
    // The chart itself, asked for by name, still shows the verified D1 placements.
    const priyaChart = await f.chat("ai-astro-priya", "Meri kundali dikhao");
    assert.match(priyaChart.text, /\*\*D1 · Rashi · Sidereal \(Lahiri\) · Whole-sign houses\*\*[\s\S]*Lagna — Pisces/u);
    assert.doesNotMatch(priya.text, /Nadi|KP/u, "only Arjun's room adds the KP/Nadi note");
    const emma = await f.chat("ai-astro-emma", "Tell me about myself");
    // Owner review 28 Dec 2026: normal answers are plain; details on request. A plain answer keeps a caution line.
    assertPlainOverview(emma, "**Your chart**", /not a (?:promise|guarantee)|tendency|can't tell you for sure/u, "Emma Tell me about myself");
    const emmaChart = await f.chat("ai-astro-emma", "Show my chart");
    assert.match(emmaChart.text, /Western natal · Tropical[\s\S]*Ascendant \(Rising\) — Pisces/u);
    const calls = f.calls.length;
    const sophia = await f.chat("ai-tarot-sophia", ABOUT_ME);
    assert.ok(!hasChart(sophia), "Tarot readers never get chart routing");
    assert.equal(f.calls.length, calls + 1);
    for (const message of ["What do you know about me?", "Mere bhai ke baare mein batao", "Tell me about yourself"]) {
      const reply = await f.chat("ai-astro-priya", message);
      assert.ok(!hasChart(reply), message);
    }
    assertNoPrivateValues(f);
  });
});
