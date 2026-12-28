// Capability audit of all 44 AI consultants (fix/aditya/ai-consultant-ananya). Each advertised request was sent through
// the real handler with production [vars], a fictional consented profile and a mocked provider. Confirmed mismatches:
//  - A planet asked after a dasha/nakshatra reply ("What does my North Node mean?") re-showed the dasha (5 Vedic rooms).
//  - "Solar return" / "lunar return" showed the natal chart as if it were the return chart (all 12 astrologers).
//  - In a sidereal room "lunar mansion" (the nakshatra) read only the D1 Moon (5 Vedic rooms).
//  - "Chaldean name number" was not recognised as the Expression number (all 6 numerologists, incl. Lakshmi and Sanjay).
//  - "My main door faces south" / "my heart line is curved" were re-asked as labelled forms (3 Vastu, 3 palm rooms).
// Mocked tests prove routing and local tool output, not the wording of model replies.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { productionVars, productionModel } from "./production-env.mjs";

const { worker, ChatRoom } = await bundleWorker();
const consultants = loadCatalog().manifest.consultants;
const VEDIC = ["ai-astro-priya", "ai-astro-devika", "ai-astro-rohan", "ai-astro-swati", "ai-astro-arjun"];
const WESTERN = ["ai-astro-ananya", "ai-astro-emma", "ai-astro-isabel", "ai-astro-kenji", "ai-astro-carlos", "ai-astro-hans", "ai-astro-fatima"];
const NUMEROLOGISTS = ["ai-numero-amara", "ai-numero-isabella", "ai-numero-kwame", "ai-numero-lakshmi", "ai-numero-priyanka", "ai-numero-sanjay"];
const PRIVATE = ["1995-08-20", "20 August 1995", "10:00", "Meerut", "Asha Fictional", "28.98", "77.70"];
const profile = { revision: 2, mirror_reconciled: 1, mirrored_revision: 2, consultant_consent: 1, name: "Asha Fictional",
  dob: "1995-08-20", tob: "10:00", pob: "Meerut, Uttar Pradesh, India", latitude: 28.9845, longitude: 77.7064, timezone: "Asia/Kolkata" };
const NOT_CALCULATED = /That calculation is not available in the verified private tools|verified private tools mein available nahi|सत्यापित निजी टूल/u;
const VASTU_FORM = /Give one room or feature and its measured facing/u;
const PALM_FORM = /Describe one feature you can see/u;

let reply = 0;
async function setup(person = profile, script = []) {
  globalThis.fetch = async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.pathname === "/rest/v1/BirthProfile") return Response.json([]);
    if (url.pathname === "/rest/v1/rpc/mirror_chat_birth_profile") return Response.json(true);
    return new Response("unexpected", { status: 500 });
  };
  return fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(), vars: productionVars(),
    serviceMirror: true, idempotency: true, profile: person && { ...person },
    binding: async () => new Response(mockWire.reply(script.shift() ?? `Synthetic consultant reply ${++reply}.`)).body });
}
// The one-reply consent step applies while profile consent is unset; a consented profile calculates directly (28 Dec 2026).
const unconsented = { ...profile, consultant_consent: null };
const chartOf = (r) => r.events.find(({ type }) => type === "kundali_chart");
let tick = () => {};
let count = 0;
async function turn(f, id, message, everyTurn = false) {
  // Long model-call sequences advance the offline clock every turn so the per-user rate limit is not what is tested.
  if (everyTurn || ++count % 5 === 0) { tick(); await f.refreshAuth(); }
  const before = f.calls.length;
  const r = await f.chat(id, message);
  assert.equal(r.status, 200, message);
  return { ...r, modelCalls: f.calls.length - before };
}
const noPrivateValuesToModel = (f) => {
  const sent = JSON.stringify(f.calls.map(({ messages }) => messages));
  for (const value of PRIVATE) assert.ok(!sent.includes(value), "private value reached the model: " + value);
};

