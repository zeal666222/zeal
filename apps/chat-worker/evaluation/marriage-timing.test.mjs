// Marriage timing (Priya production case, 28 Dec 2026). "Meri shadi kaab hogi?" in a room with a saved chart and
// consent got a model reply that first offered to look at the kundali and then said it could not see it. Route taken
// in 7fdcdbc: the intent classifier needed a chart word for a personal topic question, so the turn went to the blind
// model; with "kundli" added it hit MARRIAGE_WHEN and got the generic "no chart gives a date" decision text. Now:
// a marriage-timing question in an astrologer room gets the verified partnership reading with the period tendencies
// (no date promised; owner review 28 Dec 2026: normal answers are plain, the tendencies a trend without period names
// or dates, details on request); without a chart or consent the intake asks for that step; and every room's model replies are
// repaired so they never claim to see a chart the room does not have, nor deny one it has. Fictional profile only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { productionVars, productionModel } from "./production-env.mjs";

const { worker, ChatRoom } = await bundleWorker();
const consultants = loadCatalog().manifest.consultants;
const astrologers = consultants.filter((c) => c.category === "ASTROLOGER");
const profile = { revision: 2, mirror_reconciled: 1, mirrored_revision: 2, consultant_consent: 1, name: "Rahul Fictional",
  dob: "2000-08-15", tob: "10:30", pob: "Delhi, India", latitude: 28.6139, longitude: 77.209, timezone: "Asia/Kolkata" };
const CONSENT = "Confirm: you can use my saved birth details";
const VEDIC = new Set(["ai-astro-arjun", "ai-astro-devika", "ai-astro-priya", "ai-astro-rohan", "ai-astro-swati"]);
const hindi = (c) => c.supportedLanguages.includes("Hindi");
// Owner review 28 Dec 2026: normal answers are plain; details on request. The chart terms a normal answer leaves out.
const PLAIN_JARGON = /\b(?:Sun|Moon|Mercury|Venus|Mars|Jupiter|Saturn|Rahu|Ketu|Aries|Taurus|Gemini|Cancer|Leo|Virgo|Libra|Scorpio|Sagittarius|Capricorn|Aquarius|Pisces)\b|\bD-?\d{1,2}\b|\b(?:house|ghar) \d|\d(?:st|nd|rd|th) house|\b(?:lagna|dasha|mahadasha|antardasha|vimshottari|combust|debilitat\w*|neech|asta|ka malik|ruler of|rules your|Chart details)\b|\d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|जून|सितंबर) \d{4}|विंशोत्तरी|दशा|लग्न|शनि|बुध|का मालिक/iu;
const NO_DATE = /exact wedding date|pakki tareekh nahi|पक्की तारीख़ नहीं/u;
const PROMISE = /\b(?:will (?:definitely|surely) (?:get )?marr|guarantee[ds]?|pakka hogi|zaroor hogi|in (?:20\d\d|\d+ (?:months|years)) you will)\b|निश्चित रूप से होगी/iu;
// What a contradictory model reply looks like: a claim to see the chart, and a denial.
const CLAIM = /\bI can (?:look at|see|read) your (?:birth )?(?:chart|kundli)|aapki kundali dekh (?:kar|ke)[^.!?]{0,50}bata sakti/iu;
const DENIAL = /\bcan't see your (?:chart|kundli)|kundali ko dekh nahi sakti|kundali nahi dekh sakti/iu;

async function conversation(advance, id, turns, { consent = true, saved = true, reply = "Scripted consultant reply." } = {}) {
  const f = await fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(), vars: productionVars(),
    serviceMirror: true, idempotency: true,
    ...(saved ? { profile: { ...profile, consultant_consent: consent ? 1 : 0 } } : {}),
    binding: async () => new Response(mockWire.reply(reply)).body });
  // No saved profile: the room asks the profile service, which has none for this fictional seeker.
  const offlineFetch = globalThis.fetch;
  if (!saved) globalThis.fetch = async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.pathname === "/rest/v1/BirthProfile") return Response.json([]);
    if (url.pathname === "/rest/v1/rpc/mirror_chat_birth_profile") return Response.json(true);
    return offlineFetch(input);
  };
  const replies = [];
  const first = consent && saved && consultants.find(({ id: c }) => c === id)?.category === "ASTROLOGER" ? [CONSENT] : [];
  for (const message of [...first, ...turns]) {
    for (let k = 0; k < 3; k++) advance();
    await f.refreshAuth();
    const before = f.calls.length;
    const r = await f.chat(id, message);
    replies.push({ message, text: r.text, model: f.calls.length > before });
  }
  globalThis.fetch = offlineFetch;
  return replies.slice(first.length);
}

