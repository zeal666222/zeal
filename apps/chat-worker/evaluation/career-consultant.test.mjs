// A competitor's career reply for the fictional "Rahul" profile (15 Aug 2000, 10:30, Delhi) checked out on its D1/D10
// placements, but it called Rahu the active dasha lord (Rahu is only the pratyantar; the mahadasha is Jupiter), dated
// the Mercury period a day early and stated outcomes as fact. Arjun's own reading was correct but mechanical: it left
// out Mercury's combustion, the debilitated Mars beside it, the dasha and the birth-time-sensitive lagna; "Tell me more
// about my career in detail" reached the blind model; and "Naukri badalni chahiye?" without "mujhe" did too.
// These tests pin a consultant-style career reading built only from the verified chart and the engine's own period
// dates, in English, Hindi and Hinglish, with no model call. The model is a scripted fixture (no inference).
import assert from "node:assert/strict";
import { test } from "node:test";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { productionVars, productionModel } from "./production-env.mjs";

const { worker, ChatRoom, interpretationIntent } = await bundleWorker();
const consultants = loadCatalog().manifest.consultants;
const ARJUN = "ai-astro-arjun";
const PRIVATE = ["2000-08-15", "15 August 2000", "10:30", "Delhi", "Rahul Fictional", "28.61", "77.20"];
const profile = { revision: 2, mirror_reconciled: 1, mirrored_revision: 2, consultant_consent: 1, name: "Rahul Fictional",
  dob: "2000-08-15", tob: "10:30", pob: "Delhi, India", latitude: 28.6139, longitude: 77.209, timezone: "Asia/Kolkata" };
const GENERIC = "MODEL REPLY: your 10th house is very important for career.";
// Outcome claims and personality verdicts the reading must never make.
// Owner review 28 Dec 2026: normal answers are plain; details on request. The plain caution ("not a guarantee",
// "guarantee nahi", "गारंटी नहीं") is the opposite of a promise, so only an unnegated guarantee counts.
const UNSUPPORTED = /\b(?:will (?:get|become|succeed|rise|gain)|(?<!not a |no )guarantee(?! nahi)|monetary gains|natural authority|handle pressure|stress|health|early years|shortcuts|delays? (?:visible )?credit|zaroor|pakka|milega|milegi)\b|गारंटी(?! नहीं)|ज़रूर मिलेगा|स्वास्थ्य/iu;
// Chart terms a normal (plain) answer leaves to the details.
const JARGON = /\b(?:Sun|Moon|Mercury|Venus|Mars|Jupiter|Saturn|Rahu|Ketu|Aries|Taurus|Gemini|Cancer|Leo|Virgo|Libra|Scorpio|Sagittarius|Capricorn|Aquarius|Pisces)\b|\bD-?\d{1,2}\b|\b(?:house|ghar) \d|\d(?:st|nd|rd|th) house|\b(?:lagna|dasha|mahadasha|antardasha|vimshottari|combust|debilitat\w*|neech|ka malik|ruler of|rules your|Chart details|ascendant|rising sign)\b|\d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4}|\d{1,2}°|विंशोत्तरी|दशा|लग्न|शनि|बुध|का मालिक|अस्त|जून 2027/iu;
// The mahadasha is Jupiter; Rahu's mahadasha ended in 2022.
const WRONG_DASHA = /Rahu\s+(?:mahadasha|dasha lord|महादशा)|Rahu–|Mercury mahadasha|Mercury महादशा/iu;

async function setup() {
  globalThis.fetch = async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.pathname === "/rest/v1/BirthProfile") return Response.json([]);
    if (url.pathname === "/rest/v1/rpc/mirror_chat_birth_profile") return Response.json(true);
    return new Response("unexpected", { status: 500 });
  };
  return fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(), vars: productionVars(),
    serviceMirror: true, idempotency: true, profile: { ...profile },
    binding: async () => new Response(mockWire.reply(GENERIC)).body });
}
async function conversation(turns) {
  const out = [];
  await offline(async (advance) => {
    const f = await setup();
    for (const message of ["Confirm: you can use my saved birth details", ...turns]) {
      advance(); await f.refreshAuth();
      const before = f.calls.length;
      const reply = await f.chat(ARJUN, message);
      assert.equal(reply.status, 200, message);
      out.push({ message, text: reply.text, modelCalls: f.calls.length - before });
    }
    for (const call of f.calls) for (const value of PRIVATE) {
      assert.equal(JSON.stringify(call.messages).includes(value), false, value);
    }
  });
  return out.slice(1);
}
const sharedChecks = (text, label) => {
  assert.doesNotMatch(text, UNSUPPORTED, label);
  assert.doesNotMatch(text, WRONG_DASHA, label);
  assert.doesNotMatch(text, /MODEL REPLY/u, label);
  // Saptamsha is not a career chart.
  assert.doesNotMatch(text, /\bD7\b|Saptamsha|सप्तमांश/u, label);
  for (const value of PRIVATE) assert.equal(text.includes(value), false, `${label}: ${value}`);
};

