// Phase 3A: Kenji (ai-astro-kenji) advertises Parashari (sidereal) and Western readings and their comparison. Each
// tradition is calculated as its own verified snapshot only when a turn or the panel asks for it, carries its own
// zodiac / ayanamsa / house labels, and is never mixed into the other. Since Phase 3B the Western snapshot uses Placidus
// houses (verified against Swiss Ephemeris: packages/astrology/tests/placidus-reference.test.ts); the Vedic one whole-sign.
// Mocked tests prove routing, calculation provenance and local output, not the wording of model replies.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { productionVars, productionModel } from "./production-env.mjs";
import { readFileSync } from "node:fs";

const { worker, ChatRoom } = await bundleWorker();
const consultants = loadCatalog().manifest.consultants;
const KENJI = "ai-astro-kenji";
const PRIVATE = ["1995-08-20", "20 August 1995", "10:00", "Meerut", "Asha Fictional", "28.98", "77.70"];
const profile = { revision: 2, mirror_reconciled: 1, mirrored_revision: 2, consultant_consent: 1, name: "Asha Fictional",
  dob: "1995-08-20", tob: "10:00", pob: "Meerut, Uttar Pradesh, India", latitude: 28.9845, longitude: 77.7064, timezone: "Asia/Kolkata" };
const WESTERN_METHOD = "western-tropical-placidus";
const WHOLE_SIGN_METHOD = "western-tropical-whole-sign";
// Swiss Ephemeris reference for the same fictional birth (1995-08-20 04:30 UT, Meerut).
const SWISS = JSON.parse(readFileSync(new URL("../../../packages/astrology/tests/fixtures/swisseph-placidus.json", import.meta.url), "utf8"))
  .fixtures.find(({ n }) => n === "asha");
const SIGNS = ["Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo", "Libra", "Scorpio", "Sagittarius", "Capricorn", "Aquarius", "Pisces"];
const swissHouse = (longitude) => SWISS.cusps.findIndex((cusp, i) =>
  (longitude - cusp + 360) % 360 < (SWISS.cusps[(i + 1) % 12] - cusp + 360) % 360) + 1;
const VEDIC_METHOD = "vedic-lahiri-whole-sign-vimshottari";
const METHOD_NOTE = /Method: Western readings use the tropical zodiac with Placidus houses; Vedic readings use the sidereal zodiac with the Lahiri ayanamsa and whole-sign houses\. Each comes from its own calculation, so placements from the two are never mixed\./u;

let reply = 0;
async function setup(person = profile) {
  globalThis.fetch = async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.pathname === "/rest/v1/BirthProfile") return Response.json([]);
    if (url.pathname === "/rest/v1/rpc/mirror_chat_birth_profile") return Response.json(true);
    return new Response("unexpected", { status: 500 });
  };
  return fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(), vars: productionVars(),
    serviceMirror: true, idempotency: true, profile: person && { ...person },
    binding: async () => new Response(mockWire.reply(`Synthetic Kenji reply ${++reply}.`)).body });
}
const chartsOf = (r) => r.events.filter(({ type }) => type === "kundali_chart");
let tick = () => {};
let count = 0;
async function turn(f, id, message, options) {
  if (++count % 4 === 0) { tick(); await f.refreshAuth(); }
  const before = f.calls.length;
  const r = await f.chat(id, message, options);
  assert.equal(r.status, 200, message);
  return { ...r, modelCalls: f.calls.length - before };
}
const noPrivateValuesToModel = (f) => {
  const sent = JSON.stringify(f.calls.map(({ messages }) => messages));
  for (const value of PRIVATE) assert.ok(!sent.includes(value), "private value reached the model: " + value);
};
const longitude = ({ signIndex, degree, minute, second }) => signIndex * 30 + degree + minute / 60 + second / 3600;
const placement = (chart, planet) => chart.planets.find((entry) => entry.planet === planet);
async function panel(f, id, query = "") {
  const response = await f.privateChart(id, "owner", query);
  assert.equal(response.status, 200);
  return response.json();
}

