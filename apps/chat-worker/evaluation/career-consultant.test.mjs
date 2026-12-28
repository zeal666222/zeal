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
const UNSUPPORTED = /\b(?:will (?:get|become|succeed|rise|gain)|guarantee|monetary gains|natural authority|handle pressure|stress|health|early years|shortcuts|delays? (?:visible )?credit|zaroor|pakka|milega|milegi)\b|गारंटी|ज़रूर मिलेगा|स्वास्थ्य/iu;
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
  // No section headings: only the chart header and the details footer are bold.
  assert.deepEqual(first.text.match(/^\*\*[^*\n]+\*\*$/gmu), ["**Your chart**", "**Chart details**"]);
  assert.match(first.text, /Mercury rules your 10th house, the house of career, and your rising sign too/u);
  assert.match(first.text, /It sits in your 11th house[^.]*\. Sun \(purpose and confidence\) and Mars \(initiative and assertiveness\) are there too\./u);
  assert.match(first.text, /Your career chart \(D10\) adds to this: the planet that rules career there, Mars, sits in its 7th house, which links your work with partners and clients, and the Sun, which stands for recognition, sits in its 11th house/u);
  // Each term is explained where it is used.
  assert.match(first.text, /Mercury is just 7° from the Sun\. Astrologers call this "combust", meaning the Sun's glare hides the planet a little/u);
  assert.match(first.text, /Mars is in Cancer, its weakest sign \(astrologers say "debilitated"\)/u);
  assert.match(first.text, /with Rahu in your 10th house, there's often a pull toward new or unusual kinds of work/u);
  // The engine's own periods: Jupiter mahadasha, Saturn antardasha to 20 Jun 2027, then Jupiter–Mercury to 24 Sep 2029.
  assert.match(first.text, /The period you're in \(Vimshottari dasha, from the same chart\): Jupiter's main period, with Saturn's sub-period until 20 Jun 2027, then Jupiter–Mercury until 24 Sep 2029\./u);
  assert.match(first.text, /These dates come from the chart calculation; they aren't a promise of any result\./u);
  assert.match(first.text, /Your ascendant is at 29° Virgo, within a degree of the next sign\./u);
  // One practical step, then one question, then the compact chart details under each calculation's own label.
  assert.equal((first.text.match(/One small step for now:/gu) ?? []).length, 1);
  const parts = sections(first.text);
  const question = parts.findIndex((part) => part.startsWith("**Chart details**")) - 1;
  assert.match(parts[question], /^Are you thinking about changing jobs, or about building something of your own\?$/u);
  assert.match(parts[question - 1], /^One small step for now: /u);
  assert.match(first.text, /\*\*Chart details\*\*\n- D1 · Rashi · Sidereal \(Lahiri\) · Whole-sign houses: 10th-house ruler Mercury, house 11 \(Cancer, combust 7°\), with Sun and Mars \(debilitated\); Rahu house 10\n- D10 · Dashamsha · Sidereal \(Lahiri\) · Whole-sign houses: rising sign Aquarius; 10th-house ruler Mars, house 7; Sun house 11\n- Periods \(Vimshottari\): Jupiter \/ Saturn until 20 Jun 2027, then Jupiter \/ Mercury until 24 Sep 2029/u);
  // Arjun's own voice: a methodical note on how the reading was made.
  assert.match(first.text, /I've looked at your birth chart \(D1\) and your career chart \(D10\) together\./u);

  // The detail goes a layer deeper instead of repeating the consultation.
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
  assert.match(sections(detail.text).at(-1), /^Which of these feels closest to the work you do now\?$/u);
  assert.match(decision.text, /^\*\*Your chart\*\*\nOn changing jobs: your chart links work with /u);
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
  assert.deepEqual(first.text.match(/^\*\*[^*\n]+\*\*$/gmu), ["**Aapka chart**", "**Chart details**"]);
  assert.match(first.text, /Mercury aapke 10th house — career ke ghar — ka malik hai, aur aapke lagna \(rising sign\) ka bhi/u);
  assert.match(first.text, /Mercury Sun se sirf 7° door hai\. Ise combust \(asta\) kehte hain/u);
  assert.match(first.text, /Mars Cancer mein hai, jo iski sabse kamzor rashi \(neech\) hai/u);
  assert.match(first.text, /Abhi ka daur \(Vimshottari dasha, isi chart se\): Jupiter ka bada daur, aur usmein Saturn ka chhota daur 20 Jun 2027 tak, phir Jupiter–Mercury 24 Sep 2029 tak\./u);
  assert.match(first.text, /Aapka lagna Virgo ke 29° par hai/u);
  assert.match(first.text, /\nAbhi ke liye ek chhota kadam: /u);
  assert.match(first.text, /\nAap naukri badalne ke baare mein soch rahe hain, ya apna kuch shuru karne ke baare mein\?\n/u);
  assert.match(first.text, /- Dasha \(Vimshottari\): Jupiter \/ Saturn 20 Jun 2027 tak, phir Jupiter \/ Mercury 24 Sep 2029 tak/u);
  assert.match(detail.text, /Career chart \(D10\) mein Mercury \(D1 mein 10th house ka malik\) house 9/u);
  assert.match(detail.text, /Saturn ki 3rd nazar \(drishti\) house 11 par padti hai/u);
  assert.match(decision.text, /^\*\*Aapka chart\*\*\nNaukri badalne ke faisle par: Aapki kundali kaam ko /u);
});

test("Hindi: the consultation in Devanagari carries the same verified values and dates", async () => {
  const [first] = await conversation(["मेरी कुंडली से करियर बताइए"]);
  assert.equal(first.modelCalls, 0);
  sharedChecks(first.text, "hi first");
  assert.doesNotMatch(first.text, NO_DUMP);
  assert.match(first.text, /^\*\*आपका चार्ट\*\*\nआपकी कुंडली के हिसाब से आपका करियर /u);
  assert.deepEqual(first.text.match(/^\*\*[^*\n]+\*\*$/gmu), ["**आपका चार्ट**", "**चार्ट की जानकारी**"]);
  assert.match(first.text, /Mercury आपके 10वें घर — करियर के घर — का मालिक ग्रह है, और आपके लग्न \(जन्म के समय उगती राशि\) का भी/u);
  assert.match(first.text, /Mercury सूर्य से सिर्फ़ 7° दूर है। इसे अस्त कहते हैं/u);
  assert.match(first.text, /अभी का दौर \(विंशोत्तरी दशा, इसी चार्ट से\): Jupiter का बड़ा दौर, और उसमें Saturn का छोटा दौर 20 जून 2027 तक, फिर Jupiter–Mercury 24 सितंबर 2029 तक।/u);
  assert.match(first.text, /आपका लग्न Virgo के 29° पर है/u);
  assert.match(first.text, /\nअभी के लिए एक छोटा कदम: /u);
  assert.match(first.text, /- दशा \(विंशोत्तरी\): Jupiter \/ Saturn 20 जून 2027 तक, फिर Jupiter \/ Mercury 24 सितंबर 2029 तक/u);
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