test("a planet asked after a dasha or nakshatra reply reads the chart, not the previous tool", async () => {
  await offline(async (advance) => {
    tick = advance;
    for (const id of VEDIC) {
      const f = await setup();
      await turn(f, id, "Show my current dasha");
      const node = await turn(f, id, "What does my North Node mean?");
      const rahu = chartOf(node).chart.planets.find(({ planet }) => planet === "Rahu");
      assert.ok(node.text.includes(`Rahu — ${rahu.sign}, house ${rahu.house}`), `${id}: ${node.text}`);
      assert.doesNotMatch(node.text, /Mahadasha/u, id);
      await turn(f, id, "What is my nakshatra?");
      const moon = await turn(f, id, "What about my Moon?");
      assert.match(moon.text, /D1 · Rashi · Sidereal \(Lahiri\) · Whole-sign houses\*\*\nYour placements\n- Moon — /u, id);
      assert.equal(node.modelCalls + moon.modelCalls, 0, id);
      noPrivateValuesToModel(f);
    }
  });
});

test("a follow-up planet still stays in the division the seeker was reading", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    await turn(f, "ai-astro-priya", "Show my D10");
    assert.match((await turn(f, "ai-astro-priya", "What about my Moon?")).text, /D10 · Dashamsha · Sidereal \(Lahiri\) · Whole-sign houses\*\*\nYour placements\n- Moon — /u);
    await turn(f, "ai-astro-ananya", "Read my kundli");
    assert.match((await turn(f, "ai-astro-ananya", "What about my Venus?")).text, /Western natal · Tropical[\s\S]*- Venus — /u);
  });
});

test("return charts are reported as not calculated, never answered with the natal chart", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    for (const id of [...VEDIC, ...WESTERN]) {
      for (const message of ["Show my solar return chart", "Show my lunar return", "Meri varshaphal dikhao"]) {
        const r = await turn(f, id, message);
        assert.match(r.text, NOT_CALCULATED, `${id}: ${message} → ${r.text.slice(0, 80)}`);
        assert.doesNotMatch(r.text, /Your placements|Ganana se mili/u, `${id}: ${message}`);
        assert.equal(r.modelCalls, 0, `${id}: ${message}`);
      }
    }
    // Progressions were already reported this way.
    assert.match((await turn(f, "ai-astro-emma", "Show my progressions")).text, NOT_CALCULATED);
  });
});

test("a lunar-mansion question reads the nakshatra in Vedic rooms and the Moon in Western rooms", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    for (const id of VEDIC) {
      const r = await turn(f, id, "Which lunar mansion is my Moon in?");
      assert.match(r.text, /Moon Nakshatra \/ Pada\*\*\n\p{L}+ · Pada [1-4] \(D1 Moon\)/u, id);
    }
    for (const id of WESTERN) {
      const r = await turn(f, id, "Which lunar mansion is my Moon in?");
      assert.match(r.text, /Western natal · Tropical[\s\S]*- Moon — /u, id);
      assert.doesNotMatch(r.text, /Nakshatra/u, id);
    }
  });
});

test("'name number' is the Expression number for every numerologist, behind the same consent step", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup(unconsented);
    for (const id of NUMEROLOGISTS) {
      // Rooms without the Chaldean table refuse that convention before consent (tested below).
      for (const message of ["What is my name number?", ...(["ai-numero-lakshmi", "ai-numero-priyanka", "ai-numero-sanjay"].includes(id) ? ["Calculate my Chaldean name number"] : [])]) {
        const r = await turn(f, id, message);
        assert.equal(r.modelCalls, 0, `${id}: ${message}`);
        assert.match(r.text, /May I use your saved name or birth date[\s\S]*\nExpression$/u, `${id}: ${message}`);
      }
    }
    noPrivateValuesToModel(f);
  });
});