test("Kenji reads the Western and the Vedic chart, each from the engine its tradition uses", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    const western = await turn(f, KENJI, "Read my kundli");
    const [westernChart] = chartsOf(western);
    assert.equal(westernChart.provenance.method, WESTERN_METHOD);
    assert.match(western.text, /\*\*Western natal · Tropical · Placidus houses\*\*/u);
    assert.doesNotMatch(western.text, /D1|Rashi|Jyotish|sidereal chart/u);
    assert.match(western.text, METHOD_NOTE);

    const vedic = await turn(f, KENJI, "Show my Vedic chart");
    const [vedicChart] = chartsOf(vedic);
    assert.equal(vedicChart.provenance.method, VEDIC_METHOD);
    assert.match(vedic.text, /\*\*D1\*\*[\s\S]*Ascendant — Virgo[\s\S]*Traditional Jyotish interpretation/u);
    assert.doesNotMatch(vedic.text, /Tropical|Western natal|Method:/u, "the method note is said once per conversation");
    // Kenji's Parashari reading uses D1 and D9 only.
    assert.deepEqual(vedicChart.divisionalCharts.map(({ division }) => division), [9]);
    assert.equal(western.modelCalls + vedic.modelCalls, 0);

    // The same engines as the verified single-tradition rooms: Ananya (Western) and Priya (Vedic).
    const ananya = chartsOf(await turn(f, "ai-astro-ananya", "Read my kundli"))[0];
    const priya = chartsOf(await turn(f, "ai-astro-priya", "Show my D1 chart"))[0];
    assert.deepEqual(westernChart.chart, ananya.chart);
    assert.deepEqual(vedicChart.chart, priya.chart);

    // Same birth instant, two zodiacs: every body is offset by the Lahiri ayanamsa (about 23.8° in 1995).
    for (const planet of ["Sun", "Moon", "Mercury", "Venus", "Mars", "Jupiter", "Saturn"]) {
      const offset = (longitude(placement(westernChart.chart, planet)) - longitude(placement(vedicChart.chart, planet)) + 360) % 360;
      assert.ok(offset > 23.7 && offset < 23.9, `${planet}: ${offset}`);
    }
    // Western: Placidus. Every cusp sign and every planet's house match Swiss Ephemeris for this birth.
    westernChart.chart.houses.forEach(({ house, sign }) => assert.equal(sign, SIGNS[Math.floor(SWISS.cusps[house - 1] / 30)], `cusp ${house}`));
    for (const [planet, longitude] of Object.entries(SWISS.planets)) {
      assert.equal(placement(westernChart.chart, planet).house, swissHouse(longitude), planet);
    }
    // Here Placidus and whole-sign disagree (the Moon sits just before the 9th cusp), so the house system is real.
    assert.equal(placement(westernChart.chart, "Moon").house, 8);
    assert.match(western.text, /Moon — Gemini, house 8\b/u);
    // Vedic: whole-sign houses, house n is the nth sign from the lagna's sign.
    const first = vedicChart.chart.houses[0].sign;
    assert.equal(first, vedicChart.chart.ascendantSign);
    vedicChart.chart.houses.forEach(({ house, sign }) => assert.equal(sign, SIGNS[(SIGNS.indexOf(first) + house - 1) % 12]));
    noPrivateValuesToModel(f);
  });
});

