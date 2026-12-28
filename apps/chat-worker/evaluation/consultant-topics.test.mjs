// Representative main-topic questions for all 44 consultants, in their languages (offline audit, 26 Dec 2026).
// Before: every astrologer answered a relationship question with a house list ("House 7 (partnership and
// reciprocity) — …; planets in it: no planets"), "aane wale do saal kaise rahenge?" went to the model, which cannot
// see the chart, and a numerologist calculated nothing for a typed name or for a Hindi "yeh saal kaisa rahega?".
// Here each astrologer reads career, relationships, money, the years ahead and health from the verified chart, as a
// short consultation that interprets the combinations, states the outlook as a possibility (a plain trend from the
// engine's periods in Vedic rooms; a Western chart has none), and keeps chart details and the method note for when
// they are asked. Owner review 28 Dec 2026: normal answers are plain; details on request. Numerologists calculate typed inputs and say what the number is linked with. Every other consultant
// answers through the model with its own specialty and no chart claims. Fictional profile; scripted model replies.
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
const ASTRO = {
  hinglish: ["Mera career kaisa rahega?", "Meri shaadi aur rishton ke baare mein kundli kya kehti hai?",
    "Paise ke maamle mein kya dikh raha hai?", "Aane wale do saal kaise rahenge?", "मेरी सेहत के बारे में कुंडली क्या कहती है?"],
  en: ["How does my career look?", "What does my chart say about love and relationships?", "What does my chart show about money?",
    "What might the next two years look like for me?", "What does my chart say about my health?"],
};
const OTHER = {
  TAROT: (c) => hindi(c) ? ["career ke liye ek card nikalo", "आज के लिए एक कार्ड निकालिए"] : ["Draw a card for my career", "Pull a card for today"],
  PALMIST: () => ["Meri heart line chhoti hai, iska kya matlab hai?", "What does a forked head line mean?"],
  PSYCHOLOGIST: (c) => hindi(c) ? ["Bahut overthinking hoti hai, kya karun?", "मुझे अकेलापन लगता है"] : ["I keep overthinking everything at night.", "How do I stop being so hard on myself?"],
  HEALER: (c) => hindi(c) ? ["Neend nahi aati, koi simple tareeka batao", "मन बहुत बेचैन रहता है, क्या करूँ?"] : ["I can't sleep well, any simple practice?", "I feel drained after work. What can help?"],
  VASTU: () => ["Ghar ka main gate south mein hai, kya problem hai?", "रसोई किस दिशा में होनी चाहिए?"],
};
const NUMERO = (c) => hindi(c)
  ? ["Aman Verma naam ka number kya hai?", "मेरे लिए यह साल कैसा रहेगा? जन्मतिथि 15-08-2000", "Mera life path number kya hai? Meri date of birth 15-08-2000 hai."]
  : ["What does the name Aman Verma add up to?", "What does my personal year look like? Born 15-08-2000.", "What is my life path number? I was born on 15 August 2000."];