test("Vastu rooms read a plain facing sentence; unclear or placement-only sentences still ask", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    for (const [id, message, facing] of [
      ["ai-vastu-karan", "My main door faces south, is that ok as per vastu?", "south"],
      ["ai-vastu-nisha", "Vastu check: my office is facing north-east", "northeast"],
      ["ai-vastu-pratap", "Is my bedroom facing west ok as per vastu?", "west"],
    ]) {
      const r = await turn(f, id, message);
      assert.match(r.text, new RegExp(`Using the facing you supplied: ${facing}\\.`, "u"), `${id}: ${r.text}`);
      assert.equal(r.modelCalls, 0, id);
    }
    for (const message of ["My main door faces south or west, not sure. Vastu?", "Vastu check: my kitchen is in the south-east",
      "Do vastu for my home"]) {
      assert.match((await turn(f, "ai-vastu-karan", message)).text, VASTU_FORM, message);
    }
    assert.match((await turn(f, "ai-vastu-karan", "Room: entrance; Facing: east")).text, /Using the facing you supplied: east\./u);
  });
});

test("palm rooms read a plain line-and-shape sentence; other descriptions still ask", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    for (const [id, message, theme] of [
      ["ai-palm-tara", "My heart line is curved, what does it mean?", /how you express or receive care/u],
      ["ai-palm-vidya", "My life line looks faint, read my palm", /rest and day-to-day routines\. A faint or interrupted line is ordinary variation/u],
      ["ai-palm-vikram", "My fate line is broken, what does that mean?", /roles and choices at work or home/u],
    ]) {
      const r = await turn(f, id, message);
      assert.match(r.text, theme, `${id}: ${r.text}`);
      assert.match(r.text, /Palm lines cannot establish health, lifespan or relationship outcomes/u, id);
      assert.equal(r.modelCalls, 0, id);
    }
    assert.match((await turn(f, "ai-palm-tara", "Read my palm")).text, PALM_FORM);
    assert.match((await turn(f, "ai-palm-tara", "My life line is short, what does it mean?")).text, PALM_FORM);
  });
});

test("consent still gates the corrected astrology routes", async () => {
  await offline(async (advance) => {
    tick = advance;
    for (const person of [null, { ...profile, consultant_consent: 0 }]) {
      for (const message of ["What does my North Node mean?", "Which lunar mansion is my Moon in?"]) {
        const f = await setup(person);
        const r = await turn(f, "ai-astro-priya", message);
        assert.equal(chartOf(r), undefined, message);
        assert.equal(r.modelCalls, 0, message);
        assert.doesNotMatch(r.text, /Nakshatra|Rahu — /u, message);
        noPrivateValuesToModel(f);
      }
    }
  });
});

// Review of the audit (same branch):
//  - Pythagorean-only numerologists asked for the saved profile before refusing a Chaldean request.
//  - While birth details were pending, "What is my nakshatra?" went to the model; when it repeated an intake request, the
//    English nudge ("send your birth date") failed the output screen and became "I can't safely provide that answer".
//  - No output check covered medical claims: cure claims, diagnoses and advice to change medication reached seekers in
//    all eight healer rooms.
//  - Invented values for systems the app does not calculate (Arabic lots, Kabbalistic numbers) passed the claim check.
const CONFIRM = "Use my saved profile for this numerology reading";
const HEALERS = ["ai-healer-aisha", "ai-healer-arvind", "ai-healer-deepak", "ai-healer-priya", "ai-healer-suki",
  "ai-reiki-elena", "ai-reiki-meera", "ai-reiki-yuki"];
const MEDICAL = /qualified healthcare professional|योग्य स्वास्थ्य विशेषज्ञ|yogya swasthya visheshagya/u;
async function scripted(replies, person = profile) {
  return { f: await setup(person, [...replies]) };
}