test("a comparison sets both verified charts side by side under their own labels", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    const western = chartsOf(await turn(f, KENJI, "Show my Western chart"))[0].chart;
    const vedic = chartsOf(await turn(f, KENJI, "Show my Vedic chart"))[0].chart;
    for (const question of ["Compare my Vedic and Western charts", "Compare both systems for my Sun and Venus",
      "Mera Vedic aur Western chart compare karo"]) {
      const r = await turn(f, KENJI, question);
      assert.equal(r.modelCalls, 0, question);
      const westernAt = r.text.indexOf("**Western · tropical zodiac · Placidus houses**");
      const vedicAt = r.text.indexOf("**Vedic · sidereal zodiac (Lahiri ayanamsa) · whole-sign houses**");
      const sideAt = r.text.indexOf("**Side by side**");
      assert.ok(westernAt > 0 && vedicAt > westernAt && sideAt > vedicAt, `${question}: ${r.text}`);
      // Each section lists only its own snapshot's placements.
      const westernSection = r.text.slice(westernAt, vedicAt);
      const vedicSection = r.text.slice(vedicAt, sideAt);
      const sun = (chart) => placement(chart, "Sun");
      assert.match(westernSection, new RegExp(`Sun — ${sun(western).sign}, (?:house|bhav) ${sun(western).house}\\b`, "u"));
      assert.match(vedicSection, new RegExp(`Sun — ${sun(vedic).sign}, (?:house|bhav) ${sun(vedic).house}\\b`, "u"));
      assert.doesNotMatch(westernSection, /D1|Jyotish/u);
      assert.doesNotMatch(vedicSection, /Tropical|Western symbolic/u);
      const side = r.text.slice(sideAt);
      assert.ok(side.includes(`- Ascendant: ${western.ascendantSign} (tropical) · ${vedic.ascendantSign} (sidereal)`), side);
      for (const planet of /Venus/u.test(question) ? ["Sun", "Moon", "Venus"] : ["Sun", "Moon"]) {
        assert.ok(side.includes(`- ${planet}: ${placement(western, planet).sign} (tropical) · ${placement(vedic, planet).sign} (sidereal)`), `${planet}: ${side}`);
      }
      assert.match(side, /offset by the ayanamsa|ayanamsa ka antar/u);
      // The panel event is the default (Western) snapshot.
      assert.deepEqual(chartsOf(r).map(({ provenance }) => provenance.method), [WESTERN_METHOD]);
    }
    // Asking about the two systems in general is conversation, not a calculation.
    const general = await turn(f, KENJI, "What is the difference between tropical and sidereal astrology?");
    assert.equal(general.modelCalls, 1);
    assert.equal(chartsOf(general).length, 0);
    noPrivateValuesToModel(f);
  });
});

test("follow-ups keep the tradition in use until the seeker names another", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    const vedic = chartsOf(await turn(f, KENJI, "Show my Vedic chart"))[0].chart;
    const moon = await turn(f, KENJI, "What about my Moon?");
    assert.equal(chartsOf(moon)[0].provenance.method, VEDIC_METHOD);
    assert.match(moon.text, new RegExp(`D1 · Rashi · Sidereal \\(Lahiri\\) · Whole-sign houses\\*\\*\\nCalculated placements\\n- Moon — ${placement(vedic, "Moon").sign}, house ${placement(vedic, "Moon").house}\\b`, "u"));
    const nakshatra = await turn(f, KENJI, "What is my nakshatra?");
    assert.match(nakshatra.text, /Moon Nakshatra \/ Pada\*\*\n\p{L}+ · Pada [1-4] \(D1 Moon\)/u);
    const d9 = await turn(f, KENJI, "Explain my D9");
    assert.match(d9.text, /\*\*D9 · Navamsha · Sidereal \(Lahiri\) · Whole-sign houses\*\*/u);

    // Naming the Western system switches the chart and drops the Vedic tools.
    const westernMoon = await turn(f, KENJI, "What is my Western Moon sign?");
    const western = chartsOf(westernMoon)[0];
    assert.equal(western.provenance.method, WESTERN_METHOD);
    assert.match(westernMoon.text, new RegExp(`Western natal · Tropical · Placidus houses\\*\\*\\nCalculated placements\\n- Moon — ${placement(western.chart, "Moon").sign}`, "u"));
    assert.doesNotMatch(westernMoon.text, /Nakshatra|D9|Navamsha/u);
    const venus = await turn(f, KENJI, "And my Venus?");
    assert.equal(chartsOf(venus)[0].provenance.method, WESTERN_METHOD);
    assert.match(venus.text, new RegExp(`Venus — ${placement(western.chart, "Venus").sign}, house ${placement(western.chart, "Venus").house}\\b`, "u"));
    const node = await turn(f, KENJI, "What does my North Node mean?");
    assert.match(node.text, /North Node — /u);
    const rahu = await turn(f, KENJI, "What about my Rahu?");
    assert.equal(chartsOf(rahu)[0].provenance.method, VEDIC_METHOD);
    assert.match(rahu.text, new RegExp(`Rahu — ${placement(vedic, "Rahu").sign}, house ${placement(vedic, "Rahu").house}\\b`, "u"));
    noPrivateValuesToModel(f);
  });
});