// The consultation must not be a chart dump: no placement lists, no repeated D1/D10 interpretation blocks.
const NO_DUMP = /Your placements|What this means|invites reflection|\*\*D10 · Dashamsha|\*\*D1 · Rashi|\*\*For your question\*\*/u;
const sections = (text) => text.split("\n\n");

test("English: the first career reading is one consultation, then a deeper layer, then the decision, all without the model", async () => {
  const [first, detail, decision] = await conversation(
    ["Can you look at my career from my chart?", "Tell me more about my career in detail", "Should I change my job?"]);
  for (const turn of [first, detail, decision]) {
    assert.equal(turn.modelCalls, 0, turn.message);
    sharedChecks(turn.text, turn.message);
  }
  // A direct opening line answers the question first, in everyday words.
  assert.match(first.text, /^\*\*Your chart\*\*\nReading your chart, your career grows best through networks, teams and gains, the kind of path that gets stronger step by step with your own effort, though credit under your own name can take a little longer to show\./u);
  assert.doesNotMatch(first.text, NO_DUMP);
  // Owner review 28 Dec 2026: normal answers are plain; details on request. "Look at my career from my chart" is a
  // personal career question: a short plain answer, with no rulers, houses, D10, combustion, dasha dates or details block.
  assert.deepEqual(first.text.match(/^\*\*[^*\n]+\*\*$/gmu), ["**Your chart**"]);
  assert.doesNotMatch(first.text, JARGON, first.text);
  assert.match(first.text, /You also tend to do your best work when you can use communication, analysis and trade\./u);
  // The coming time as a plain trend, with its caution.
  assert.match(first.text, /As for the coming time, work asks for steady effort and patience for roughly the next year: results come slowly, but they last\./u);
  assert.match(first.text, /This is an indication, not a guarantee\./u);
  // One practical step, then one question, which ends the answer.
  assert.equal((first.text.match(/One small step for now:/gu) ?? []).length, 1);
  assert.equal((first.text.match(/\?/gu) ?? []).length, 1, first.text);
  const parts = sections(first.text);
  assert.match(parts.at(-1), /^Are you thinking about changing jobs, or about building something of your own\?$/u);
  assert.match(parts.at(-2), /^One small step for now: /u);
  assert.ok(first.text.length < 1200, `short: ${first.text.length}`);
  // The detail ("in detail") goes a layer deeper and keeps the chart terms; it does not repeat the consultation.
  const together = detail.text.slice(detail.text.indexOf("**Putting it together**"));
  assert.match(together, /Saturn, a planet linked with discipline and long-term service, sits in house 9/u);
  assert.match(together, /Saturn looks at house 11, where Mercury sits \(its 3rd-house aspect\)/u);
  assert.match(together, /No planet looks at the 10th house itself with a full aspect/u);
  assert.match(together, /In your career chart \(D10\), Mercury, the ruler of your D1 10th house, sits in house 9 \(teaching, guidance and higher learning\)\./u);
  assert.match(together, /In your career chart \(D10\), Saturn sits in house 2 \(earning, resources and speech\) with Rahu\./u);
  assert.match(together, /Saturn's, running now, through house 9 \(teaching, guidance and higher learning\), and Mercury's, from 20 Jun 2027, through house 11/u);
  for (const repeated of ["career grows best", "Astrologers call this", "weakest sign", "The period you're in", "One small step for now"]) {
    assert.equal(together.includes(repeated), false, repeated);
  }
  // Owner review 28 Dec 2026: normal answers are plain; details on request. The plain first answer no longer carries the
  // method and tradition notes, so they are said once here, the first time the chart terms are shown, after the question.
  const tail = sections(detail.text);
  const asked = tail.findIndex((part) => /^Which of these feels closest to the work you do now\?$/u.test(part));
  assert.ok(asked > 0, detail.text);
  for (const part of tail.slice(asked + 1)) assert.match(part, /^(?:This is what your chart shows and how astrology reads it|Method: )/u, detail.text);
  assert.equal((detail.text.match(/\?/gu) ?? []).length, 1, detail.text);
  assert.match(decision.text, /^\*\*Your chart\*\*\nOn changing jobs: your chart links work with /u);
  // Owner review 28 Dec 2026: normal answers are plain; details on request (no "10th house ruler … house N").
  assert.doesNotMatch(decision.text, JARGON, decision.text);
  assert.ok((decision.text.match(/\?/gu) ?? []).length <= 1, decision.text);
});

