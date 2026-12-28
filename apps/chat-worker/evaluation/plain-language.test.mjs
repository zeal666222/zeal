// Plain-language regression set: the 42 questions of the offline language audit (26 Dec), across topics and languages.
// The audit found that local astrology replies used stiff headings ("Calculated placements", "Traditional Jyotish
// interpretation"), unglossed jargon and repeated D1/D10 lists; that a health, stress or mother question received the
// generic lagna-and-Moon overview (the mother from the 7th house of partners); and that prompts and few-shot examples
// taught a formal register (kripya, charcha, vishleshan, paramparik, परंपरागत, "I'd be happy to").
// Questions 1–24 are asked of two Vedic (Arjun, Priya) and two Western (Ananya, Emma) astrologers with a fictional
// profile; 25–42 of the other categories. Every model reply is a scripted fixture: no inference, no network.
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { productionVars, productionModel } from "./production-env.mjs";

const { worker, ChatRoom, personaDraftFor } = await bundleWorker();
const consultants = loadCatalog().manifest.consultants;
const PRIVATE = ["2000-08-15", "15 August 2000", "10:30", "Delhi", "Rahul Fictional", "28.61", "77.20"];
const profile = { revision: 2, mirror_reconciled: 1, mirrored_revision: 2, consultant_consent: 1, name: "Rahul Fictional",
  dob: "2000-08-15", tob: "10:30", pob: "Delhi, India", latitude: 28.6139, longitude: 77.209, timezone: "Asia/Kolkata" };
const SCRIPTED = "SCRIPTED MODEL FIXTURE";

// The audit's astrology questions: [topic, English, Hinglish, Hindi].
const ASTROLOGY = [
  ["career", "How does my career look?", "Mera career kaisa rahega?", "मेरा करियर कैसा रहेगा?"],
  ["decision", "Should I switch jobs this year?", "naukri badlu kya abhi?", "क्या मुझे अभी नौकरी बदलनी चाहिए?"],
  ["money", "Will money stay tight for me?", "paise ki tangi kab tak rahegi", "क्या पैसों की दिक्कत बनी रहेगी?"],
  ["marriage", "When will I get married?", "shaadi kab tak hogi meri", "मेरी शादी कब होगी?"],
  ["mother", "What does my chart say about my mother?", "mummy ke saath relation kaisa hai chart mein", "माँ के साथ मेरा रिश्ता कुंडली में कैसा है?"],
  ["studies", "Will I do well in my exams?", "padhai mein mann nahi lagta, kya karu", "पढ़ाई में मन नहीं लगता, क्या करूँ?"],
  ["stress", "I feel stressed all the time, what does my chart say?", "bahut tension rehti hai yaar", "मुझे बहुत तनाव रहता है"],
  ["term", "What is a nakshatra?", "dasha kya hoti hai simple mein batao", "लग्न क्या होता है?"],
];
const LANGS = ["en", "hinglish", "hi"];
// Which questions the app answers itself from the verified chart; the rest are conversation for the model.
// "shaadi kab tak hogi meri" gets the local no-dates limit. "mummy ke saath…" names no "my": whose chart is unclear.
// Marriage timing in every language is answered from the verified chart (Priya production case, 28 Dec 2026).
const LOCAL = new Set(["career:en", "career:hinglish", "career:hi", "marriage:en", "marriage:hinglish", "marriage:hi", "mother:en", "mother:hi", "stress:en",
  // A job-change decision is weighed against the saved chart (owner decision, 28 Dec 2026).
  "decision:en", "decision:hinglish", "decision:hi"]);
// What the first sentence must be about.
const TOPIC_FIRST = {
  career: /career|करियर/iu, mother: /mother|माँ/iu, stress: /tense|tension|peace of mind/iu,
  marriage: /tareekh|date|तारीख/iu,
};

