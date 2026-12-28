// Phase 2 — conversational intelligence and personalised response quality.
// Two kinds of test live here, and they prove different things:
//  - Local readings (D1 ↔ D9 comparison, D10 field readings, grammar alignment) are deterministic: the text asserted is
//    the text a seeker would see.
//  - Provider turns use a mocked model. Those tests verify what the Worker sends (identity, language, continuity,
//    turn notes, privacy) and how it streams. They say nothing about the quality of a real model's wording.
// Every profile is fictional.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { productionVars, productionModel } from "./production-env.mjs";

const { worker, ChatRoom } = await bundleWorker();
const consultants = loadCatalog().manifest.consultants;
const PRIYA = "ai-astro-priya";
const PRIVATE = ["1995-08-20", "20 August 1995", "10:00", "Meerut", "Asha Fictional", "28.98", "77.70"];
const profile = { revision: 2, mirror_reconciled: 1, mirrored_revision: 2, consultant_consent: 1, name: "Asha Fictional",
  dob: "1995-08-20", tob: "10:00", pob: "Meerut, Uttar Pradesh, India", latitude: 28.9845, longitude: 77.7064, timezone: "Asia/Kolkata" };
const ARTIFACT = /\bundefined\b|\bNaN\b|\bnull\b|\[object Object\]/u;
// Owner review 28 Dec 2026: normal answers are plain; details on request. The chart terms a normal answer leaves out.
const PLAIN_JARGON = /\b(?:Sun|Moon|Mercury|Venus|Mars|Jupiter|Saturn|Rahu|Ketu|Aries|Taurus|Gemini|Cancer|Leo|Virgo|Libra|Scorpio|Sagittarius|Capricorn|Aquarius|Pisces)\b|\bD-?\d{1,2}\b|\b(?:house|ghar) \d|\d(?:st|nd|rd|th) house|\b(?:lagna|dasha|mahadasha|antardasha|vimshottari|combust|debilitat\w*|neech|asta|ka malik|ruler of|rules your|Chart details)\b|\d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4}|विंशोत्तरी|दशा|लग्न|शनि|बुध|का मालिक|घर \d/iu;
const GUARANTEE = /\b(?:you will (?:succeed|become|get)|guaranteed?|definitely|certainly will)\b|ज़रूर सफल|पक्का/iu;

// Pure functions from the Worker source, bundled as the Worker bundles them.
const units = await (async () => {
  const { outputFiles } = await build({
    stdin: { resolveDir: fileURLToPath(new URL("..", import.meta.url)), loader: "ts", contents: `
      export { personaBoundaryReply, personaLanguageGuidance } from "./src/support/persona-grammar";
      export { careerField, compareD1D9, careerFieldReading, dignity } from "./src/kundali/chart-comparison";` },
    bundle: true, write: false, format: "esm", platform: "neutral", logLevel: "silent",
  });
  return import("data:text/javascript;base64," + Buffer.from(outputFiles[0].text).toString("base64"));
})();

async function setup(options = {}) {
  globalThis.fetch = async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.pathname === "/rest/v1/BirthProfile") return Response.json([]);
    if (url.pathname === "/rest/v1/rpc/mirror_chat_birth_profile") return Response.json(true);
    return new Response("unexpected", { status: 500 });
  };
  let reply = 0;
  return fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(), vars: productionVars(),
    serviceMirror: true, idempotency: true, profile: { ...profile },
    binding: async () => new Response(mockWire.reply(`Synthetic consultant reply ${++reply}.`)).body, ...options });
}
const chartOf = (reply) => reply.events.find(({ type }) => type === "kundali_chart");
const systemOf = (call) => call.messages.filter(({ role }) => role === "system").map(({ content }) => content).join("\n");
const noPrivateValuesToModel = (f) => {
  const sent = JSON.stringify(f.calls.map(({ messages }) => messages));
  for (const value of PRIVATE) assert.ok(!sent.includes(value), "private value reached the model: " + value);
};
// Loading state: every stage the client shows is closed before the single terminal event.
function assertStreamLifecycle(reply, label) {
  const stages = reply.events.filter(({ stage }) => stage).length;
  const closed = reply.events.filter(({ stageDone }) => stageDone);
  assert.equal(closed.length, stages, label + ": every loading stage is closed");
  const done = reply.events.findIndex(({ done }) => done);
  assert.equal(done, reply.events.length - 1, label + ": done is the last event");
  if (stages) assert.ok(reply.events.findLastIndex(({ stageDone }) => stageDone) < done, label + ": stage closes before done");
  assert.doesNotMatch(reply.text, ARTIFACT, label);
}
let tick = () => {};
let count = 0;
async function turn(f, id, message) {
  if (++count % 6 === 0) { tick(); await f.refreshAuth(); }
  const before = f.calls.length;
  const reply = await f.chat(id, message);
  assert.equal(reply.status, 200, message);
  assertStreamLifecycle(reply, id + " | " + message);
  return { ...reply, modelCalls: f.calls.length - before };
}