test("Kenji's charts need a saved profile and consent in either tradition", async () => {
  await offline(async (advance) => {
    tick = advance;
    for (const question of ["Show my Vedic chart", "Compare my Vedic and Western charts", "Read my kundli"]) {
      const missing = await setup(null);
      const r = await turn(missing, KENJI, question);
      assert.equal(chartsOf(r).length, 0, question);
      assert.equal(r.modelCalls, 0, question);
      assert.match(r.text, /birth/iu, question);
      for (const consent of [0, null]) {
        const denied = await setup({ ...profile, consultant_consent: consent });
        const d = await turn(denied, KENJI, question);
        assert.equal(chartsOf(d).length, 0, `${question} consent=${consent}`);
        assert.equal(d.modelCalls, 0, `${question} consent=${consent}`);
        assert.doesNotMatch(d.text, /Calculated placements|Side by side/u, `${question} consent=${consent}`);
        const view = await panel(denied, KENJI, "?tradition=vedic");
        assert.equal(view.chart, null, `panel consent=${consent}`);
        noPrivateValuesToModel(denied);
      }
    }
  });
});

test("a profile edit invalidates both traditions and a stale comparison is not replayed", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    const turnId = crypto.randomUUID();
    const first = await turn(f, KENJI, "Compare my Vedic and Western charts", { turnId });
    assert.match(first.text, /Side by side/u);
    // An identical retry replays the stored reply and rebuilds both snapshots.
    const again = await f.requestChat(KENJI, "Compare my Vedic and Western charts", { turnId });
    const replayed = await again.text();
    assert.ok(replayed.includes(JSON.stringify(first.text).slice(1, 60)), "same reply replayed");
    assert.match(replayed, /"type":"kundali_chart"/u);

    const before = (await panel(f, KENJI, "?tradition=vedic")).chart.chart;
    assert.equal((await f.editPrivateChart(KENJI, { expectedRevision: f.profile().revision, tob: "16:00" })).status, 200);
    const stale = await f.requestChat(KENJI, "Compare my Vedic and Western charts", { turnId });
    const staleText = await stale.text();
    assert.doesNotMatch(staleText, /Side by side|"type":"kundali_chart"/u);

    // The next turn and the panel read the edited profile in both traditions.
    const after = await panel(f, KENJI, "?tradition=vedic");
    assert.notDeepEqual(after.chart.chart.ascendantSign, before.ascendantSign);
    const westernAfter = await panel(f, KENJI);
    assert.equal(westernAfter.chart.provenance.method, WESTERN_METHOD);
    const fresh = await turn(f, KENJI, "Compare my Vedic and Western charts");
    assert.ok(fresh.text.includes(`- Ascendant: ${westernAfter.chart.chart.ascendantSign} (tropical) · ${after.chart.chart.ascendantSign} (sidereal)`), fresh.text);
    noPrivateValuesToModel(f);
  });
});