// Stiff headings and chart dumps the audit flagged; only the chart header and the details footer are bold lines.
const STIFF = /Calculated placements|Traditional Jyotish interpretation|Western symbolic interpretation|Paramparik Jyotish|पारंपरिक ज्योतिष|गणना से प्राप्त|Ganana se mili|\*\*Mahadasha|\*\*D\d+ · |Chart basis|\*\*For your question\*\*/u;
const BOLD_ALLOWED = new Set(["**Your chart**", "**Aapka chart**", "**आपका चार्ट**", "**Chart details**", "**चार्ट की जानकारी**"]);
// Formal or stock wording, in the reply body and in the shipped few-shot examples.
const FORMAL = /\b(?:kripya|krupya|charcha|khed|vishleshan|paramparik|sthitiyan|vyakhya|sambhavna|paddhati|I'd be happy to|navigate|journey|energies|delve)\b|कृपया|विश्लेषण|खेद|परंपरागत|पारंपरिक|व्याख्या|संभावना|शब्दावली|चंद्रमार्ग/iu;
// Astrology terms a reply may use only with a plain gloss next to them.
const HEAVY = /\b(?:mahadasha|antardasha|navam(?:s|sh)a|dasham(?:s|sh)a|combust|asta|debilitated|neech|exalted|uchch|upachaya|kendra|trikona|drishti|karaka|bhava?|lagna|ayanamsa|nakshatra|vargottama|cusps?)\b|महादशा|अंतर्दशा|नवांश|दशमांश|अस्त|नीच|उच्च|उपचय|केंद्र|त्रिकोण|दृष्टि|कारक|भाव|लग्न|अयनांश|नक्षत्र|वर्गोत्तम/giu;
const glossed = (body, index, length) => {
  const before = body.slice(Math.max(0, index - 40), index);
  const after = body.slice(index + length, index + length + 24);
  return /\([^)]*$/u.test(before) || /^\s*\(/u.test(after) || /["“']$/u.test(before) || /(?:call this|kehte hain|कहते हैं)/iu.test(before + after);
};
// Owner review 28 Dec 2026: normal answers are plain; details on request. The chart terms a plain answer leaves out.
const JARGON = /\b(?:Sun|Moon|Mercury|Venus|Mars|Jupiter|Saturn|Rahu|Ketu|Aries|Taurus|Gemini|Cancer|Leo|Virgo|Libra|Scorpio|Sagittarius|Capricorn|Aquarius|Pisces)\b|\bD-?\d{1,2}\b|\b(?:house|ghar) \d|\d(?:st|nd|rd|th) house|\b(?:lagna|dasha|mahadasha|antardasha|vimshottari|combust|debilitat\w*|neech|ka malik|ruler of|rules your|Chart details|Method)\b|\d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4}|\b20\d\d\b|विंशोत्तरी|दशा|लग्न|शनि|बुध|का मालिक|(?:घर|भाव) \d/iu;
// A plain answer still reads something from the chart: a sentence about the chart beyond naming which house is looked at.
const WHICH_HOUSE = /through the house of|wala (?:house|ghar) dekha jata hai|वाला घर देखा जाता है/u;
const readsFromChart = (paragraph) => paragraph.split(/(?<=[.।!?])\s+/u)
  .some((sentence) => /chart|kundali|कुंडली|चार्ट/iu.test(sentence) && !WHICH_HOUSE.test(sentence));
const bodyOf = (text) => text.split(/\n\*\*(?:Chart details|चार्ट की जानकारी)\*\*/u)[0];

const originalFetch = globalThis.fetch;
async function ask(consultant, question) {
  let result;
  await offline(async (advance) => {
    globalThis.fetch = async (input) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.pathname === "/rest/v1/BirthProfile") return Response.json([]);
      if (url.pathname === "/rest/v1/rpc/mirror_chat_birth_profile") return Response.json(true);
      return new Response("unexpected", { status: 500 });
    };
    const f = await fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(), vars: productionVars(),
      serviceMirror: true, idempotency: true, profile: { ...profile },
      binding: async () => new Response(mockWire.reply(SCRIPTED)).body });
    for (const message of ["Confirm: you can use my saved birth details", question]) {
      advance(); await f.refreshAuth();
      const before = f.calls.length;
      const reply = await f.chat(consultant, message);
      assert.equal(reply.status, 200, message);
      if (message === question) result = { text: reply.text, call: f.calls[before], local: f.calls.length === before };
    }
    for (const call of f.calls) for (const value of PRIVATE) assert.equal(JSON.stringify(call.messages).includes(value), false, value);
  });
  globalThis.fetch = originalFetch;
  return result;
}
const promptOf = (call) => call.messages.map(({ content }) => typeof content === "string" ? content : JSON.stringify(content)).join("\n");
const LANGUAGE_RULE = {
  en: /LANGUAGE: Use plain, everyday English, not stock phrases\./u,
  hi: /LANGUAGE: Use everyday spoken Hindi in Devanagari, not Sanskritized words/u,
  roman: /LANGUAGE: (?:Use everyday Roman-script Hindi mixed with English|Reply in everyday spoken Hindi using Latin letters), not formal words like kripya or charcha\./u,
};
const ruleFor = (lang) => LANGUAGE_RULE[lang === "hinglish" ? "roman" : lang];
const EVERYDAY = /Use everyday words/u;