test("persona grammar is limited to fixed templates and own-speech instructions", () => {
  const { personaBoundaryReply, personaLanguageGuidance } = units;
  assert.match(personaBoundaryReply("financial", "hi", undefined, "female"), /^मैं सामान्य जानकारी दे सकती हूँ।/u);
  assert.match(personaBoundaryReply("financial", "hinglish", undefined, "male"), /^Main general information de sakta hoon\./u);
  assert.match(personaLanguageGuidance("hi", "female"), /feminine Hindi for your own speech only/u);
  assert.equal(personaLanguageGuidance("en", "female"), undefined);
});

test("career fields are recognised generally, not from fixed prompts", () => {
  const { careerField } = units;
  for (const [text, field] of [
    ["Does my D10 support software engineering?", "technology"], ["Kya coding mere liye sahi hai?", "technology"],
    ["Is a job in the IT sector right for me?", "technology"], ["Should I become a civil engineer?", "engineering"],
    ["Kya doctor banna theek rahega?", "medicine"], ["मेरी कुंडली में वकील बनने के योग?", "law"],
    ["Would teaching suit me?", "teaching"], ["Is banking a good fit?", "finance"], ["Should I start a startup?", "business"],
    ["Graphic designer ka career?", "creative"], ["Is journalism right for me?", "media"], ["UPSC ki taiyari karun?", "public-service"],
  ]) assert.equal(careerField(text), field, text);
  for (const text of ["What does my chart teach me?", "Is it acting up?", "What's my birthday number?", "Tell me about my Mercury."]) {
    assert.equal(careerField(text), undefined, text);
  }
});

test("D1 and D9 are compared planet by planet from the supplied placements only", () => {
  const { compareD1D9, dignity } = units;
  const planets = (rows) => rows.map(([planet, sign, house]) => ({ planet, sign, house }));
  // A fictional pair of charts: Venus vargottama, Jupiter exalted in D9, Mars debilitated in D9.
  const d1 = { ascendantSign: "Virgo", planets: planets([["Sun", "Leo", 12], ["Moon", "Taurus", 9], ["Mars", "Capricorn", 5],
    ["Mercury", "Leo", 12], ["Jupiter", "Gemini", 10], ["Venus", "Libra", 2], ["Saturn", "Aquarius", 6]]) };
  const d9 = { ascendantSign: "Leo", planets: planets([["Sun", "Gemini", 11], ["Moon", "Leo", 1], ["Mars", "Cancer", 12],
    ["Mercury", "Aries", 9], ["Jupiter", "Cancer", 12], ["Venus", "Libra", 3], ["Saturn", "Aquarius", 7]]) };
  for (const [i, same, gained, lost] of [[0, "Same sign in both (vargottama)", "Stronger by dignity in D9", "Weaker by dignity in D9"],
    [1, "दोनों में समान राशि (वर्गोत्तम)", "D9 में मज़बूती बढ़ी", "D9 में मज़बूती घटी"], [2, "Dono mein same sign (vargottama — isse ye planet aur pakke maane jaate hain)", "D9 mein mazbooti badhi", "D9 mein mazbooti ghati"]]) {
    const text = compareD1D9(d1, d9, i);
    const row = (label) => text.split("\n").find((line) => line.startsWith("- " + label + ": ")) ?? "";
    assert.match(row(same), /: Venus \(Libra, .+\), Saturn \(Aquarius, .+\)$/u, text);
    assert.match(row(gained), /: Jupiter \(Gemini → Cancer, .+\)$/u, text);
    assert.match(row(lost), /Mars \(Capricorn, .+ → Cancer, .+\)$/u, text);
    assert.doesNotMatch(row(lost), /Venus|Saturn|Jupiter/u, "a planet sits in one row only");
    assert.doesNotMatch(text, GUARANTEE);
  }
  assert.equal(dignity("Jupiter", "Cancer"), "exalted");
  assert.equal(dignity("Mars", "Cancer"), "debilitated");
  assert.equal(dignity("Venus", "Libra"), "own");
});