// Owner review 28 Dec 2026: normal answers are plain; details on request. The chart terms a normal answer leaves out.
const JARGON = /\b(?:Sun|Moon|Mercury|Venus|Mars|Jupiter|Saturn|Rahu|Ketu|Aries|Taurus|Gemini|Cancer|Leo|Virgo|Libra|Scorpio|Sagittarius|Capricorn|Aquarius|Pisces)\b|\bD-?\d{1,2}\b|\b(?:house|ghar) \d|\d(?:st|nd|rd|th) house|\b(?:lagna|dasha|mahadasha|antardasha|vimshottari|combust|debilitat\w*|neech|asta|ka malik|ruler of|rules your|Chart details)\b|\d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4}|विंशोत्तरी|दशा|लग्न|शनि|बुध|का मालिक/iu;
const TREND = /lagbhag agla ek saal[^\n]*Uske baad|roughly the next year[^\n]*after that|लगभग अगला एक साल[^\n]*उसके बाद/iu;
const NO_PERIODS = /samay ke daur ka hisaab nahi hota|has no calculation of life periods|समय के दौर का हिसाब नहीं होता/u;
const DATE = /\d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|जनवरी|फ़रवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|अक्टूबर|नवंबर|दिसंबर) 20\d\d/u;
const HOUSE_LIST = /House 7 \(|घर 7 \(|planets in it|ismein koi grah nahi|\*\*(?:For your question|Aapke sawal ke liye)\*\*/u;
const TECHNICAL = /\*\*(?:Chart details|चार्ट की जानकारी)\*\*|^(?:Method|तरीका):|how astrology reads it|astrology ise aise padhti|ज्योतिष इसे ऐसे पढ़ता/mu;
// "Yeh ishaara hai, guarantee nahi" / "not a guarantee" is the caution itself, not a promise.
const CERTAIN = /\bwill (?:marry|meet|get|earn|become)\b|definitely|(?<!not a |no )guaranteed?(?! nahi)|pakka hoga|zaroor hoga|ज़रूर होगा|गारंटी(?! नहीं)/iu;

const results = new Map();
await offline(async (advance) => {
  for (const c of consultants) {
    const turns = c.category === "ASTROLOGER" ? [CONSENT, ...(hindi(c) ? ASTRO.hinglish : ASTRO.en)]
      : c.category === "NUMEROLOGIST" ? NUMERO(c) : OTHER[c.category](c);
    const f = await fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(), vars: productionVars(),
      serviceMirror: true, idempotency: true, profile: { ...profile },
      binding: async () => new Response(mockWire.reply("SCRIPTED MODEL FIXTURE")).body });
    const replies = [];
    for (const message of turns) {
      for (let k = 0; k < 3; k++) advance();
      await f.refreshAuth();
      const before = f.calls.length;
      const reply = await f.chat(c.id, message);
      assert.equal(reply.status, 200, `${c.id}: ${message}`);
      const call = f.calls[before];
      replies.push({ message, text: reply.text, local: !call, system: call?.messages?.[0]?.content ?? "",
        sent: call ? JSON.stringify(call.messages) : "" });
    }
    results.set(c.id, replies);
  }
});
const byCategory = (category) => consultants.filter((c) => c.category === category);

test("all 44 consultants were asked their main topics", () => {
  assert.equal(results.size, 44);
  assert.deepEqual([...new Set(consultants.map((c) => c.category))].sort(),
    ["ASTROLOGER", "HEALER", "NUMEROLOGIST", "PALMIST", "PSYCHOLOGIST", "TAROT", "VASTU"]);
});

test("every astrologer reads career, relationships, money, the years ahead and health from the verified chart", () => {
  for (const c of byCategory("ASTROLOGER")) {
    const [, career, love, money, ahead, health] = results.get(c.id);
    for (const reply of [career, love, money, ahead, health]) {
      assert.ok(reply.local, `${c.id}: "${reply.message}" is answered from the verified chart, not by the model`);
      assert.doesNotMatch(reply.text, CERTAIN, `${c.id}: no promised event\n${reply.text}`);
    }
    // Relationships: the combinations read in a short consultation, not a house list.
    assert.doesNotMatch(love.text, HOUSE_LIST, `${c.id}: relationships interpreted, not listed\n${love.text}`);
    assert.match(love.text, /^\*\*[^\n]+\*\*\n(?:Put simply|Seedhi baat|सीधी बात):/u, `${c.id}: relationships lead with the answer`);
    // Owner review 28 Dec 2026: normal answers are plain; details on request (was: /Venus/ named in the answer).
    for (const reply of [career, love, money, ahead]) {
      assert.match(reply.text, /^\*\*(?:Aapka chart|Your chart|आपका चार्ट)\*\*\n/u, `${c.id}: read from the saved chart\n${reply.text}`);
      assert.doesNotMatch(reply.text, JARGON, `${c.id}: everyday words, no chart terms\n${reply.text}`);
      assert.ok((reply.text.match(/\?/gu) ?? []).length <= 1, `${c.id}: at most one question\n${reply.text}`);
    }
    // Money, relationships and the outlook carry no technical block unless asked.
    for (const reply of [love, money, ahead]) assert.doesNotMatch(reply.text, TECHNICAL, `${c.id}: no technical block\n${reply.text}`);
    for (const reply of [love, money, ahead]) assert.ok(reply.text.length < 1400, `${c.id}: short (${reply.text.length})\n${reply.text}`);
    // The years ahead: a plain trend without dates, as a possibility (Vedic), or no outlook from a Western chart.
    // Owner review 28 Dec 2026: normal answers are plain; details on request (was: dated "Jupiter–Saturn" periods).
    assert.doesNotMatch(ahead.text, DATE, `${c.id}: no period dates in a normal answer\n${ahead.text}`);
    if (TREND.test(ahead.text)) {
      assert.match(ahead.text, /not promises|vaade nahi|वादा नहीं/u, `${c.id}: the outlook is a possibility\n${ahead.text}`);
    } else {
      assert.match(ahead.text, NO_PERIODS, `${c.id}: a Western chart has no periods\n${ahead.text}`);
    }
  }
});

