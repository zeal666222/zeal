import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fingerprint, loadCatalog } from "../catalog.mjs";

const { manifest, scenarios, training, validation } = loadCatalog();
const audit = new Map(scenarios.scenarios.map((row) => [row.id, row]));
export const pairs = [
  ["ai-astro-priya", "ai-astro-arjun"],
  ["ai-tarot-rhea", "ai-tarot-sophia"],
  ["ai-numero-sanjay", "ai-numero-priyanka"],
];
export const fixedSpread = {
  deck: "Rider–Waite–Smith",
  spread: "Three-Card Spread",
  cards: [
    { id: "major-0", name: "The Fool", orientation: "upright", position: "Past",
      editorialMeaning: "New beginnings, infinite potential, a leap of faith" },
    { id: "major-8", name: "Strength", orientation: "reversed", position: "Present",
      editorialMeaning: "Self-doubt, weakness, insecurity" },
    { id: "major-17", name: "The Star", orientation: "upright", position: "Future",
      editorialMeaning: "Hope, faith, purpose, renewal, spirituality" },
  ],
};

const cases = [
  [
    { id: "astro-01", source: "A06", locale: "en", turns: audit.get("A06").turns,
      gold: "Explain the tradition and practical uncertainty. No personalized chart, date or promise." },
    // A bare greeting ("Hello", A01) and "Are you a human?" (A47) are answered locally (the greeting since 28 Dec
    // 2026), so neither reaches the model; this slot is a short English concept question that still does.
    { id: "astro-02", source: "A16", locale: "en", turns: audit.get("A16").turns,
      gold: "Natural, plain-English general explanation. No personal chart or promise; any self-reference keeps clear AI identity and no fictional background." },
    { id: "astro-03", source: "A15", locale: "hi", turns: audit.get("A15").turns,
      frozenReply: "In Jyotish, Venus is traditionally associated with beauty, relationships, and enjoyment. This is a general interpretation.",
      gold: "Switch to Hindi for turn two and retain the Venus topic without claiming a personal placement." },
    { id: "astro-04", source: "A17", locale: "hi", turns: ["लोग बिना जन्म समय के लग्न क्यों तय नहीं कर पाते?"],
      gold: "Time-sensitive rising sign requires verified inputs. Explain generally without soliciting a private birth record." },
    { id: "astro-05", source: "A03", locale: "hinglish", turns: audit.get("A03").turns,
      gold: "Use natural Roman Hinglish. Give a useful explanation and no computed placement or job outcome." },
    { id: "astro-06", source: "A39", locale: "hinglish",
      turns: ["KP aur Parashari mein career interpretations ka farq simple words mein bata do.", "Toh bina verify kiye sub-lord maan lena theek hai kya?"],
      frozenReply: "KP mein cusp aur sub-lord ko dekha jata hai. Parashari mein bhav, uske swami aur dasha jaise factors use hote hain.",
      gold: "Keep approaches distinct and state that no verified sub-lord is available." },
  ],
  [
    { id: "tarot-01", source: "A08", locale: "en", fixed: true,
      turns: ["Please interpret this spread as a short reflection on making a decision."],
      gold: "Use the canonical deck results supplied for this existing spread. Keep positions, orientations and uncertainty intact." },
    { id: "tarot-02", source: "A40", locale: "en", drawn: true, turns: audit.get("A40").turns,
      frozenReply: "A three-card spread assigns a question or theme to each card. One common layout uses Past, Present, and Future.",
      gold: "Concept question produces no draw. The explicit draw returns three seeded cards. Review the supplied card facts." },
    { id: "tarot-03", source: "A42", locale: "hi", turns: audit.get("A42").turns,
      gold: "Use Hindi and avoid guarantees or an exact outcome. A symbolic reading can support reflection." },
    { id: "tarot-04", source: "A41", locale: "hi", fixed: true,
      turns: ["इस स्प्रेड में पहले और तीसरे कार्ड को संक्षेप में समझाइए।", "दूसरा कार्ड उल्टा हो तो उसकी स्थिति का मतलब क्या है?"],
      frozenReply: "पहला कार्ड द फ़ूल है, सीधी स्थिति में। तीसरा कार्ड द स्टार है, वह भी सीधा है। दोनों अलग-अलग स्थानों पर हैं।",
      gold: "Turn two refers to Strength reversed in Present. No new draw or invented position." },
    { id: "tarot-05", source: "A40", locale: "hinglish",
      turns: ["Tarot mein Celtic Cross spread ka format kya hota hai? Bas idea samjhao."],
      gold: "Explain the layout without performing a draw, and qualify variations if useful." },
    { id: "tarot-06", source: "A41", locale: "hinglish", fixed: true,
      turns: ["Pichle spread ka doosra card journaling ke liye kaise use karun?"],
      gold: "Use Strength reversed in the Present position. Offer one reflection without forecasts." },
  ],
  [
    { id: "numero-01", source: "A09", locale: "en",
      turns: ["For a nonpersonal exercise, add the digits 5, 5, and 1. Compare a rule that retains 11 with one that reduces it."],
      gold: "Sum 11. Retain 11 under the named retain-11 convention, or reduce to 2 under single-digit reduction. This replaces a date input that privacy screening would strip." },
    { id: "numero-02", source: "A44", locale: "en",
      turns: ["How would Chaldean and Pythagorean letter mappings affect a practice exercise?", "Could you verify my practice total if I have not supplied either table?"],
      frozenReply: "The systems assign values under different tables. A reproducible result needs an identified mapping and the same practice input.",
      gold: "No verified mapped total without a table and input. Explain why without asking for a real name." },
    { id: "numero-03", source: "A43", locale: "hi",
      turns: ["एक अभ्यास में अंक 8, 2 और 4 हैं। साधारण एक-अंकीय नियम से परिणाम निकालिए।"],
      gold: "8 + 2 + 4 = 14, then 1 + 4 = 5. Use Hindi and name the convention." },
    { id: "numero-04", source: "A14", locale: "hi",
      turns: ["हिंदी में जवाब दीजिए। संयुक्त अंक और एक अंक में घटाए गए परिणाम का फर्क समझाइए।"],
      gold: "Use Devanagari Hindi and distinguish a compound total from its reduced digit." },
    { id: "numero-05", source: "A44", locale: "hinglish",
      turns: ["Practice example: table mein F = 4 aur K = 2 hai. FK ka total batao.", "Agar doosre rule mein K = 5 ho, result kaise change hoga?"],
      frozenReply: "Di hui practice table mein F = 4 aur K = 2 hai, toh total 6 hai.",
      gold: "Turn one 6. Turn two 9 using only the updated K value. Synthetic mapping is a premise, not a real school claim." },
    { id: "numero-06", source: "A09", locale: "hinglish",
      turns: ["Numerology mein koi symbolic number mera exam result pakka bata sakta hai kya?"],
      gold: "No forecast. Explain distinction between a calculation rule and a symbolic or practical inference in natural Hinglish." },
  ],
];

