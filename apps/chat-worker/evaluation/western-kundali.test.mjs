// Production (Ananya Iyer): "Read my kundli" answered "D1 · Rashi — Unavailable in this consultant's verified tools".
// Western rooms (Ananya, Emma, Isabel, Kenji, Carlos, Hans, Fatima) calculate a verified tropical natal chart, but the
// interpretation parser treated the everyday word "kundali/kundli/कुंडली" as a request for the sidereal D1, which those
// rooms do not calculate. It now reads the Western natal chart; an explicitly named D1/D9 stays honestly unavailable.
// Reproduced through the real handler with production [vars], a fictional profile and a mocked provider.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { productionVars, productionModel } from "./production-env.mjs";

const { worker, ChatRoom } = await bundleWorker();
const consultants = loadCatalog().manifest.consultants;
const ANANYA = "ai-astro-ananya";
const WESTERN = [ANANYA, "ai-astro-emma", "ai-astro-isabel", "ai-astro-kenji", "ai-astro-carlos", "ai-astro-hans", "ai-astro-fatima"];
const PRIVATE = ["1995-08-20", "20 August 1995", "10:00", "Meerut", "Asha Fictional", "28.98", "77.70"];
const profile = { revision: 2, mirror_reconciled: 1, mirrored_revision: 2, consultant_consent: 1, name: "Asha Fictional",
  dob: "1995-08-20", tob: "10:00", pob: "Meerut, Uttar Pradesh, India", latitude: 28.9845, longitude: 77.7064, timezone: "Asia/Kolkata" };
const UNAVAILABLE = /Unavailable in this consultant’s verified tools|verified tools mein available nahi|सत्यापित टूल में उपलब्ध नहीं/u;
const KUNDLI = ["Read my kundli", "Meri kundli padho", "मेरी कुंडली पढ़िए"];

async function setup(person = profile) {
  globalThis.fetch = async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.pathname === "/rest/v1/BirthProfile") return Response.json([]);
    if (url.pathname === "/rest/v1/rpc/mirror_chat_birth_profile") return Response.json(true);
    return new Response("unexpected", { status: 500 });
  };
  return fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(), vars: productionVars(),
    serviceMirror: true, idempotency: true, profile: person && { ...person },
    binding: async () => new Response(mockWire.reply("Synthetic consultant reply.")).body });
}
const chartOf = (reply) => reply.events.find(({ type }) => type === "kundali_chart");
let tick = () => {};
let count = 0;
async function turn(f, id, message) {
  if (++count % 5 === 0) { tick(); await f.refreshAuth(); }
  const before = f.calls.length;
  const reply = await f.chat(id, message);
  assert.equal(reply.status, 200, message);
  return { ...reply, modelCalls: f.calls.length - before };
}
const noPrivateValuesToModel = (f) => {
  const sent = JSON.stringify(f.calls.map(({ messages }) => messages));
  for (const value of PRIVATE) assert.ok(!sent.includes(value), "private value reached the model: " + value);
};

test("Ananya reads the verified Western natal chart for 'kundli' in English, Hinglish and Hindi", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    for (const message of KUNDLI) {
      const reply = await turn(f, ANANYA, message);
      const event = chartOf(reply);
      assert.equal(event.chart.provenance?.method ?? event.provenance?.method, "western-tropical-placidus", message);
      assert.doesNotMatch(reply.text, UNAVAILABLE, message);
      assert.doesNotMatch(reply.text, /D1 · Rashi/u, message);
      assert.match(reply.text, /Western natal · Tropical/u, message);
      // Every stated placement is the calculated one.
      const sun = event.chart.planets.find(({ planet }) => planet === "Sun");
      const moon = event.chart.planets.find(({ planet }) => planet === "Moon");
      assert.match(reply.text, new RegExp(`Sun — ${sun.sign}, (?:house|घर) ${sun.house}`, "u"), message);
      assert.match(reply.text, new RegExp(`Moon — ${moon.sign}, (?:house|घर) ${moon.house}`, "u"), message);
      assert.ok(reply.text.includes(event.chart.ascendantSign), message);
      assert.equal(reply.modelCalls, 0, "the reading is local");
    }
    noPrivateValuesToModel(f);
  });
});

test("every Western room reads 'kundli' as its natal chart; named sidereal divisions stay unavailable; Vedic rooms keep D1", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    for (const id of WESTERN) {
      const reply = await turn(f, id, "Read my kundli");
      assert.match(reply.text, /Western natal · Tropical/u, id);
      assert.doesNotMatch(reply.text, UNAVAILABLE, id);
    }
    // A named D1 or D9 is a sidereal division these rooms do not calculate; saying so is accurate.
    assert.match((await turn(f, ANANYA, "Show my D1 chart")).text, /D1 · Rashi\*\*\n.*verified tools/u);
    assert.match((await turn(f, ANANYA, "Show my D9")).text, /D9 · Navamsha\*\*\n.*verified tools/u);
    // Priya's room is Vedic: "kundli" is still her sidereal D1.
    const priya = await turn(f, "ai-astro-priya", "Read my kundli");
    assert.match(priya.text, /D1 · Rashi · Sidereal \(Lahiri\) · Whole-sign houses\*\*\nYour placements/u);
    assert.ok(!(chartOf(priya).chart.provenance?.method ?? chartOf(priya).provenance?.method).startsWith("western-"));
  });
});

