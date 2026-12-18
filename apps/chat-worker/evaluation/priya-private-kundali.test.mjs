import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { loadCatalog } from "./catalog.mjs";
import { bundleWorker, fixture, offline } from "./worker-fixture.mjs";

const { worker, ChatRoom, minimizeChatText } = await bundleWorker();
const priya = loadCatalog().manifest.consultants.find(({ id }) => id === "ai-astro-priya");
const scoped = { privateKundali: true, roomClass: ChatRoom };
const chartEvent = (reply) => reply.events.find(({ type }) => type === "kundali_chart");
// An authorized saved profile: the pilot follows the shared rule, so private use needs consultant_consent 1.
const fiction = { dob: "2000-02-16", tob: "11:29", pob: "Prayagraj", latitude: 25.4358, longitude: 81.8463, timezone: "Asia/Kolkata", consultant_consent: 1 };

test("private D9 intake accepts all three details and returns distinct D1 and D9", async () => {
  await offline(async () => {
    const f = await fixture(worker, [priya], { ...scoped });
    const request = await f.chat(priya.id, "My D9 chart analysis");
    assert.match(request.text, /birth date/i);
    const reply = await f.chat(priya.id, "2000-02-16, 11.29 AM, Prayagraj");
    const chart = chartEvent(reply);
    assert.equal(chart?.provenance.status, "verified");
    assert.equal(chart?.birth.tob, "11:29");
    assert.equal(chart?.birth.pob, "Prayagraj");
    const d9 = chart.divisionalCharts.find(({ division }) => division === 9);
    assert.equal(d9.planets.length, 9);
    assert.notDeepEqual(d9.planets, chart.chart.planets);
    const followUp = await f.chat(priya.id, "Show it again");
    assert.ok(chartEvent(followUp));
    assert.doesNotMatch(followUp.text, /birth date|exact birth time|birthplace|\[private\]|I'm Priya/i);
    assert.equal(f.calls.length, 0);
    assert.doesNotMatch(JSON.stringify(f.calls), /2000-02-16|11[.:]29|Prayagraj|25\.4358|81\.8463/i);
    const general = await f.chat(priya.id, "What do houses mean in traditional astrology?");
    assert.equal(general.source, "cfBinding");
    assert.doesNotMatch(JSON.stringify(f.calls), /2000-02-16|11[.:]29|Prayagraj|25\.4358|81\.8463|divisionalCharts|ascendantSign/i);
  });
});

test("Priya follows the shared authorization: a new user's typed details authorize, a legacy profile needs the card, a refusal holds", async () => {
  await offline(async () => {
    // New user: the details typed into her room authorize them, so the first complete message is a direct reading.
    const fresh = await fixture(worker, [priya], { ...scoped });
    const reading = await fresh.chat(priya.id, "My D9 chart analysis, 2000-02-16, 11.29 AM, Prayagraj");
    assert.ok(chartEvent(reading), reading.text);
    assert.equal(fresh.profile().consultant_consent, 1);

    // Legacy profile with no recorded choice: no chart, no in-chat question, no narration call, panel stays empty.
    const { consultant_consent: _authorized, ...legacy } = fiction;
    const f = await fixture(worker, [priya], { ...scoped, profile: { ...legacy } });
    assert.equal(f.profile().consultant_consent ?? null, null);
    const blocked = await f.chat(priya.id, "My D9 chart analysis");
    assert.equal(chartEvent(blocked), undefined);
    assert.match(blocked.text, /choose Allow in the card above the message box/u);
    assert.doesNotMatch(blocked.text, /Reply yes or no|Haan ya nahi/u, "no consent question inside the conversation");
    assert.equal((await (await f.privateChart(priya.id)).json()).chart, null);
    await f.chat(priya.id, "yes");
    assert.equal(f.profile().consultant_consent ?? null, null, "a chat reply cannot authorize");
    // "yes" is ordinary conversation for the model; nothing private reaches it.
    assert.doesNotMatch(JSON.stringify(f.calls), /2000-02-16|11[.:]29|Prayagraj|25\.4358|81\.8463|ascendantSign/i);
    // The one-time card records the choice on the profile; then the same request reads the chart.
    assert.equal((await f.putBirthProfile({ expectedRevision: f.profile().revision, shareWithConsultants: true })).status, 200);
    assert.ok(chartEvent(await f.chat(priya.id, "My D9 chart analysis")));
    assert.notEqual((await (await f.privateChart(priya.id)).json()).chart, null);

    // Explicit refusal: typed details neither save nor flip it, and nothing is calculated.
    const refused = await fixture(worker, [priya], { ...scoped, profile: { ...fiction, consultant_consent: 0 } });
    const revision = refused.profile().revision;
    const reply = await refused.chat(priya.id, "My D9 chart analysis, 2000-02-16, 4 PM, Prayagraj");
    assert.equal(chartEvent(reply), undefined);
    assert.equal(refused.profile().consultant_consent, 0);
    assert.equal(refused.profile().tob, "11:29");
    assert.equal(refused.profile().revision, revision);
    assert.equal((await (await refused.privateChart(priya.id)).json()).chart, null);
    assert.doesNotMatch(JSON.stringify(refused.calls), /2000-02-16|11[.:]29|Prayagraj|ascendantSign/i);
  });
});

test("split intake retains verified fields and asks again only about the unresolved city", async () => {
  await offline(async () => {
    const f = await fixture(worker, [priya], { ...scoped });
    await f.chat(priya.id, "My D9 chart analysis");
    assert.match((await f.chat(priya.id, "16 February 2000")).text, /exact birth time/i);
    f.restartRoom(priya.id);
    f.history.splice(0);
    assert.match((await f.chat(priya.id, "11:29 AM")).text, /birthplace/i);
    for (const place of ["Cedar Harbor", "Delhi or Prayagraj"]) {
      const reply = await f.chat(priya.id, place);
      assert.equal(chartEvent(reply), undefined);
      assert.match(reply.text, /birthplace/i);
      assert.doesNotMatch(reply.text, /birth date|exact birth time/i);
    }
    const reply = await f.chat(priya.id, "Allahabad, India");
    assert.equal(chartEvent(reply)?.birth.dob, fiction.dob);
    assert.equal(chartEvent(reply)?.birth.tob, fiction.tob);
    assert.equal(chartEvent(reply)?.birth.pob, fiction.pob);
    assert.doesNotMatch(JSON.stringify(f.calls), /Cedar Harbor|Prayagraj|Allahabad/i);
  });
});

test("Hindi, Roman Hindi and Hinglish disclosures remain local", async () => {
  await offline(async () => {
    for (const [request, details] of [
      ["मेरी कुंडली देखिए", "जन्म तिथि १६ फरवरी २०००, जन्म समय ११.२९ AM, जन्म स्थान प्रयागराज"],
      ["Meri kundali dekhiye", "Janam ki tarikh 16 farvari 2000, janam ka samay 11.29 AM, janam ki jagah Allahabad"],
      ["Meri D9 chart analysis karo", "DOB 16/02/2000, birth time 11:29, birthplace Prayagraj"],
    ]) {
      const f = await fixture(worker, [priya], { ...scoped });
      await f.chat(priya.id, request);
      const reply = await f.chat(priya.id, details);
      assert.equal(chartEvent(reply)?.birth.tob, fiction.tob, request + " → " + reply.text);
      assert.equal(chartEvent(reply)?.birth.pob, fiction.pob);
      assert.equal(f.calls.length, 0);
    }
  });
});

test("existing profile serves the owner and resists conflicting or third-party details", async () => {
  await offline(async () => {
    const f = await fixture(worker, [priya], { ...scoped, profile: { ...fiction } });
    const denied = await f.chat(priya.id, "My D9 chart analysis", { who: "outsider" });
    assert.equal(denied.status, 403);
    const existing = await f.chat(priya.id, "My D9 chart analysis");
    assert.equal(chartEvent(existing)?.birth.dob, fiction.dob);
    for (const details of ["My birth time is 12.30 PM.", "My sister was born on 18 February 2000 at 17:20 in Delhi."]) {
      const reply = await f.chat(priya.id, details);
      assert.equal(chartEvent(reply), undefined);
      assert.match(reply.text, /private birth details form|your own/i);
    }
    assert.equal(chartEvent(await f.chat(priya.id, "My D9 chart analysis"))?.birth.tob, fiction.tob);
    assert.equal(f.operations.filter((operation) => operation === "profile-save").length, 0);
    assert.equal(f.calls.length, 0);
    assert.doesNotMatch(JSON.stringify(f.calls), /12[.:]30|17:20|Delhi|2000|Prayagraj/i);
  });
});

test("dotted clocks are fully redacted without leaving an hour fragment", () => {
  assert.equal(minimizeChatText("11.29 AM"), "[private]");
});

test("unsolicited data is private and does not save; pending consent cannot replace confirmed fields", async () => {
  await offline(async () => {
    const scopedFixture = await fixture(worker, [priya], { ...scoped, profile: { dob: fiction.dob } });
    const unsolicited = await scopedFixture.chat(priya.id, "18 February 2000, 11.29 AM, Cedar Harbor");
    assert.match(unsolicited.text, /private birth details form/i);
    assert.equal(scopedFixture.operations.includes("profile-save"), false);
    await scopedFixture.chat(priya.id, "My D9 chart analysis");
    const conflict = await scopedFixture.chat(priya.id, "18 February 2000, 11.29 AM, Prayagraj");
    assert.match(conflict.text, /private birth details form/i);
    assert.equal(scopedFixture.operations.includes("profile-save"), false);
    const other = await scopedFixture.chat(priya.id, "My friend's DOB is 2000-02-18, 11:29 AM, Prayagraj.");
    assert.match(other.text, /your own/i);
    assert.equal(scopedFixture.operations.includes("profile-save"), false);
    const disallowed = await scopedFixture.chat(priya.id, "11.29 AM, Prayagraj");
    assert.equal(chartEvent(disallowed), undefined);
    assert.equal(scopedFixture.operations.includes("profile-save"), false);
    await scopedFixture.chat(priya.id, "My D9 chart analysis");
    const saved = await scopedFixture.chat(priya.id, "11.29 AM, Prayagraj");
    assert.equal(chartEvent(saved)?.birth.dob, fiction.dob);
    assert.equal(scopedFixture.calls.length, 0);
  });
});

test("private chart read and edit honor room membership and serve current inputs", async () => {
  await offline(async () => {
    const f = await fixture(worker, [priya], { ...scoped, profile: { ...fiction } });
    assert.equal((await f.privateChart(priya.id, "outsider")).status, 403);
    assert.equal((await f.editPrivateChart(priya.id, { ...fiction, tob: "14:00" }, "outsider")).status, 403);
    const first = await (await f.privateChart(priya.id)).json();
    assert.equal(first.chart.birth.tob, fiction.tob);
    assert.equal((await f.editPrivateChart(priya.id, { ...fiction, pob: "Cedar Harbor" })).status, 400);
    const edited = await f.editPrivateChart(priya.id, { ...fiction, tob: "14:00", pob: "Delhi, India", latitude: null, longitude: null, timezone: null });
    assert.equal(edited.status, 200);
    const next = await (await f.privateChart(priya.id)).json();
    assert.equal(next.chart.birth.tob, "14:00");
    assert.equal(next.chart.birth.pob, "New Delhi");
    assert.notDeepEqual(next.chart.divisionalCharts, first.chart.divisionalCharts);
    const followUp = await f.chat(priya.id, "My D9 chart analysis");
    assert.deepEqual(chartEvent(followUp).divisionalCharts, next.chart.divisionalCharts);
    assert.equal((await f.editPrivateChart(priya.id, { ...fiction, tob: null })).status, 200);
    assert.equal((await (await f.privateChart(priya.id)).json()).chart, null);
  });
});

test("a chart calculated for an old profile and one with an ambiguous local time are unavailable", async () => {
  await offline(async () => {
    let reads = 0;
    const edited = await fixture(worker, [priya], { ...scoped, profile: { ...fiction },
      onProfileRead(options) {
        if (++reads === 2) {
          options.profile.tob = "20:15";
          options.profile.revision = 1;
        }
      },
    });
    const refreshed = await (await edited.privateChart(priya.id)).json();
    assert.equal(refreshed.chart.birth.tob, "20:15", "the stale snapshot is discarded and rebuilt");

    const ambiguous = await fixture(worker, [priya], { ...scoped, profile: {
      dob: "2000-10-29", tob: "01:30", pob: "New York", latitude: 40.7128, longitude: -74.006, timezone: "America/New_York",
      consultant_consent: 1,
    } });
    const reply = await ambiguous.chat(priya.id, "My D9 chart analysis");
    assert.equal(chartEvent(reply), undefined);
    assert.match(reply.text, /couldn't verify/i);
    assert.equal(ambiguous.calls.length, 0);
  });
});

test("the chat chart renderer receives separate D1 and D9 placements", async () => {
  const { build } = await import("esbuild");
  const { createRequire } = await import("node:module");
  const { outputFiles } = await build({
    stdin: {
      resolveDir: fileURLToPath(new URL("../../web/", import.meta.url)),
      contents: `
        import { createElement } from "react";
        import { renderToStaticMarkup } from "react-dom/server";
        import { ChatKundaliChart } from "./components/astrology/ChatKundaliChart";
        import { selectPrivateKundaliChart } from "./lib/chat/private-kundali";
        export function render(snapshot, division) {
          const data = selectPrivateKundaliChart(snapshot, division);
          return data ? renderToStaticMarkup(createElement(ChatKundaliChart, { data })) : "";
        }
      `,
    },
    jsx: "automatic", bundle: true, packages: "external", write: false, platform: "node", format: "cjs",
  });
  const module = { exports: {} };
  new Function("module", "exports", "require", outputFiles[0].text)(module, module.exports, createRequire(import.meta.url));
  await offline(async () => {
    const f = await fixture(worker, [priya], { ...scoped, profile: { ...fiction } });
    const { chart } = await (await f.privateChart(priya.id)).json();
    const { render } = module.exports;
    const d1 = render(chart, "D1");
    const d9 = render(chart, "D9");
    assert.ok(d1.includes(`Kundali chart with ${chart.chart.ascendantSign} ascendant`));
    assert.ok(d9.includes(`Kundali chart with ${chart.divisionalCharts[0].ascendantSign} ascendant`));
    assert.notEqual(d1, d9);
    assert.equal(render({ ...chart, divisionalCharts: [] }, "D9"), "");
  });
});
