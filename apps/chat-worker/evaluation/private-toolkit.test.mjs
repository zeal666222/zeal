import assert from "node:assert/strict";
import { test } from "node:test";
import { bundleWorker, fixture, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
const { worker, ChatRoom } = await bundleWorker();
const profile = { dob: "2000-02-16", tob: "11:29", pob: "Prayagraj", latitude: 25.43, longitude: 81.84,
  timezone: "Asia/Kolkata", consultant_consent: 1, revision: 4 };
const ids = ["priya", "rohan", "devika", "swati", "ananya", "emma", "isabel", "kenji", "fatima", "carlos", "arjun", "hans"]
  .map(name => "ai-astro-" + name);
const setup = (row = profile) => fixture(worker, loadCatalog().manifest.consultants.filter(c => ids.includes(c.id)), {
  privateKundali: true, sharedProfile: true, roomClass: ChatRoom, chartSecurity: { mode: "local-v1" }, profile: { ...row },
});
const at = name => "ai-astro-" + name;

test("saved chart opens and answers six verified Vedic divisions, Moon, Panchang and periods locally", async () => {
  await offline(async () => {
    const f = await setup();
    const opener = await f.chat(at("priya"), "", { opener: true });
    assert.ok(opener.events.some(({ type }) => type === "kundali_chart"));
    const { chart } = await (await f.privateChart(at("priya"))).json();
    assert.deepEqual(chart.divisionalCharts.map(({ division }) => division).sort((a,b)=>a-b), [2,3,7,9,10,12]);
    assert.ok(chart.summaries.moon.pada >= 1 && chart.summaries.moon.pada <= 4);
    assert.ok(chart.summaries.periods.antardasha);
    for (const [request, pattern] of [
      ["Show my D2 D3 D7 D9 D10 and D12", /D2 · Hora[\s\S]*D12 · Dwadashamsha/],
      ["मेरी महादशा और अंतर्दशा बताइए", /Mahadasha \/ Antardasha[\s\S]*Vimshottari/],
      ["Mera nakshatra pada aur birth Panchang batao", /Pada [1-4][\s\S]*Tithi:/],
      ["Mera Vedic gochar batao", /Sidereal Lahiri/],
      ["Show my Vedic transits on 2024-06-15", /2024-06-15 · 12:00 \(Asia\/Kolkata\)/],
      ["What about Jupiter?", /Jupiter —/],
      ["Show my transits tomorrow", /YYYY-MM-DD/],
      ["And D2?", /D2 · Hora/],
      ["Calculate my Shadbala and Ashtakavarga", /not available in the verified private tools/],
    ]) {
      const reply = await f.chat(at("priya"), request);
      assert.match(reply.text, pattern, request);
      assert.equal(reply.source, "local");
    }
    assert.doesNotMatch(JSON.stringify(f.calls), /Prayagraj|2000-02-16|Calculated placements/u);
    assert.equal(f.calls.length, 0);
  });
});

test("Western and Vedic rooms keep chart systems and tool grants separate after edits", async () => {
  await offline(async () => {
    const f = await setup();
    for (const name of ["ananya", "emma", "isabel", "kenji", "carlos", "hans", "fatima"]) {
      const { chart } = await (await f.privateChart(at(name))).json();
      // Ananya, Emma and Kenji advertise Placidus houses (verified against Swiss Ephemeris, Phase 3B).
      assert.equal(chart.provenance.method, ["ananya", "emma", "kenji"].includes(name) ? "western-tropical-placidus" : "western-tropical-whole-sign", name);
      assert.equal(chart.chart.planets.length, 12);
      assert.deepEqual(chart.divisionalCharts, []);
    }
    for (const name of ["rohan", "devika", "swati"]) {
      assert.match((await f.chat(at(name), "Show my D10 chart")).text, /Calculated placements/u, name);
    }
    // Arjun's verified chart is Parashari (sidereal), never a Western natal chart.
    const arjun = (await (await f.privateChart(at("arjun"))).json()).chart;
    assert.ok(!arjun.provenance.method.startsWith("western-"));
    assert.ok(arjun.divisionalCharts.some(({ division }) => division === 9));
    const western = await f.chat(at("ananya"), "Show my Western natal chart and nakshatra");
    assert.match(western.text, /Western natal · Tropical[\s\S]*Calculated placements[\s\S]*Unavailable/u);
    assert.match((await f.chat(at("ananya"), "Calculate my Western transits")).text, /Tropical ·/u);
    assert.doesNotMatch((await f.chat(at("ananya"), "Show my Vedic transits")).text, /Tropical ·/u);
    const revised = await f.editPrivateChart(at("ananya"), { expectedRevision: 4, tob: "13:03" });
    assert.equal(revised.status, 200);
    const after = await (await f.privateChart(at("priya"))).json();
    assert.equal(after.revision, 5);
    assert.equal(after.chart.birth.tob, "13:03");
    assert.equal((await f.privateChart(at("ananya"), "outsider")).status, 403);
    assert.equal((await f.putBirthProfile({ expectedRevision: 5, shareWithConsultants: false })).status, 200);
    assert.equal((await (await f.privateChart(at("ananya"))).json()).chart, null);
  });
});

test("incomplete profiles ask for the missing field and third-party or conflicting corrections do not overwrite", async () => {
  await offline(async () => {
    const f = await setup({ ...profile, tob: null });
    assert.match((await f.chat(at("priya"), "Show my D10 and D2")).text, /birth time/iu);
    assert.equal(f.profile().dob, profile.dob);
    await f.chat(at("priya"), "My sister was born at 10:33 AM");
    assert.equal(f.profile().tob, null);
    await f.chat(at("priya"), "Show my D10");
    const answer = await f.chat(at("priya"), "11.29 AM");
    assert.match(answer.text, /D10 · Dashamsha/u);
    await f.chat(at("priya"), "My birth time is 13:00");
    assert.equal(f.profile().tob, "11:29");
    assert.equal(f.calls.length, 0);
  });
});