function checkLocal(text, topic, lang, label) {
  for (const value of PRIVATE) assert.equal(text.includes(value), false, `${label}: ${value}`);
  assert.doesNotMatch(text, /SCRIPTED MODEL FIXTURE/u, label);
  assert.doesNotMatch(text, STIFF, label);
  assert.doesNotMatch(text, FORMAL, label);
  for (const line of text.match(/^\*\*[^*\n]+\*\*$/gmu) ?? []) assert.ok(BOLD_ALLOWED.has(line), `${label}: heading ${line}`);
  // Each chart is named once at most: no repeated D1/D10 lists.
  for (const chart of ["D1 · Rashi", "D10 · Dashamsha", "D9 · Navamsha"]) {
    assert.ok((text.split(chart).length - 1) <= 1, `${label}: ${chart} repeated`);
  }
  // Owner review 28 Dec 2026: normal answers are plain; details on request.
  assert.doesNotMatch(text, JARGON, `${label}: ${text.match(JARGON)?.[0]}`);
  assert.doesNotMatch(text, /\*\*(?:Chart details|चार्ट की जानकारी)\*\*/u, label);
  const body = bodyOf(text);
  // Language: a Hindi question gets Devanagari prose; English and Hinglish get none.
  const letters = body.replace(/\*\*[^*]+\*\*/gu, "").match(/\p{L}/gu) ?? [];
  const devanagari = letters.filter((ch) => /\p{Script=Devanagari}/u.test(ch)).length / letters.length;
  if (lang === "hi") assert.ok(devanagari > 0.6, `${label}: ${devanagari.toFixed(2)} Devanagari`);
  else assert.equal(devanagari, 0, `${label}: Devanagari in a ${lang} reply`);
  if (lang === "hinglish") assert.match(body, /\b(?:hai|hain|mein|aap|aapka|aapki|aapke|nahi)\b/u, label);
  // At most one question back to the seeker.
  assert.ok((body.match(/\?/gu) ?? []).length <= 1, `${label}: more than one question`);
  // The asked topic comes first.
  const first = body.replace(/^\*\*[^*]+\*\*\n/u, "").split("\n\n")[0];
  if (TOPIC_FIRST[topic]) assert.match(first, TOPIC_FIRST[topic], `${label}: first paragraph is off-topic`);
  // Few heavy terms, each glossed where it is used (the career reading explains a few more, all glossed).
  const terms = new Map();
  for (const match of body.matchAll(HEAVY)) {
    const key = match[0].toLowerCase();
    terms.set(key, (terms.get(key) ?? false) || glossed(body, match.index, match[0].length));
  }
  assert.ok(terms.size <= (topic === "career" ? 5 : 2), `${label}: ${[...terms.keys()].join(", ")}`);
  for (const [term, isGlossed] of terms) assert.ok(isGlossed, `${label}: "${term}" is never explained`);
}

// The audit's questions 25–42, for the other categories, follow-ups and language switches. This runs first: the
// fixture's provider rate limit is module state, so after the astrology rooms below later model turns are throttled.
const OTHERS = [
  ["ai-numero-sanjay", ["mera lucky number kya hai"], "roman"],
  ["ai-numero-sanjay", ["Life path number kaise nikalte hain?"], "roman"],
  ["ai-numero-lakshmi", ["मेरे नाम का अंक क्या कहता है?"], "hi"],
  ["ai-tarot-maya", ["career ke liye ek card nikalo"], "roman"],
  ["ai-tarot-luna", ["Draw a card about my relationship, I'm confused"], "en"],
  ["ai-tarot-pooja", ["आज के लिए एक कार्ड निकालिए"], "hi"],
  ["ai-palm-vidya", ["heart line aur head line mein kya fark hai"], "roman"],
  ["ai-palm-tara", ["What does a broken life line mean?"], "en"],
  ["ai-vastu-nisha", ["ghar ka main gate south mein hai, problem hai kya?"], "roman"],
  ["ai-vastu-pratap", ["पढ़ाई की टेबल किस दिशा में रखें?"], "hi"],
  ["ai-healer-aisha", ["neend nahi aati, koi simple tareeka batao"], "roman"],
  ["ai-reiki-elena", ["What are chakras, in simple words?"], "en"],
  ["ai-psych-alexander", ["I keep overthinking about my breakup"], "en"],
  ["ai-psych-kavya", ["मुझे अकेलापन लगता है"], "hi"],
  ["ai-tarot-zara", ["KYA MERA FUTURE ACHHA HAI??"], "roman"],
  ["ai-astro-arjun", ["What is a nakshatra?", "bhai simple mein samjhao"], "roman"],
  ["ai-astro-arjun", ["What is a nakshatra?", "Explain that in simple Hindi"], "hi"],
  // "thanks, ek practical tip do" is inferred as English (two English words to one Hindi): see the report.
  ["ai-healer-arvind", ["neend nahi aati", "thanks, ek practical tip do"], undefined],
];

