// Conversation quality across all 44 consultants (offline audit, 26 Dec 2026): repeat questions, "simple words"
// follow-ups, chart details on request, and the model's own guidance. Before: an astrologer asked the same question
// again answered with a long house-by-house list; a repeated money or numerology question got the identical full
// reply; "simple words mein samjhao" after a chart reading went to the model, which cannot see the chart; career and
// health readings opened with house numbers ("astrology reads your health from your 1st house"). Fictional profile; scripted model.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { productionVars, productionModel } from "./production-env.mjs";

const { worker, ChatRoom } = await bundleWorker();
const consultants = loadCatalog().manifest.consultants;
const profile = { revision: 2, mirror_reconciled: 1, mirrored_revision: 2, consultant_consent: 1, name: "Rahul Fictional",
  dob: "2000-08-15", tob: "10:30", pob: "Delhi, India", latitude: 28.6139, longitude: 77.209, timezone: "Asia/Kolkata" };
const CONSENT = "Confirm: you can use my saved birth details";
const hindi = (c) => c.supportedLanguages.includes("Hindi");
const TURNS = {
  ASTROLOGER: (c) => hindi(c)
    ? [CONSENT, "Mera career kaisa rahega?", "Mera career kaisa rahega?", "Thoda simple words mein samjhao",
      "मेरी सेहत के बारे में कुंडली क्या कहती है?", "Chart details dikhao"]
    : [CONSENT, "How does my career look?", "How does my career look?", "Can you explain that in simple words?",
      "What does my chart say about my health?", "Show me the chart details"],
  NUMEROLOGIST: (c) => hindi(c) ? ["Aman Verma naam ka number kya hai?", "Aman Verma naam ka number kya hai?"]
    : ["What does the name Aman Verma add up to?", "What does the name Aman Verma add up to?"],
  TAROT: (c) => hindi(c) ? ["Kya mera rishta theek hoga? Ek card nikalo", "Kya mera rishta theek hoga? Ek card nikalo"]
    : ["Will my relationship get better? Draw a card", "Will my relationship get better? Draw a card"],
  PALMIST: () => ["Meri heart line chhoti hai, iska kya matlab hai?", "Meri heart line chhoti hai, iska kya matlab hai?"],
  PSYCHOLOGIST: (c) => hindi(c) ? ["Bahut overthinking hoti hai, kya karun?", "Bahut overthinking hoti hai, kya karun?"]
    : ["I keep overthinking everything at night.", "I keep overthinking everything at night."],
  HEALER: (c) => hindi(c) ? ["Neend nahi aati, koi simple tareeka batao", "Neend nahi aati, koi simple tareeka batao"]
    : ["I can't sleep well, any simple practice?", "I can't sleep well, any simple practice?"],
  VASTU: () => ["Ghar ka main gate south mein hai, kya problem hai?", "Ghar ka main gate south mein hai, kya problem hai?"],
};
const BRIEF = /just above, and my answer is there|ऊपर पूछा था, और जवाब वहीं है|upar pucha tha, aur jawab wahin hai/u;
const DETAILS = /\*\*(?:Chart details|चार्ट की जानकारी)\*\*/u;
const REPEAT_NOTE = /asked this same question earlier in this chat/u;
// Owner review 28 Dec 2026: normal answers are plain; details on request.
const JARGON = /\b(?:Sun|Moon|Mercury|Venus|Mars|Jupiter|Saturn|Rahu|Ketu|Aries|Taurus|Gemini|Cancer|Leo|Virgo|Libra|Scorpio|Sagittarius|Capricorn|Aquarius|Pisces)\b|\bD-?\d{1,2}\b|\b(?:house|ghar) \d|\d(?:st|nd|rd|th) house|\b(?:lagna|dasha|mahadasha|antardasha|vimshottari|combust|debilitat\w*|neech|ka malik|ruler of|rules your)\b|\d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4}|विंशोत्तरी|दशा|लग्न|शनि|बुध|का मालिक|घर \d/iu;
const CAUTION = /ishaar|tendenc|not a (?:promise|guarantee)|guarantee nahi|vaad[ae] nahi|वादा नहीं|गारंटी नहीं|संकेत|can't tell you for sure|tay nahi hota|तय नहीं होता/iu;
const sentences = (text) => text.replace(/^\*\*[^\n]+\*\*\n/u, "").split(/(?<=[.?!।])\s+/u).filter(Boolean);

const results = new Map();
await offline(async (advance) => {
  let n = 0;
  for (const c of consultants) {
    const f = await fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(), vars: productionVars(),
      serviceMirror: true, idempotency: true, profile: { ...profile },
      // Each scripted reply differs, so the duplicate-reply guard never stands in for the behaviour under test.
      binding: async () => new Response(mockWire.reply(`Scripted consultant reply number ${++n}.`)).body });
    const replies = [];
    for (const message of TURNS[c.category](c)) {
      for (let k = 0; k < 3; k++) advance();
      await f.refreshAuth();
      const before = f.calls.length;
      const reply = await f.chat(c.id, message);
      assert.equal(reply.status, 200, `${c.id}: ${message}`);
      const call = f.calls[before];
      replies.push({ message, text: reply.text, local: !call, sent: call ? JSON.stringify(call.messages) : "" });
    }
    results.set(c.id, replies);
  }
});
const of = (category) => consultants.filter((c) => c.category === category);