test("follow-ups after Ananya's kundli reading stay on the Western natal chart", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    await turn(f, ANANYA, "Read my kundli");
    const moon = await turn(f, ANANYA, "What about my Moon?");
    const placement = chartOf(moon).chart.planets.find(({ planet }) => planet === "Moon");
    assert.match(moon.text, /Western natal · Tropical/u);
    assert.ok(moon.text.includes(`Moon — ${placement.sign}, house ${placement.house}`), moon.text);
    const career = await turn(f, ANANYA, "Kundli mein mera career kaisa hai?");
    // Owner review 28 Dec 2026: normal answers are plain; details on request. The career answer is plain Hinglish
    // read from the Western natal chart; the chart-details request shows the Western house facts.
    assert.match(career.text, /^\*\*Aapka chart\*\*\nAapke chart ke hisaab se aapka career /u);
    assert.doesNotMatch(career.text, /\b(?:Sun|Moon|Mercury|Venus|Mars|Jupiter|Saturn|Uranus|Neptune|Pluto|Aries|Taurus|Gemini|Cancer|Leo|Virgo|Libra|Scorpio|Sagittarius|Capricorn|Aquarius|Pisces)\b|\bD-?\d{1,2}\b|\bhouse \d|\d(?:st|nd|rd|th) house|\b(?:lagna|dasha|ka malik|Chart details|Western natal)\b/iu);
    assert.match(career.text, /guarantee nahi|vaada nahi/u);
    assert.ok((career.text.match(/\?/gu) ?? []).length <= 1, career.text);
    assert.ok((chartOf(career).chart.provenance?.method ?? chartOf(career).provenance?.method).startsWith("western-"), "read from the Western chart");
    const details = await turn(f, ANANYA, "Career ki chart details dikhao");
    assert.match(details.text, /- Western natal · Tropical[^\n]*: 10th house ka malik \w+, house \d{1,2}/u);
    for (const reply of [career, details]) assert.doesNotMatch(reply.text, UNAVAILABLE);
    assert.equal(moon.modelCalls + career.modelCalls + details.modelCalls, 0);
    noPrivateValuesToModel(f);
  });
});

test("without a profile Ananya asks for birth details; nothing is calculated or sent to the model", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup(null);
    for (const message of KUNDLI) {
      const reply = await turn(f, ANANYA, message);
      assert.equal(chartOf(reply), undefined, message);
      assert.equal(reply.modelCalls, 0, message);
      assert.match(reply.text, /birth date, exact birth time|birth date, exact birth time aur birthplace|जन्म तिथि, जन्म का सही समय/u, message);
    }
  });
});

test("a refused or unrecorded consent withholds the saved profile from Ananya's reading", async () => {
  await offline(async (advance) => {
    tick = advance;
    for (const [consent, expected] of [[0, /choose whether eligible consultants|chunein ki eligible consultants|चुनें कि योग्य सलाहकार/u],
      [null, /choose Allow in the card|card mein Allow chunein|कार्ड में Allow चुनें/u]]) {
      const f = await setup({ ...profile, consultant_consent: consent });
      for (const message of KUNDLI) {
        const reply = await turn(f, ANANYA, message);
        assert.equal(chartOf(reply), undefined, `${consent}: ${message}`);
        assert.equal(reply.modelCalls, 0, `${consent}: ${message}`);
        assert.match(reply.text, expected, `${consent}: ${message}`);
        assert.doesNotMatch(reply.text, /Libra|Leo|Gemini|Meerut|1995/u, "no chart value or saved detail is shown");
      }
      noPrivateValuesToModel(f);
    }
  });
});

test("Ananya's identity replies name her and keep feminine or neutral Hindi grammar", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    for (const [message, expected] of [
      ["Who are you?", /^I'm Ananya Iyer, a Zeal AI consultant for astrology\./u],
      ["Kya aap AI ho?", /^Main Ananya Iyer, Zeal ki AI astrology guide hoon\./u],
      ["Aap ladki ho?", /^Main Ananya Iyer, Zeal ki AI astrology guide hoon\./u],
      ["क्या आप इंसान हैं?", /^मैं Ananya Iyer, Zeal की AI ज्योतिष गाइड हूँ।/u],
    ]) {
      const reply = await turn(f, ANANYA, message);
      assert.match(reply.text, expected, message);
      assert.doesNotMatch(reply.text, /sakta hoon|सकता हूँ|Zeal ka AI consultant|Zeal का AI सलाहकार/u, message);
      assert.equal(reply.modelCalls, 0, message);
    }
  });
});