function assertTimingReading(c, { message, text, model }) {
  const where = `${c.id} "${message}":\n${text}`;
  assert.equal(model, false, `${where}\nanswered from the verified chart, not the model`);
  assert.match(text, /^\*\*(?:Aapka chart|Your chart|आपका चार्ट)\*\*\n/u, where);
  assert.match(text, NO_DATE, `${where}\nsays once that no date can be given`);
  assert.doesNotMatch(text, PROMISE, `${where}\nno promised outcome`);
  assert.match(text, /partnership|साझेदारी/u, `${where}\nthe partnership reading`);
  // Owner review 28 Dec 2026: normal answers are plain; details on request (was: "20 Jun 2027 … 24 Sep 2029" periods;
  // Western "dasha nahi hoti"). The engine's periods now read as a plain trend, with their caution.
  if (VEDIC.has(c.id)) {
    assert.match(text, /lagbhag agla ek saal[^\n]+Uske baad|लगभग अगला एक साल[^\n]+उसके बाद|roughly the next year[^\n]+After that/u, `${where}\nthe period trend`);
    assert.match(text, /vaade nahi|वादा नहीं|not promises/u, `${where}\ntendencies, not promises`);
  } else assert.match(text, /no calculation of life periods|samay ke daur ka hisaab nahi hota|समय के दौर का हिसाब नहीं होता/u, `${where}\nWestern: says it has no periods`);
  assert.doesNotMatch(text, PLAIN_JARGON, `${where}\neveryday words`);
  assert.equal((text.match(/\?/gu) ?? []).length, 1, `${where}\none question`);
  assert.match(text, /\?\s*$/u, `${where}\nends with one question`);
  assert.doesNotMatch(text, /\*\*Chart details\*\*|^- House \d/mu, `${where}\nno placement list`);
  assert.doesNotMatch(text, DENIAL, where);
}

test("Priya production case: 'Meri shadi kaab hogi?' with a saved chart and consent gets the verified reading", async () => {
  await offline(async (advance) => {
    const priya = consultants.find(({ id }) => id === "ai-astro-priya");
    const [reply] = await conversation(advance, priya.id, ["Meri shadi kaab hogi?"]);
    assertTimingReading(priya, reply);
    assert.match(reply.text, /Koi bhi kundali shaadi ki pakki tareekh nahi bata sakti/u, reply.text);
    assert.match(reply.text, /Inhe ishaare maaniye, vaade nahi/u, "periods as tendencies");
  });
});

test("all 12 astrologers: common marriage-timing phrasings get the same grounded reading", async () => {
  await offline(async (advance) => {
    for (const c of astrologers) {
      const phrases = hindi(c)
        ? ["Meri shadi kaab hogi?", "meri shaadi kab hogi?", "marriage ka time batao", "shaadi ke chances kab hain?",
          "Meri shaadi kab hogi meri kundli ke hisaab se?", "मेरी शादी कब होगी?"]
        : ["When will I get married?", "Will I ever get married?", "When is my marriage likely to happen?"];
      for (const message of phrases) assertTimingReading(c, (await conversation(advance, c.id, [message]))[0]);
    }
  });
});

test("other relationship questions keep their routes, and chart details work", async () => {
  await offline(async (advance) => {
    const id = "ai-astro-priya";
    const [general] = await conversation(advance, id, ["Meri kundli mein shaadi kaisi hai?"]);
    assert.match(general.text, /^\*\*Aapka chart\*\*\nSeedhi baat:/u, general.text);
    assert.doesNotMatch(general.text, NO_DATE, "a general question is not answered as timing");
    // Someone else's marriage and an auspicious-date question are not the seeker's own timing.
    const [brother] = await conversation(advance, id, ["Mere bhai ki shaadi kab hogi?"]);
    assert.doesNotMatch(brother.text, NO_DATE, brother.text);
    const [muhurta] = await conversation(advance, id, ["Shaadi ka shubh muhurat batao"]);
    assert.doesNotMatch(muhurta.text, NO_DATE, muhurta.text);
    // Chart details: asked after the timing reply, after a general reading, or directly; and "detail mein".
    for (const turns of [["Meri shadi kaab hogi?", "Iske chart details dikhao"], ["Meri kundli mein shaadi kaisi hai?", "Iske chart details dikhao"],
      ["Meri kundli mein shaadi ke chart details dikhao"], ["Meri shadi kaab hogi?", "Aur detail mein batao"]]) {
      const details = (await conversation(advance, id, turns)).at(-1);
      assert.equal(details.model, false, `${turns.join(" / ")}: ${details.text}`);
      assert.match(details.text, /House 7[\s\S]*D9 · Navamsha/u, `${turns.join(" / ")}:\n${details.text}`);
    }
  });
});

