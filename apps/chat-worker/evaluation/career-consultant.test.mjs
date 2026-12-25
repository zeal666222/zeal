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

test("English: first reading, detail and a job decision all come from the verified chart without the model", async () => {
  const [first, detail, decision] = await conversation(
    ["Can you look at my career from my chart?", "Tell me more about my career in detail", "Should I change my job?"]);
  for (const turn of [first, detail, decision]) {
    assert.equal(turn.modelCalls, 0, turn.message);
    sharedChecks(turn.text, turn.message);
  }
  // The first reading opens with the synthesis, before the chart sections.
  assert.match(first.text, /^\*\*Your chart\*\*\n\*\*In short\*\*\nYour 10th-house lord is Mercury, which also rules your ascendant, and it sits in house 11 \(Cancer\) with Sun and Mars\./u);
  assert.ok(first.text.indexOf("**In short**") < first.text.indexOf("**D10 · Dashamsha"));
  for (const text of [first.text, detail.text]) {
    assert.match(text, /Mercury is 7° from the Sun, close enough to be called combust/u);
    assert.match(text, /Mars is in Cancer, its debilitation sign, in the same house/u);
    // Engine dates: Jupiter MD, Saturn AD to 2027-06-20, then Jupiter–Mercury AD to 2029-09-24.
    assert.match(text, /Jupiter mahadasha, Saturn antardasha until 20 Jun 2027, then Jupiter–Mercury until 24 Sep 2029\./u);
    assert.match(text, /Mercury is your 10th-house lord, so the tradition reads the Mercury antardasha as a time when career matters come to the front/u);
    assert.match(text, /Your ascendant is at 29° Virgo, within a degree of the next sign\./u);
  }
  // The detail adds the 10th-house occupant, the D10 links, the limit, one step and one question.
  assert.match(detail.text, /Rahu sits in the 10th house itself/u);
  assert.match(detail.text, /In the D10 \(Aquarius lagna\), the 10th lord Mars is in house 7 \(partners and clients\), and the Sun is in house 11/u);
  assert.match(detail.text, /These are calculated periods, not a promise of any result\./u);
  assert.match(detail.text, /One practical step this month:/u);
  // It ends by asking one question back.
  assert.match(detail.text.split("\n\n").at(-1), /^What does your work involve right now\?/u);
  assert.equal((detail.text.match(/One practical step/gu) ?? []).length, 1);
  // The old mechanical filler is gone from the synthesis.
  const together = detail.text.slice(detail.text.indexOf("**Reading it together**"));
  assert.doesNotMatch(together, /invites reflection|None of these planets/u);
  assert.match(decision.text, /^\*\*Your chart\*\*\n\*\*Changing jobs — read against your chart\*\*/u);
});

test("Hinglish: the deep reading and a bare 'Naukri badalni chahiye?' stay local and carry the same facts", async () => {
  const [first, detail, decision] = await conversation(
    ["Mujhe career ke related dekh ke batao", "Jo bhi hai, detail mein batao", "Naukri badalni chahiye?"]);
  for (const turn of [first, detail, decision]) {
    assert.equal(turn.modelCalls, 0, turn.message);
    sharedChecks(turn.text, turn.message);
  }
  assert.match(first.text, /^\*\*Aapka chart\*\*\n\*\*Saar mein\*\*\nAapke dasve bhav ke swami Mercury hain/u);
  for (const text of [first.text, detail.text]) {
    assert.match(text, /Mercury Sun se 7° par hain, itne paas ki unhe asta \(combust\) kaha jata hai/u);
    assert.match(text, /Mars Cancer mein hain, jo unki neech rashi hai/u);
    assert.match(text, /Jupiter mahadasha mein Saturn antardasha 20 Jun 2027 tak, phir Jupiter–Mercury 24 Sep 2029 tak\./u);
    assert.match(text, /Aapka lagna Virgo ke 29° par hai/u);
  }
  assert.match(detail.text, /D10 \(Aquarius lagna\) mein dasve bhav ke swami Mars bhav 7/u);
  assert.doesNotMatch(detail.text, /Inmein se koi grah uchch, swarashi ya neech nahi hai/u);
  assert.match(decision.text, /^\*\*Aapka chart\*\*\n\*\*Naukri badalne ka faisla — aapki kundali ke saath\*\*/u);
});

test("Hindi: the deep career reading is in Devanagari with the same verified values and dates", async () => {
  const [, detail] = await conversation(["मेरा करियर कैसा रहेगा?", "जो भी है, विस्तार से बताइए"]);
  assert.equal(detail.modelCalls, 0);
  sharedChecks(detail.text, "hi detail");
  assert.match(detail.text, /^\*\*आपका चार्ट\*\*/u);
  assert.match(detail.text, /आपके दशम भाव के स्वामी Mercury हैं — यही आपके लग्न के भी स्वामी हैं —/u);
  assert.match(detail.text, /Mercury सूर्य से 7° पर हैं, इतने पास कि उन्हें अस्त कहा जाता है/u);
  assert.match(detail.text, /Jupiter महादशा में Saturn अंतर्दशा 20 जून 2027 तक, फिर Jupiter–Mercury 24 सितंबर 2029 तक।/u);
  assert.match(detail.text, /आपका लग्न Virgo के 29° पर है/u);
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
  // Without a career reading in the room a bare decision question is still conversation.
  assert.equal(intent("Naukri badalni chahiye?", undefined), null);
  // Timing and guarantees stay refused.
  assert.equal(intent("Tell me in detail when I will get promoted in my career", career)?.kind, "unsupported");
});