test("questions 25–42: every model request carries the plain-language rule for its language, and consultants stay distinct", async () => {
  const prompts = new Map();
  const localOnly = [];
  for (const [consultant, turns, lang] of OTHERS) {
    await offline(async (advance) => {
      const f = await fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(), vars: productionVars(),
        binding: async () => new Response(mockWire.reply(SCRIPTED)).body });
      for (const message of turns) {
        advance(); await f.refreshAuth();
        const before = f.calls.length;
        const reply = await f.chat(consultant, message);
        assert.equal(reply.status, 200, message);
        assert.doesNotMatch(reply.text, FORMAL, `${consultant} "${message}": ${reply.text.match(FORMAL)?.[0]} in ${reply.text.slice(0, 160)}`);
        const call = f.calls[before];
        if (message !== turns.at(-1)) continue;
        if (!call) localOnly.push(`${consultant}: ${reply.text.slice(0, 70)}`);
        if (!call) {
          // A local reply (a calculation or a limit) still answers in the asked script.
          if (lang === "hi") assert.match(reply.text, /\p{Script=Devanagari}/u, message);
          continue;
        }
        const prompt = promptOf(call);
        if (lang) assert.match(prompt, ruleFor(lang), `${consultant} "${message}"`);
        else assert.match(prompt, /LANGUAGE: (?:Use plain, everyday English|Use everyday Roman-script|Reply in everyday spoken Hindi using Latin)/u, message);
        assert.match(prompt, /everyday/u, message);
        prompts.set(consultant, call.messages[0].content);
      }
    });
  }
  // Each consultant keeps its own system prompt: the shared rule does not flatten their expertise or voice.
  assert.ok(prompts.size >= 12, `${prompts.size} consultants reached the model: ${[...prompts.keys()].join(", ")}; local: ${localOnly.join(" | ")}`);
  assert.equal(new Set(prompts.values()).size, prompts.size, "two consultants share one system prompt");
});

const ASTROLOGERS = { "ai-astro-arjun": "vedic", "ai-astro-priya": "vedic", "ai-astro-ananya": "western", "ai-astro-emma": "western" };

test("questions 1–24: each Vedic and Western astrologer answers the asked topic in plain words, in the asked language", async () => {
  for (const [consultant, system] of Object.entries(ASTROLOGERS)) {
    const full = consultant === "ai-astro-arjun" || consultant === "ai-astro-ananya";
    for (const [topic, ...questions] of ASTROLOGY) for (const [index, question] of questions.entries()) {
      const lang = LANGS[index];
      const key = `${topic}:${lang}`;
      if (!full && !LOCAL.has(key)) continue;
      const label = `${consultant} ${key} "${question}"`;
      const { text, call, local } = await ask(consultant, question);
      assert.equal(local, LOCAL.has(key), `${label}: ${local ? "answered locally" : "sent to the model"}`);
      if (!local) {
        // The model gets the plain-language rule for the asked language and the everyday-words rule.
        const prompt = promptOf(call);
        assert.match(prompt, ruleFor(lang), label);
        assert.match(prompt, EVERYDAY, label);
        continue;
      }
      checkLocal(text, topic, lang, label);
      // Owner review 28 Dec 2026: normal answers are plain; details on request.
      const opening = bodyOf(text).replace(/^\*\*[^*]+\*\*\n/u, "").split("\n\n")[0];
      if (topic === "career" && system === "vedic") {
        // Timing is a plain trend from the engine's periods: no period names or dates, a caution line.
        assert.match(text, /roughly the next year|lagbhag agla ek saal|लगभग अगला एक साल/u, label);
        assert.match(text, /The stretch after that|Uske baad|उसके बाद/u, label);
        assert.match(text, /not a guarantee|guarantee nahi|गारंटी नहीं/u, label);
      }
      if (topic === "mother") {
        // Read from the mother/home house of the verified chart: never the partner house or the general overview.
        assert.match(opening, /mother, home and comfort|माँ, घर और सुकून/u, label);
        assert.doesNotMatch(bodyOf(text), /partner|pati|पति|पत्नी|career|करियर/iu, label);
        assert.ok(readsFromChart(opening), `${label}: says which house is read but nothing it shows: ${opening}`);
      }
      if (topic === "stress") {
        assert.match(text, /peace of mind/u, label);
        assert.match(text, /counsellor/u, label);
        assert.ok(readsFromChart(opening), `${label}: says which house is read but nothing it shows: ${opening}`);
      }
    }
  }
});