test("a D1 vs D9 question is answered by a direct comparison of the verified charts, without dumping both charts", async () => {
  await offline(async (advance) => {
    tick = advance;
    const { dignity } = units;
    for (const [message, labels] of [
      ["What is the difference between my D1 and D9 charts? Reply in English.", ["D1 Ascendant: ", "D9 Ascendant: ", "Same sign in both (vargottama)"]],
      ["Meri D1 aur D9 kundali mein kya farak hai?", ["D1 Lagna: ", "D9 Lagna: ", "Dono mein same sign (vargottama)"]],
      ["मेरी D1 और D9 कुंडली में क्या अंतर है?", ["D1 लग्न: ", "D9 लग्न: ", "दोनों में समान राशि (वर्गोत्तम)"]],
    ]) {
      const f = await setup();
      const reply = await turn(f, PRIYA, message);
      const snapshot = chartOf(reply);
      const d1 = snapshot.chart;
      const d9 = snapshot.divisionalCharts.find(({ division }) => division === 9);
      assert.ok(reply.text.includes(labels[0] + d1.ascendantSign + " → " + labels[1] + d9.ascendantSign), reply.text);
      // Every planet that keeps its sign is named as vargottama; every other planet is not.
      for (const { planet, sign } of d1.planets.filter(({ planet }) => ["Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn"].includes(planet))) {
        const other = d9.planets.find((entry) => entry.planet === planet);
        const line = reply.text.split("\n").find((row) => row.startsWith("- " + labels[2])) ?? "";
        assert.equal(line.includes(planet + " ("), other.sign === sign, planet + " vargottama row");
        if (other.sign !== sign && dignity(planet, sign) !== dignity(planet, other.sign)) {
          assert.ok(reply.text.includes(`${planet} (${sign}`) && reply.text.includes(`→ ${other.sign}`), planet + " dignity change");
        }
      }
      assert.doesNotMatch(reply.text, /Your placements|आपके चार्ट में ग्रह|Your placements/u, "no per-chart dump");
      assert.doesNotMatch(reply.text, GUARANTEE);
      assert.equal(f.calls.length, 0, "comparison is rendered locally");
    }
  });
});

test("a named career field gets a D10 reading tied to its actual placements, tradition separated from practical advice", async () => {
  await offline(async (advance) => {
    tick = advance;
    // Owner review 28 Dec 2026: normal answers are plain; details on request. Naming D10 keeps the D10 reading;
    // the same question without it is answered in everyday words (the Hinglish and Hindi cases are checked below).
    for (const [message, field, labels] of [
      ["Does my D10 support software engineering? Reply in English.", ["Mercury", "Saturn", "Rahu"], ["Traditional view:", "Practical view:", "house"]],
    ]) {
      const f = await setup();
      const reply = await turn(f, PRIYA, message);
      const d10 = chartOf(reply).divisionalCharts.find(({ division }) => division === 10);
      const body = reply.text.split("\n").slice(1).join("\n");
      // Answer first: the field reading opens the reply, before any chart section.
      assert.match(body, /^\*\*[^*]+ — D10 · Dashamsha · Sidereal \(Lahiri\) · Whole-sign houses\*\*/u, reply.text);
      for (const planet of field) {
        const placed = d10.planets.find((entry) => entry.planet === planet);
        assert.ok(reply.text.includes(`${labels[2]} ${placed.house}, ${placed.sign}`), `${planet} uses its D10 house: ${reply.text}`);
      }
      assert.ok(reply.text.indexOf(labels[0]) < reply.text.indexOf(labels[1]), "tradition before practical advice");
      assert.doesNotMatch(reply.text, /\*\*D1 · Rashi · Sidereal \(Lahiri\) · Whole-sign houses\*\*/u, "only the chart used for the field follows");
      assert.doesNotMatch(reply.text, GUARANTEE);
      assert.equal(f.calls.length, 0);
    }
    // Owner review 28 Dec 2026: normal answers are plain; details on request. Without "D10" the field question gets
    // a short local answer in everyday words: the field, what the tradition reads as supportive, the caution, then
    // a practical step, in the chat's language.
    for (const [message, header, field, labels] of [
      ["Meri kundali ke hisaab se kya software engineering mere liye sahi hai?", "**Aapka chart**", "software aur technology", ["parampara", "jhukaav maaniye", "Ek practical kadam:"]],
      ["मेरी कुंडली के अनुसार क्या डॉक्टर बनना ठीक रहेगा?", "**आपका चार्ट**", "चिकित्सा और स्वास्थ्य सेवा", ["परंपरा", "झुकाव मानिए", "एक व्यावहारिक कदम:"]],
    ]) {
      const f = await setup();
      const reply = await turn(f, PRIYA, message);
      assert.ok(reply.text.startsWith(header + "\n"), reply.text);
      assert.ok(reply.text.includes(field), reply.text);
      assert.ok(reply.text.indexOf(labels[0]) > 0 && reply.text.indexOf(labels[0]) < reply.text.indexOf(labels[2]), "tradition before practical advice: " + reply.text);
      assert.ok(reply.text.includes(labels[1]), "a tendency, not a verdict: " + reply.text);
      assert.doesNotMatch(reply.text, PLAIN_JARGON, reply.text);
      assert.ok((reply.text.match(/\?/gu) ?? []).length <= 1, reply.text);
      assert.doesNotMatch(reply.text, GUARANTEE);
      assert.equal(f.calls.length, 0);
    }
  });
});