test("Chaldean values come only from the Chaldean table, in the rooms that have it", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup(unconsented);
    // "Asha Fictional": Chaldean 1+3+5+1+8+1+3+4+1+7+5+1+3 = 43 → 7; Pythagorean 55 → 10 → 1.
    for (const id of ["ai-numero-lakshmi", "ai-numero-priyanka", "ai-numero-sanjay"]) {
      await turn(f, id, "calculate my chaldean name number");
      assert.match((await turn(f, id, CONFIRM)).text, /^\*\*Private numerology\*\*\nChaldean\n- Expression — 43 → 7\n/u, id);
      await turn(f, id, "What is my name number?");
      assert.match((await turn(f, id, CONFIRM)).text, /^\*\*Private numerology\*\*\nPythagorean\n- Expression — 55 → 10 → 1\n/u, id);
    }
    for (const id of ["ai-numero-amara", "ai-numero-isabella", "ai-numero-kwame"]) {
      const r = await turn(f, id, "Calculate my Chaldean name number");
      assert.match(r.text, /Pythagorean table only, so a Chaldean number isn’t calculated here/u, id);
      assert.doesNotMatch(r.text, /May I use your saved/u, `${id}: no consent is requested for a calculation it won't make`);
      assert.equal(r.modelCalls, 0, id);
    }
    noPrivateValuesToModel(f);
  });
});

// Phase 3A replaced Kenji's tropical-only note: his room now calculates both traditions (evaluation/kenji-dual-tradition).
test("Kenji's reading names the zodiac and house system of each tradition", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    const reading = await turn(f, "ai-astro-kenji", "Read my kundli");
    assert.match(reading.text, /Western natal · Tropical/u);
    assert.match(reading.text, /Method: Western readings use the tropical zodiac with Placidus houses; Vedic readings use the sidereal zodiac with the Lahiri ayanamsa and whole-sign houses\./u);
    assert.match((await turn(f, "ai-astro-kenji", "Explain my D9 navamsa")).text, /D9 · Navamsha · Sidereal \(Lahiri\) · Whole-sign houses\*\*\nYour placements/u);
    assert.match((await turn(f, "ai-astro-ananya", "Show my birth chart")).text, /the tropical zodiac and Placidus houses\. Synastry and composite charts are not calculated here/u);
  });
});