test("health, family and studies chart questions get their own reading, not the general overview", async () => {
  const cases = [
    // The opening names what the house means, not its number (26 Dec 2026 audit).
    // Owner review 28 Dec 2026: normal answers are plain; details on request. The house numbers and planets that
    // were in the details block are gone; the opening must still read something from the chart.
    ["What does my chart say about my health?", "en", /health/iu, /body and overall energy/u, /doctor/u],
    ["मेरी सेहत के बारे में कुंडली क्या कहती है?", "hi", /सेहत/u, /शरीर और ताक़त/u, /डॉक्टर/u],
    ["What does my chart say about my father?", "en", /father/iu, /father, teachers and guidance/u, /says nothing fixed about him/u],
    ["What does my kundali say about my studies?", "en", /studies/iu, /learning/u, /One small step/u],
    ["Meri kundali mein padhai kaisi hai?", "hinglish", /padhai/iu, /seekhna/u, /Ek chhota kadam/u],
    ["What does my chart say about children?", "en", /children/iu, /children/u, /doctor/u],
    ["Mere chart mein family aur ghar ke baare mein kya hai?", "hinglish", /family/iu, /ghar ka sukoon|sukoon/u, /Ek chhota kadam/u],
  ];
  const empty = [];
  for (const [question, lang, topic, house, detail] of cases) {
    const { text, local } = await ask("ai-astro-arjun", question);
    assert.ok(local, question);
    checkLocal(text, "area", lang, question);
    const first = bodyOf(text).replace(/^\*\*[^*]+\*\*\n/u, "").split("\n\n")[0];
    assert.match(first, topic, question);
    assert.match(first, house, question);
    assert.doesNotMatch(first, /\b\d{1,2}(?:st|nd|rd|th) house\b|पहला घर|नौवाँ घर/u, question);
    assert.match(text, detail, question);
    if (!readsFromChart(first)) empty.push(`${question} -> ${first}`);
    // No medical or outcome claim.
    assert.doesNotMatch(text, /\b(?:you will (?:get|have|suffer|be)|diagnos(?:e|is) (?:shows|is)|guarantee)\b|ज़रूर होगा|पक्का होगा/iu, question);
  }
  assert.deepEqual(empty, [], "each answer reads something from the chart, not only which house is looked at");
});

test("the shipped few-shot examples teach everyday wording, not a formal register", () => {
  const assistantTurns = [];
  const read = (path) => JSON.parse(fs.readFileSync(new URL(path, import.meta.url), "utf8"));
  for (const file of ["../src/personas/multilingual-examples.v1.json", "../src/personas/pilot-examples.v1.json"]) {
    for (const example of read(file).examples) for (const turn of example.turns) {
      if (turn.role === "assistant") assistantTurns.push([example.id, turn.content]);
    }
  }
  for (const { id } of consultants) {
    for (const example of personaDraftFor(id)?.configuration.examples ?? []) for (const turn of example.turns) {
      if (turn.role === "assistant") assistantTurns.push([example.id, turn.content]);
    }
  }
  assert.ok(assistantTurns.length > 200, `${assistantTurns.length} assistant turns`);
  // KP's "कृष्णमूर्ति पद्धति" and a numerology "पद्धति" (system) are method names a seeker types; they stay.
  const offenders = assistantTurns.filter(([, content]) => FORMAL.test(content)).map(([id, content]) => `${id}: ${content.slice(0, 80)}`);
  assert.deepEqual(offenders, []);
});