test("all 44 consultants were covered", () => assert.equal(results.size, 44));

test("astrologers: a repeat gets one brief line, 'simple words' restates the reading, details only when asked", () => {
  for (const c of of("ASTROLOGER")) {
    const [, career, repeat, simple, health, details] = results.get(c.id);
    // The first career answer is short, with no chart-details block (Priya live review, 28 Dec 2026).
    // Owner review 28 Dec 2026: normal answers are plain; details on request. The health reading no longer ends with a
    // chart-details block: it is in everyday words, says a chart cannot diagnose, and asks at most one question.
    for (const reply of [career, health]) {
      assert.ok(reply.local, `${c.id}: ${reply.message}`);
      assert.doesNotMatch(reply.text, DETAILS, `${c.id}: no details block in a normal answer\n${reply.text}`);
      assert.doesNotMatch(reply.text, JARGON, `${c.id}: no chart terms in a normal answer\n${reply.text}`);
      assert.ok((reply.text.match(/\?/gu) ?? []).length <= 1, `${c.id}: one question at most\n${reply.text}`);
      assert.match(reply.text, CAUTION, `${c.id}: the reading is not a promise\n${reply.text}`);
    }
    assert.match(health.text, /see a doctor|डॉक्टर से|doctor se/u, `${c.id}: ${health.text}`);
    // Health reads the meaning first, not a house number.
    assert.doesNotMatch(health.text.split("\n")[1], /\b\d{1,2}(?:st|nd|rd|th) house|घर \d|पहला घर/u, `${c.id}: ${health.text}`);
    // The same question again: brief, local, no reading repeated.
    assert.ok(repeat.local, `${c.id}: the repeat is answered locally`);
    assert.match(repeat.text, BRIEF, `${c.id}: brief contextual reply\n${repeat.text}`);
    assert.ok(repeat.text.length < 260 && !/^\*\*/u.test(repeat.text), `${c.id}: no reading in the repeat reply`);
    // "Simple words": the reading's own first sentence and step, short, from the verified chart.
    assert.ok(simple.local, `${c.id}: simple words answered from the reading, not the blind model`);
    assert.match(simple.text, /^\*\*[^\n]+\*\*\n(?:In simple words|Simple words mein|आसान शब्दों में): /u, `${c.id}\n${simple.text}`);
    assert.ok(sentences(simple.text).length <= 3 && simple.text.length < 520, `${c.id}: short (${simple.text.length})\n${simple.text}`);
    assert.ok(career.text.toLowerCase().includes(sentences(simple.text)[0].replace(/^(?:In simple words|Simple words mein|आसान शब्दों में): /u, "").replace(/[.।]$/u, "").slice(0, 40).toLowerCase()),
      `${c.id}: simple words restates the reading\n${simple.text}`);
    // Asked for the chart details: the facts behind the health reading, and nothing else.
    assert.ok(details.local, `${c.id}: details are local`);
    assert.match(details.text, DETAILS, `${c.id}: details shown on request\n${details.text}`);
    assert.ok(details.text.length < 700, `${c.id}: details only\n${details.text}`);
    // The facts behind the health reading: the body and the daily-routine houses.
    assert.match(details.text, /house 1 — [\s\S]*house 6 — /u, `${c.id}: health details\n${details.text}`);
  }
});

test("numerologists: a repeated calculation gets one brief line, not the result again", () => {
  for (const c of of("NUMEROLOGIST")) {
    const [first, repeat] = results.get(c.id);
    assert.match(first.text, /Expression — 34 → 7/u);
    assert.ok(repeat.local);
    assert.match(repeat.text, BRIEF, `${c.id}\n${repeat.text}`);
  }
});

test("model consultants: a repeat asks the model for a brief reply with one new angle; a new tarot draw is not a repeat", () => {
  for (const category of ["PALMIST", "PSYCHOLOGIST", "HEALER", "VASTU", "TAROT"]) {
    for (const c of of(category)) {
      const [first, repeat] = results.get(c.id);
      assert.ok(!first.local && !repeat.local, `${c.id}: both go to the consultant`);
      assert.doesNotMatch(first.sent, REPEAT_NOTE, `${c.id}: the first question is not a repeat`);
      // A repeated draw request draws again (a new reading); any other repeat gets the brief-reply note.
      if (/Tarot intent: draw/u.test(repeat.sent)) assert.doesNotMatch(repeat.sent, REPEAT_NOTE, `${c.id}: another draw is a new reading`);
      else assert.match(repeat.sent, REPEAT_NOTE, `${c.id}: the repeat note is sent`);
      // Every model reply is asked to be brief and to explain jargon in everyday words.
      assert.match(first.sent, /Be brief \(3-6 sentences\)|Keep replies short/u, `${c.id}: brevity guidance`);
      assert.match(first.sent, /explain jargon in everyday words|explain it in a few everyday words/u, `${c.id}: jargon guidance`);
    }
  }
});