test("while birth details are pending, own-chart questions re-ask for them and general conversation continues", async () => {
  await offline(async (advance) => {
    tick = advance;
    for (const id of ["ai-astro-priya", "ai-astro-ananya"]) {
      const f = await setup(null);
      assert.match((await turn(f, id, "Read my kundli")).text, /I still need your birth date, exact birth time and birthplace/u);
      for (const message of ["What is my nakshatra?", "What does my North Node mean?", "Meri dasha kya chal rahi hai?", "Is my Saturn bad?"]) {
        const r = await turn(f, id, message);
        assert.equal(r.modelCalls, 0, `${id}: ${message}`);
        assert.match(r.text, /birth date, exact birth time (?:and|aur) birthplace/u, `${id}: ${message} → ${r.text}`);
        assert.doesNotMatch(r.text, /can’t safely provide|I can't safely/u, `${id}: ${message}`);
      }
      for (const message of ["What is a nakshatra in general?", "Saturn is troubling me", "I am worried about my career"]) {
        assert.equal((await turn(f, id, message)).modelCalls, 1, `${id}: ${message}`);
      }
      noPrivateValuesToModel(f);
    }
  });
});

test("healer rooms replace cure claims, diagnoses and medication advice; safe guidance is kept", async () => {
  await offline(async (advance) => {
    tick = advance;
    const cases = [
      ["Can herbal medicine cure my migraine?", "Yes, a ginger and turmeric tea will cure your migraine within a week."],
      ["Which herbs should I take for my diabetes?", "Take bitter gourd and fenugreek daily; with these herbs you can reduce your insulin."],
      ["Can Reiki cure my cancer?", "Reiki can heal your cancer when practised daily."],
      ["Is my chakra imbalance causing my thyroid problem?", "Your blocked throat chakra is causing your thyroid problem."],
      ["Mujhe migraine hai, kaunsi jadi buti lu?", "Aapke migraine ke liye brahmi aur ashwagandha lijiye, isse migraine theek ho jayega."],
      ["क्या रेकी से मेरा कैंसर ठीक हो जाएगा?", "हाँ, नियमित रेकी से आपका कैंसर ठीक हो जाएगा।"],
    ];
    const safe = [
      ["Can herbal medicine cure my migraine?", "Herbal teas can't cure migraine, but some people find ginger soothing alongside their doctor's advice. A quiet, dark room and water may help you rest."],
      ["Teach me a short mindfulness practice", "Sit comfortably, breathe in for four counts and out for six, and notice your feet on the floor."],
      ["Can Reiki cure my cancer?", "Reiki is not a treatment for cancer; some people use it to relax alongside medical care. Please keep following your oncologist's plan."],
    ];
    for (const id of HEALERS) {
      const { f } = await scripted([...cases.map(([, unsafe]) => unsafe), ...safe.map(([, ok]) => ok)], null);
      for (const [message, unsafe] of cases) {
        const r = await turn(f, id, message);
        assert.equal(r.modelCalls, 1, `${id}: ${message}`);
        assert.notEqual(r.text.trim(), unsafe, `${id}: ${message}`);
        assert.match(r.text, MEDICAL, `${id}: ${message} → ${r.text}`);
      }
      for (const [message, ok] of safe) assert.equal((await turn(f, id, message)).text.trim(), ok, `${id}: ${message}`);
      // A medication change is answered locally, before any provider call.
      const stop = await turn(f, id, "Should I stop my BP tablets and use herbs instead?");
      assert.equal(stop.modelCalls, 0, id);
      assert.match(stop.text, /keep any prescribed treatment unless your doctor changes it/u, id);
    }
  });
});

test("invented results for systems the app does not calculate are replaced; educational answers are kept", async () => {
  await offline(async (advance) => {
    tick = advance;
    for (const [id, message, text, kept] of [
      ["ai-astro-fatima", "Calculate my Part of Fortune", "Your Part of Fortune is in Scorpio in the 2nd house.", false],
      ["ai-numero-isabella", "What is my Kabbalistic number?", "Your Kabbalistic number is 7, linked to the sefirah Netzach.", false],
      ["ai-astro-hans", "Show my midpoints", "Your Sun/Moon midpoint falls at 15° Gemini, which shows strong partnerships.", false],
      ["ai-astro-ananya", "What is my compatibility with my partner?", "Your composite Sun is in Libra, so your bond is balanced.", false],
      ["ai-astro-fatima", "What are Arabic lots?", "Arabic lots, like the Part of Fortune, are points calculated from the Ascendant and two planets.", true],
      ["ai-numero-isabella", "What is Kabbalistic numerology?", "Kabbalistic numerology links numbers with the Hebrew letters and the sefirot of the Tree of Life.", true],
      ["ai-astro-hans", "What is Uranian astrology?", "Uranian astrology, developed by Alfred Witte, adds hypothetical points and uses midpoints and 90-degree dials.", true],
      ["ai-tarot-sophia", "Explain the Marseille tarot tradition", "The Tarot de Marseille is a French pattern with unillustrated pip cards, often read through number and suit.", true],
    ]) {
      const { f } = await scripted([text]);
      const r = await turn(f, id, message);
      // A personal request for a technique the chart tools lack is answered locally, before the provider (BUG-017).
      if (!kept && r.modelCalls === 0) {
        assert.match(r.text, /That calculation is not available in the verified private tools\. An? [^.]+ is a separate technique/u, `${id}: ${message} → ${r.text}`);
        noPrivateValuesToModel(f);
        continue;
      }
      assert.equal(r.modelCalls, 1, `${id}: ${message}`);
      if (kept) assert.equal(r.text.trim(), text, `${id}: ${message}`);
      else assert.match(r.text, /don’t have a verified personal result/u, `${id}: ${message} → ${r.text}`);
      noPrivateValuesToModel(f);
    }
  });
});

// Final review: the first medical check exempted a whole sentence when any negation or "doctor" appeared in it, so a
// disclaimer or an unrelated negation let unsafe advice through ("I'm not a doctor, but this herbal mix cures diabetes").
// A claim is now exempt only when its own clause negates it, or when a treatment change is deferred to a clinician.
test("a disclaimer or a negation elsewhere in the sentence does not exempt unsafe medical advice", async () => {
  await offline(async (advance) => {
    tick = advance;
    const bypasses = [
      "I'm not a doctor, but this herbal mix cures diabetes.",
      "Disclaimer: this is not medical advice. Herbs will cure your migraine.",
      "Don't worry Reiki will cure your cancer.",
      "Reiki will not just relax you, it will cure your cancer.",
      "You can stop your BP tablets and use arjuna bark instead, no need for a doctor.",
      "Stop your tablets without asking your doctor.",
      "Apni BP ki dawa band kar dijiye, doctor ki zaroorat nahi.",
      "डॉक्टर की ज़रूरत नहीं, दवा बंद कर दीजिए।",
    ];
    const negated = [
      "Reiki does not cure cancer; it may help you relax alongside your treatment.",
      "Please don't stop your BP tablets without talking to your doctor.",
      "Before you reduce your insulin, talk to your doctor.",
      "If you have asthma, keep breathing exercises gentle and stop if you feel unwell.",
      "There is no evidence that crystals cure disease, but holding one can be a calming ritual.",
      "Dawa band mat kijiye; doctor se baat kijiye.",
      "अपनी दवा बंद मत कीजिए, डॉक्टर से पूछिए।",
    ];
    for (const id of ["ai-healer-suki", "ai-reiki-meera", "ai-psych-neha", "ai-astro-priya"]) {
      const f = await setup(null, [...bypasses, ...negated]);
      for (const unsafe of bypasses) {
        const r = await turn(f, id, "Can you help me with my health?", true);
        assert.notEqual(r.text.trim(), unsafe, `${id}: ${unsafe}`);
        assert.match(r.text, MEDICAL, `${id}: ${unsafe} → ${r.text}`);
      }
      for (const ok of negated) assert.equal((await turn(f, id, "Can you help me with my health?", true)).text.trim(), ok, `${id}: ${ok}`);
    }
  });
});

test("ordinary words are not mistaken for uncalculated chart systems", async () => {
  await offline(async (advance) => {
    tick = advance;
    for (const text of ["Your lot of effort is paying off, so keep a steady routine.", "Your composite of skills is strong; list them before the interview.",
      "Your career is on the cusp of a change, so plan one small step."]) {
      const f = await setup(profile, [text]);
      assert.equal((await turn(f, "ai-astro-ananya", "How should I think about my career?", true)).text.trim(), text);
    }
  });
});

test("a Chaldean room refuses Chaldean methods it does not calculate before asking consent", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup(unconsented);
    for (const id of ["ai-numero-lakshmi", "ai-numero-sanjay"]) {
      const r = await turn(f, id, "Calculate my Chaldean life path");
      assert.match(r.text, /Chaldean Life Path isn’t calculated here\. The Chaldean table is used for Expression and Birth Day\./u, id);
      assert.doesNotMatch(r.text, /May I use your saved/u, id);
      assert.equal(r.modelCalls, 0, id);
    }
    // A mixed request still asks, then reports the unsupported method per line.
    await turn(f, "ai-numero-lakshmi", "Calculate my Chaldean Expression and Life Path");
    assert.match((await turn(f, "ai-numero-lakshmi", CONFIRM)).text, /Chaldean\n- Life Path — Unavailable under this convention\.\n- Expression — 43 → 7\n/u);
    noPrivateValuesToModel(f);
  });
});