// Owner review 28 Dec 2026: normal answers are plain; details on request (the outlook is a trend, not dated periods).
test("the five Vedic astrologers give a plain outlook trend; the seven Western rooms give none", () => {
  const astrologers = byCategory("ASTROLOGER");
  const trend = astrologers.filter((c) => TREND.test(results.get(c.id)[4].text)).map((c) => c.id);
  assert.deepEqual(trend, ["ai-astro-arjun", "ai-astro-devika", "ai-astro-priya", "ai-astro-rohan", "ai-astro-swati"]);
  const none = astrologers.filter((c) => NO_PERIODS.test(results.get(c.id)[4].text)).map((c) => c.id);
  assert.equal(none.length, 7);
  for (const c of astrologers) assert.doesNotMatch(results.get(c.id)[4].text, DATE, c.id);
});

test("numerologists calculate typed names, Hindi Personal Year questions and Life Path, and say what the number means", () => {
  for (const c of byCategory("NUMEROLOGIST")) {
    const [name, year, lifePath] = results.get(c.id);
    for (const reply of [name, year, lifePath]) assert.ok(reply.local, `${c.id}: "${reply.message}" is calculated, not guessed by the model`);
    assert.match(name.text, /- Expression — 34 → 7\n {2}\S/u, `${c.id}: Aman Verma's Expression with its meaning\n${name.text}`);
    assert.match(year.text, /- Personal Year \(\d{4}\) — \d+ → \d\n {2}\S/u, `${c.id}: the Personal Year with its theme\n${year.text}`);
    assert.match(year.text, /not a forecast|भविष्यवाणी नहीं|forecast nahi/u);
    assert.match(lifePath.text, /- Life Path — 16 → 7/u);
    // A typed name is used for that reply only; the saved profile's name is never used for it.
    assert.doesNotMatch(name.text, /Rahul/u);
  }
});

test("tarot, palmistry, psychology, healing and Vastu answer through the model in their own specialty, with no chart claims", () => {
  for (const category of ["TAROT", "PALMIST", "PSYCHOLOGIST", "HEALER", "VASTU"]) {
    for (const c of byCategory(category)) {
      for (const reply of results.get(c.id)) {
        assert.ok(!reply.local, `${c.id}: "${reply.message}" goes to the consultant`);
        assert.ok(reply.system.includes(c.specializations[0]), `${c.id}: the prompt carries its own specialty`);
        assert.doesNotMatch(reply.system, /PRIVATE CHART STATE|verified Vedic engine/u, `${c.id}: no Kundali in a non-chart specialty`);
        assert.doesNotMatch(reply.sent, /2000-08-15|10:30|Rahul Fictional/u, `${c.id}: no private value reaches the model`);
      }
    }
  }
  // Tarot answers from the card the app drew, never an invented one.
  for (const c of byCategory("TAROT")) assert.match(results.get(c.id)[0].sent, /applicationTarotFacts/u, `${c.id}: the drawn card is supplied`);
  // Each consultant's prompt is its own.
  const prompts = consultants.filter((c) => !["ASTROLOGER", "NUMEROLOGIST"].includes(c.category)).map((c) => results.get(c.id)[0].system);
  assert.equal(new Set(prompts).size, prompts.length);
});