test("Hinglish: the same consultation in Roman Hindi, and a bare 'Naukri badalni chahiye?' stays local", async () => {
  const [first, detail, decision] = await conversation(
    ["Mujhe career ke related dekh ke batao", "Jo bhi hai, detail mein batao", "Naukri badalni chahiye?"]);
  for (const turn of [first, detail, decision]) {
    assert.equal(turn.modelCalls, 0, turn.message);
    sharedChecks(turn.text, turn.message);
  }
  assert.match(first.text, /^\*\*Aapka chart\*\*\nAapki kundali ke hisaab se aapka career network, team aur fayda ke zariye sabse achha badhta hai/u);
  assert.doesNotMatch(first.text, NO_DUMP);
  // Owner review 28 Dec 2026: normal answers are plain; details on request. No ruler, lagna, combust (asta), neech,
  // dasha dates or details block in the first reading; the coming time is a plain trend.
  assert.deepEqual(first.text.match(/^\*\*[^*\n]+\*\*$/gmu), ["**Aapka chart**"]);
  assert.doesNotMatch(first.text, JARGON, first.text);
  assert.match(first.text, /Aage ke samay ki baat karein toh lagbhag agla ek saal mehnat aur dhairya ka samay hai/u);
  assert.match(first.text, /Yeh ishaara hai, guarantee nahi\./u);
  assert.doesNotMatch(first.text, /\p{Script=Devanagari}/u, "Roman Hinglish");
  assert.match(first.text, /\nAbhi ke liye ek chhota kadam: /u);
  assert.match(first.text, /\nAap naukri badalne ke baare mein soch rahe hain, ya apna kuch shuru karne ke baare mein\?$/u);
  assert.equal((first.text.match(/\?/gu) ?? []).length, 1, first.text);
  // "detail mein" keeps the chart terms.
  assert.match(detail.text, /Career chart \(D10\) mein Mercury \(D1 mein 10th house ka malik\) house 9/u);
  assert.match(detail.text, /Saturn ki 3rd nazar \(drishti\) house 11 par padti hai/u);
  assert.match(decision.text, /^\*\*Aapka chart\*\*\nNaukri badalne ke faisle par: Aapki kundali kaam ko /u);
  assert.doesNotMatch(decision.text, JARGON, decision.text);
});

test("Hindi: the consultation in Devanagari is the same plain reading", async () => {
  const [first] = await conversation(["मेरी कुंडली से करियर बताइए"]);
  assert.equal(first.modelCalls, 0);
  sharedChecks(first.text, "hi first");
  assert.doesNotMatch(first.text, NO_DUMP);
  assert.match(first.text, /^\*\*आपका चार्ट\*\*\nआपकी कुंडली के हिसाब से आपका करियर /u);
  // Owner review 28 Dec 2026: normal answers are plain; details on request. No ruler, lagna, अस्त, dasha dates or
  // details block; the coming time is a plain trend in Devanagari.
  assert.deepEqual(first.text.match(/^\*\*[^*\n]+\*\*$/gmu), ["**आपका चार्ट**"]);
  assert.doesNotMatch(first.text, JARGON, first.text);
  assert.match(first.text, /आगे के समय की बात करें तो लगभग अगला एक साल मेहनत और धैर्य का समय है/u);
  assert.match(first.text, /यह संकेत है, गारंटी नहीं।/u);
  assert.match(first.text, /\nअभी के लिए एक छोटा कदम: /u);
  assert.equal((first.text.match(/\?/gu) ?? []).length, 1, first.text);
  assert.doesNotMatch(first.text, /\b(?:the|your|career is)\b/iu, "stays in Hindi");
});

test("intent: detail wording and a bare job decision continue the career reading", () => {
  const career = { division: 1, topic: "career", planets: [], degrees: false, tools: ["d10", "d1"] };
  const intent = (text, previous) => interpretationIntent(text, previous, true, false, true);
  for (const text of ["Tell me more about my career in detail", "Explain my career in more detail", "Tell me about my career in more detail"]) {
    assert.equal(intent(text, career)?.intent?.stage, "deep", text);
  }
  for (const text of ["Naukri badalni chahiye?", "naukri chhod du?", "Should I change my job?"]) {
    assert.equal(intent(text, career)?.intent?.stage, "decision", text);
  }
  // Without a reading in the room, a ready chart answers the decision too (owner decision, 28 Dec 2026); with no chart
  // ready it stays conversation.
  assert.equal(intent("Naukri badalni chahiye?", undefined)?.intent?.stage, "decision");
  assert.equal(interpretationIntent("Naukri badalni chahiye?", undefined, true, false, false), null);
  // Timing and guarantees stay refused.
  assert.equal(intent("Tell me in detail when I will get promoted in my career", career)?.kind, "unsupported");
});