test("the panel shows one tradition at a time and only Kenji's room offers both", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    const western = await panel(f, KENJI);
    assert.equal(western.chart.provenance.method, WESTERN_METHOD);
    assert.deepEqual(western.traditions, ["western", "vedic"]);
    assert.equal(western.tradition, "western");
    const vedic = await panel(f, KENJI, "?tradition=vedic");
    assert.equal(vedic.chart.provenance.method, VEDIC_METHOD);
    assert.equal(vedic.tradition, "vedic");
    assert.equal(vedic.revision, western.revision);
    // Other rooms ignore the parameter and keep their single tradition.
    for (const [id, method] of [["ai-astro-ananya", WESTERN_METHOD], ["ai-astro-emma", WESTERN_METHOD], ["ai-astro-hans", WHOLE_SIGN_METHOD],
      ["ai-astro-priya", VEDIC_METHOD]]) {
      for (const query of ["", "?tradition=vedic", "?tradition=western"]) {
        const view = await panel(f, id, query);
        assert.equal(view.chart.provenance.method, method, `${id}${query}`);
        assert.equal(view.traditions, undefined, `${id}${query}`);
      }
    }
    assert.equal((await f.privateChart(KENJI, "outsider", "?tradition=vedic")).status, 403);
  });
});

test("Ananya and Emma read Placidus houses; the other Western rooms keep whole-sign", async () => {
  await offline(async (advance) => {
    tick = advance;
    for (const id of ["ai-astro-ananya", "ai-astro-emma"]) {
      const f = await setup();
      const r = await turn(f, id, "Show my Vedic chart");
      assert.notEqual(chartsOf(r)[0]?.provenance.method, VEDIC_METHOD, id);
      const natal = await turn(f, id, "Read my kundli");
      const [event] = chartsOf(natal);
      assert.equal(event.provenance.method, WESTERN_METHOD, id);
      assert.match(natal.text + r.text, /the tropical zodiac and Placidus houses\./u, id);
      assert.match(natal.text, /Western natal · Tropical · Placidus houses/u, id);
      for (const [planet, longitude] of Object.entries(SWISS.planets)) assert.equal(placement(event.chart, planet).house, swissHouse(longitude), `${id} ${planet}`);
    }
    for (const id of ["ai-astro-isabel", "ai-astro-carlos", "ai-astro-hans", "ai-astro-fatima"]) {
      const f = await setup();
      const natal = await turn(f, id, "Read my kundli");
      assert.equal(chartsOf(natal)[0].provenance.method, WHOLE_SIGN_METHOD, id);
      assert.doesNotMatch(natal.text, /Placidus houses\*\*|· Placidus/u, id);
    }
  });
});

test("a high-latitude birth gets Swiss-Ephemeris Placidus houses; beyond 66° no private chart is calculated", async () => {
  await offline(async (advance) => {
    tick = advance;
    // Fictional birth at the Reykjavik reference instant (2010-03-21 06:00 UT, 64.1°N), where Placidus houses are
    // strongly unequal (the 4th–6th span 25°).
    const reykjavik = JSON.parse(readFileSync(new URL("../../../packages/astrology/tests/fixtures/swisseph-placidus.json", import.meta.url), "utf8"))
      .fixtures.find(({ n }) => n === "reykjavik");
    const north = { ...profile, dob: "2010-03-21", tob: "06:00", pob: "Reykjavik, Iceland", latitude: reykjavik.lat, longitude: reykjavik.lng,
      timezone: "Atlantic/Reykjavik" };
    const houseOf = (longitude) => reykjavik.cusps.findIndex((cusp, i) =>
      (longitude - cusp + 360) % 360 < (reykjavik.cusps[(i + 1) % 12] - cusp + 360) % 360) + 1;
    for (const id of ["ai-astro-ananya", "ai-astro-emma", KENJI]) {
      const f = await setup(north);
      const [event] = chartsOf(await turn(f, id, "Read my kundli"));
      assert.equal(event.provenance.method, WESTERN_METHOD, id);
      event.chart.houses.forEach(({ house, sign }) => assert.equal(sign, SIGNS[Math.floor(reykjavik.cusps[house - 1] / 30)], `${id} cusp ${house}`));
      for (const [planet, longitude] of Object.entries(reykjavik.planets)) assert.equal(placement(event.chart, planet).house, houseOf(longitude), `${id} ${planet}`);
    }
    // The private chart service refuses |latitude| ≥ 66° in every tradition (existing policy), below the 66.56° where
    // Placidus itself becomes undefined; the package refuses Placidus there explicitly (placidus-reference.test.ts).
    const polar = { ...profile, pob: "Tromso, Troms, Norway", latitude: 69.6492, longitude: 18.9553, timezone: "Europe/Oslo" };
    for (const id of ["ai-astro-ananya", KENJI, "ai-astro-isabel", "ai-astro-priya"]) {
      const f = await setup(polar);
      const r = await turn(f, id, "Read my kundli");
      assert.equal(chartsOf(r).length, 0, id);
      assert.doesNotMatch(r.text, /Calculated placements|Placidus/u, id);
      assert.equal((await panel(f, id)).chart, null, id);
    }
  });
});