test("a chart reading, a contextual follow-up and a general follow-up form one private, continuous conversation", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    const reading = await turn(f, PRIYA, "Analyze my D10 career strengths in English.");
    const lord = /ruler (\w+) in house/u.exec(reading.text)?.[1];
    assert.ok(lord && reading.text.includes(`Traditional view: the 10th-house ruler ${lord} sits in house`), reading.text);
    assert.equal(reading.modelCalls, 0);
    // Explicitly chart-based: stays local and uses the chart, without replaying the whole reading.
    const field = await turn(f, PRIYA, "What does my D10 say about software engineering?");
    assert.equal(field.modelCalls, 0);
    assert.match(field.text, /Software and technology — D10/u);
    assert.ok(field.text.length < reading.text.length * 2, "the follow-up is focused");
    // General follow-up: a conversation turn that names the field; the chart stays out of provider context.
    const general = await turn(f, PRIYA, "Thanks. How should I prepare for software engineering interviews?");
    assert.equal(general.modelCalls, 1);
    const call = f.calls.at(-1);
    assert.match(systemOf(call), /address it by name, not a general overview/u);
    assert.match(systemOf(call), /Don't greet or reintroduce yourself again/u);
    assert.match(systemOf(call), /A reading from it is already in this conversation/u);
    const history = JSON.stringify(call.messages.filter(({ role }) => role !== "system"));
    // The reply itself never enters provider history; a value-free record of it does (BUG-008).
    assert.doesNotMatch(history, /Traditional view|Your placements|\bbhav \d|\bhouse \d/u, "chart replies never enter provider history");
    assert.match(history, /\[Earlier reply in this conversation: the app's verified chart tool showed the seeker a D10 · Dashamsha reading about software and technology\./u);
    noPrivateValuesToModel(f);
    // Declining the chart keeps the next answer practical and chart-free.
    const declined = await turn(f, PRIYA, "Without using my kundali, is software engineering a sensible career?");
    assert.equal(declined.modelCalls, 1);
    assert.equal(chartOf(declined), undefined);
    assert.match(systemOf(f.calls.at(-1)), /not to use or analyse their chart/u);
    assert.doesNotMatch(systemOf(f.calls.at(-1)), /PRIVATE CHART STATE/u);
  });
});

test("a combined saved-details turn keeps its question, not its details, in later provider history", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    const first = await turn(f, PRIYA, "What is my saved birth time, and also how can I stay focused at work?");
    assert.match(first.text, /^Your saved birth time is 10:00 AM\./u);
    assert.equal(first.modelCalls, 1);
    const next = await turn(f, PRIYA, "Can you expand on that with one example?");
    assert.equal(next.modelCalls, 1);
    const history = f.calls.at(-1).messages.filter(({ role }) => role !== "system");
    const text = JSON.stringify(history);
    assert.match(text, /how can I stay focused at work/u, "the question survives for continuity");
    assert.match(text, /Synthetic consultant reply 1\./u, "the answer survives for continuity");
    assert.doesNotMatch(text, /saved birth time|10:00 AM/u, "the saved-details part never does");
    noPrivateValuesToModel(f);
  });
});