test("without a saved chart or without consent, the room asks for that step and claims nothing", async () => {
  await offline(async (advance) => {
    const [noProfile] = await conversation(advance, "ai-astro-priya", ["Meri shadi kaab hogi?"], { saved: false });
    assert.equal(noProfile.model, false, noProfile.text);
    assert.match(noProfile.text, /birth date|birth time|birthplace|birth details form/iu, noProfile.text);
    const [noConsent] = await conversation(advance, "ai-astro-priya", ["Meri shadi kaab hogi?"], { consent: false });
    assert.equal(noConsent.model, false, noConsent.text);
    assert.match(noConsent.text, /private profile form|consultants aapki saved details use/iu, noConsent.text);
    for (const reply of [noProfile, noConsent]) {
      assert.doesNotMatch(reply.text, CLAIM, reply.text);
      assert.doesNotMatch(reply.text, NO_DATE, "no reading without the chart");
    }
  });
});

// A model reply that claims and denies chart access in one breath, as in the production screenshot.
const CONTRADICTORY_EN = "I can look at your birth chart and tell you about your marriage. But I can't see your chart, so I can't tell your marriage yoga. Take it one step at a time.";
const CONTRADICTORY_HI = "Main aapki kundali dekh kar aapki shaadi ke baare mein bata sakti hoon. Lekin main aapki kundali ko dekh nahi sakti, isliye shaadi ka yoga nahi bata sakti. Dheeraj rakhiye.";
// A turn every room sends to the model.
const OPEN = (c) => hindi(c) ? "Mujhe zindagi mein thoda confusion hai, aap kaise madad karengi?" : "I feel a bit confused about life lately, how would you help?";

test("all 44 consultants: a model reply never claims to see a chart the room lacks, nor denies one it has", async () => {
  await offline(async (advance) => {
    let modelTurns = 0;
    for (const c of consultants) {
      for (const reply of [CONTRADICTORY_EN, CONTRADICTORY_HI]) {
        const [turn] = await conversation(advance, c.id, [OPEN(c)], { reply });
        if (!turn.model) continue;
        modelTurns++;
        const where = `${c.id} (${c.category}):\n${turn.text}`;
        assert.ok(!(CLAIM.test(turn.text) && DENIAL.test(turn.text)), `${where}\nno contradiction`);
        if (c.category === "ASTROLOGER") {
          // The chart is ready in this room: the denial is replaced with where the chart is.
          assert.doesNotMatch(turn.text, DENIAL, where);
          assert.match(turn.text, /private chart panel/u, where);
        } else {
          // No private chart in this room: no claim to see one.
          assert.doesNotMatch(turn.text, CLAIM, where);
          assert.match(turn.text, /can't see any private chart|private kundali ya birth details nahi dekh sakti|निजी कुंडली या जन्म जानकारी नहीं देख सकती/u, where);
        }
      }
    }
    assert.ok(modelTurns >= 80, `most rooms reached the model: ${modelTurns}`);
  });
});

// A saved chart whose consent is not yet given still counts as available (asking for a reading brings up the consent
// step), so the claim stands there and only the denial is repaired. With no saved chart, the claim is the false part.
test("an astrologer room with no saved chart: a claim to read the chart becomes the missing step", async () => {
  await offline(async (advance) => {
    let checked = 0;
    for (const id of ["ai-astro-priya", "ai-astro-ananya"]) {
      const [turn] = await conversation(advance, id, ["Aap kaise kaam karti hain?"], { saved: false, reply: CONTRADICTORY_HI });
      if (!turn.model) continue;
      checked++;
      assert.doesNotMatch(turn.text, CLAIM, turn.text);
      assert.match(turn.text, /private chart panel mein save honi chahiye aur is room ko unhe use karne ki ijaazat/u, turn.text);
      assert.equal((turn.text.match(/dekh (?:nahi )?sakti/gu) ?? []).length, 1, `said once:\n${turn.text}`);
    }
    assert.ok(checked > 0, "at least one room reached the model");
  });
});