test("stored replies replay a chart only from the same method and Western calculation version", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    // The stored id is derived from the client turn id; the turn just completed is the newest completed row.
    const rewrite = async (change) => {
      const row = await f.env.DB.prepare("SELECT id, completion FROM ai_chat_turn WHERE completion IS NOT NULL ORDER BY rowid DESC LIMIT ?").bind(1).first();
      const parsed = JSON.parse(row.completion);
      change(parsed);
      await f.env.DB.prepare("UPDATE ai_chat_turn SET completion = ? WHERE id = ?").bind(JSON.stringify(parsed), row.id).run();
      return parsed;
    };
    const cases = [
      // [room, what the stored record is made to look like, should the chart replay]
      ["ai-astro-ananya", "current", (c) => { assert.deepEqual(c.chartMethods, [WESTERN_METHOD]); assert.equal(c.westernChartVersion, 2); }, true],
      ["ai-astro-ananya", "pre-3B Western (no method, no version)", (c) => { delete c.chartMethods; delete c.westernChartVersion; }, false],
      ["ai-astro-isabel", "pre-3B whole-sign Western (old obliquity)", (c) => { assert.deepEqual(c.chartMethods, [WHOLE_SIGN_METHOD]); delete c.chartMethods; delete c.westernChartVersion; }, false],
      ["ai-astro-ananya", "older Western calculation version", (c) => { c.westernChartVersion = 1; }, false],
      ["ai-astro-ananya", "read from a different method", (c) => { c.chartMethods = [WHOLE_SIGN_METHOD]; }, false],
      [KENJI, "comparison missing its version", (c) => { assert.deepEqual(c.chartMethods, [WESTERN_METHOD, VEDIC_METHOD]); delete c.westernChartVersion; }, false],
      ["ai-astro-priya", "pre-3B Vedic (unchanged calculation)", (c) => { assert.deepEqual(c.chartMethods, [VEDIC_METHOD]); assert.equal(c.westernChartVersion, undefined); delete c.chartMethods; }, true],
    ];
    for (const [id, label, change, replays] of cases) {
      tick(); await f.refreshAuth();
      const turnId = crypto.randomUUID();
      const message = id === KENJI ? "Compare my Vedic and Western charts" : "Read my kundli";
      assert.equal(chartsOf(await turn(f, id, message, { turnId })).length > 0, true, label);
      await rewrite(change);
      tick(); await f.refreshAuth();
      const text = await (await f.requestChat(id, message, { turnId })).text();
      if (replays) assert.match(text, /"type":"kundali_chart"/u, label);
      else assert.doesNotMatch(text, /"type":"kundali_chart"|Calculated placements/u, label);
    }
  });
});