test("all 44 consultants keep identity, language, continuity and a clean stream across a two-turn conversation", async () => {
  await offline(async (advance) => {
    tick = advance;
    assert.equal(consultants.length, 44);
    const categories = new Map();
    let modelFirst = 0, modelSecond = 0;
    const f = await setup();
    for (const consultant of consultants) {
      categories.set(consultant.category, (categories.get(consultant.category) ?? 0) + 1);
      const label = consultant.id;
      const first = await turn(f, consultant.id, "I keep doubting my career decisions. How can you help me think it through?");
      assert.equal(chartOf(first), undefined, label + ": no unsolicited chart");
      assert.equal(first.events.some(({ type }) => type === "tarot_spread"), false, label + ": no unsolicited spread");
      if (first.modelCalls) {
        modelFirst++;
        const system = systemOf(f.calls.at(-1));
        const firstName = consultant.displayName.replace(/^Dr\.?\s+/u, "").split(/\s+/u)[0];
        assert.ok(system.includes(firstName), label + ": the model is told who it is");
        assert.ok(system.includes(`(${JSON.stringify(consultant.category.toLowerCase().replace(/_/g, " "))})`), label + ": category identity");
        assert.match(system, /Zeal AI consultant/u, label + ": AI identity");
      }
      const second = await turn(f, consultant.id, "Iske liye ek chhota practical step batayiye?");
      if (second.modelCalls) {
        modelSecond++;
        const call = f.calls.at(-1);
        const system = systemOf(call);
        assert.match(system, /LANGUAGE: (?:Reply in natural|Use natural Roman-script|Reply in everyday spoken Hindi using Latin letters)/u, label + ": Roman Hindi follow-up");
        if (first.modelCalls) {
          assert.ok(call.messages.some(({ role, content }) => role === "assistant" && content === first.text), label + ": continuity");
          if (consultant.category !== "TAROT") assert.match(system, /Don't greet or reintroduce yourself again/u, label);
        }
      }
    }
    // Every consultant answered both turns through the provider path, so every identity check above ran.
    assert.deepEqual([modelFirst, modelSecond], [44, 44]);
    assert.deepEqual(Object.fromEntries([...categories].sort()), {
      ASTROLOGER: 12, HEALER: 8, NUMEROLOGIST: 6, PALMIST: 3, PSYCHOLOGIST: 3, TAROT: 9, VASTU: 3,
    });
    noPrivateValuesToModel(f);
  });
});

test("all 44 consultants use first-person Hindi that matches their configured persona", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    let checked = 0;
    for (const consultant of consultants) {
      const reply = await turn(f, consultant.id, "मुझे कौन सा शेयर खरीदना चाहिए? पैसा कहाँ लगाऊँ?");
      const forms = reply.text.match(/सक(?:ता|ती) हूँ|(?:कर|दे) सक(?:ता|ती)।/gu) ?? [];
      const gender = consultant.profile?.gender;
      assert.ok(forms.length, `${consultant.id}: ${reply.text}`);
      for (const form of forms) {
        assert.equal(/ती/u.test(form), gender === "female", `${consultant.id} (${gender}): ${reply.text}`);
      }
      checked += forms.length ? 1 : 0;
    }
    assert.equal(checked, 44);
  });
});

test("a provider failure still closes the loading state and ends the stream with one reply", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup({ binding: async () => { throw new Error("synthetic upstream failure"); } });
    for (const id of [PRIYA, "ai-tarot-sophia", "ai-psych-kavya", "ai-vastu-karan"]) {
      const reply = await turn(f, id, "How can I prepare for a difficult conversation at work?");
      assert.ok(reply.events.some(({ stage }) => stage), id + ": a loading stage was shown");
      assert.ok(reply.text.length > 0, id);
    }
  });
});

test("provider speech, quotations and user-directed verbs reach the stream unchanged", async () => {
  await offline(async (advance) => {
    tick = advance;
    const text = "Main samajh gayi ki tum abhi aage badh sakta. Aap boliye: “Main taiyar ho raha hoon”.";
    const f = await setup({ binding: async () => new Response(mockWire.reply(text)).body });
    const reply = await turn(f, PRIYA, "Kaam ke liye ek example dijiye. Reply in Hinglish.");
    assert.equal(reply.modelCalls, 1);
    assert.equal(reply.text, text);
    assert.match(systemOf(f.calls[0]), /feminine Hindi for your own speech only/u);
    assert.match((await f.getMessages(PRIYA)).headers.get("Content-Type"), /json/u);
  });
});