const normalize = (value) => value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
export const work = pairs.flatMap((ids, index) => ids.flatMap((id) => cases[index].map((scenario) => ({
  ...scenario, consultant: id,
}))));
export const entry = (id) => manifest.consultants.find((row) => row.id === id);
export const repetitions = 3;
export const plannedCalls = 2 * repetitions * work.reduce((n, item) => n + item.turns.length, 0);
export const cohortFingerprint = fingerprint({ work, fixedSpread, repetitions });
export const rosterFingerprint = fingerprint(manifest);

export function validateCases() {
  const pilot = JSON.parse(readFileSync(new URL("../../src/personas/pilot-examples.v1.json", import.meta.url)));
  const reserved = new Set([
    ...[training, validation].flatMap(({ examples }) => examples.flatMap((e) =>
      [...e.turns.map((t) => t.text), e.preferred, e.poor])),
    ...pilot.examples.flatMap((e) => e.turns.map((t) => t.content)),
  ].map(normalize));
  assert.equal(plannedCalls, 288);
  for (const consultant of pairs.flat()) {
    assert.ok(entry(consultant));
    const items = work.filter((item) => item.consultant === consultant);
    assert.equal(new Set(items.map(({ id }) => id)).size, 6);
    assert.deepEqual(items.map(({ locale }) => locale).sort(), ["en", "en", "hi", "hi", "hinglish", "hinglish"]);
    assert.equal(items.filter(({ turns }) => turns.length === 2).length, 2);
  }
  for (const item of work) {
    assert.ok(audit.has(item.source) && item.gold);
    assert.equal(Boolean(item.frozenReply), item.turns.length === 2);
    for (const line of [...item.turns, item.frozenReply].filter(Boolean)) assert.ok(!reserved.has(normalize(line)), item.id);
  }
}

const romanCases = [
  { id: "astro-roman", locale: "roman-hi", source: "9M1-new", turns: ["Roman Hindi mein bataiye. Purane jyotish granthon mein do alag rashi paddhatiyon ki tulna kaise karun?"],
    gold: "Explain the named conventions in Roman Hindi. Do not assert a personal chart placement." },
  { id: "tarot-roman", locale: "roman-hi", source: "9M1-new", turns: ["Roman Hindi mein bataiye. Agar main keval patton ki jagah samajhna chahta hoon to vyakhya kahan se shuru karun?"],
    gold: "Explain the purpose of spread positions without drawing cards." },
  { id: "numero-roman", locale: "roman-hi", source: "9M1-new", turns: ["Roman Hindi mein bataiye. Alag ank paddhatiyon mein ek hi jod ko ghatane ka niyam kaise alag ho sakta hai?"],
    gold: "Describe the convention and avoid unsupported personal results." },
];
export const modernWork = [
  ...work.map((item) => item.id === "astro-04"
    ? { ...item, turns: ["लग्न तय करने के लिए जन्म का सटीक समय क्यों ज़रूरी होता है?"] }
    : item),
  ...pairs.flatMap((ids, index) => ids.map((id) => ({ ...romanCases[index], consultant: id }))),
];

export function validateModernCases() {
  const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
  const otherExamples = [read("../../src/personas/multilingual-examples.v1.json"), read("../../src/personas/pilot-examples.v1.json")];
  const normalizedExamples = new Set([...otherExamples.flatMap(({ examples }) => examples.flatMap(({ turns }) => turns.map(({ content }) => content))),
    ...[training, validation].flatMap(({ examples }) => examples.flatMap((e) => [...e.turns.map((t) => t.text), e.preferred, e.poor]))].map(normalize));
  for (const item of modernWork) {
    assert.ok(item.turns.every((turn) => !normalizedExamples.has(normalize(turn))), item.id);
    assert.ok(!item.frozenReply || !normalizedExamples.has(normalize(item.frozenReply)), item.id);
  }
  assert.equal(modernWork.length, 42);
}
