import assert from "node:assert/strict";
import { test } from "node:test";
import { loadCatalog } from "./catalog.mjs";
import { bundleWorker, fixture, offline } from "./worker-fixture.mjs";

const { worker } = await bundleWorker();
const priya = loadCatalog().manifest.consultants.find(({ id }) => id === "ai-astro-priya");
const owner = "00000000-0000-4000-8000-000000000001";
const wire = (text) => "data: " + JSON.stringify({ choices: [{ delta: { content: text } }] }) + "\n\ndata: [DONE]\n\n";

test("a repeated astrologer completion cannot inject the oracle's career paragraph", async () => {
  await offline(async (advance) => {
    advance();
    const ordinary = "We can discuss career options one step at a time.";
    const f = await fixture(worker, [priya], { wires: [wire(ordinary), wire(ordinary), wire(ordinary)] });
    assert.equal((await f.chat(priya.id, "Can we discuss my job search?")).text, ordinary);
    // A duplicate completion becomes a short follow-up offer instead of repeating itself.
    assert.equal((await f.chat(priya.id, "Okay.")).text, "I've covered that above. Shall I go deeper into one part, or look at it another way?");
    const reply = await f.chat(priya.id, "Meri job kab lagegi?");
    assert.doesNotMatch(reply.text, /6 weeks|signature read|ritual suggestion/u);
    assert.ok(reply.text.length < 90);
    assert.doesNotMatch(JSON.stringify(f.history), /6 weeks|ritual suggestion/iu);
  });
});

test("final replacement is screened and unsupported predictions are never committed", async () => {
  await offline(async (advance) => {
    advance();
    const safe = "Saturn is traditionally associated with structure and discipline. Try applying for jobs over the next two weeks.";
    const unsupported = [
      "You will get a job within six weeks.",
      "You might get a job within six weeks.",
      "Aapki naukri agle 6 hafte mein lagegi.",
      "Your dasha begins in July.",
      "Saturn is in your tenth house.",
    ];
    const f = await fixture(worker, [priya], {
      row: { banned_patterns: '["I understand"]' },
      wires: [safe, safe, ...unsupported].map(wire),
    });
    assert.equal((await f.chat(priya.id, "What does Saturn symbolize?")).text, safe);
    const repeated = await f.chat(priya.id, "Okay.");
    assert.match(repeated.source, /^local/u, "the duplicate is replaced locally, never by a new provider call");
    assert.doesNotMatch(repeated.text, /I understand/u);
    for (const candidate of unsupported) {
      const reply = await f.chat(priya.id, "Can you give a personal forecast?");
      assert.equal(reply.source, "local", candidate);
      assert.notEqual(reply.text, candidate);
    }
    assert.ok(unsupported.every((candidate) => !f.history.some(({ content }) => content === candidate)));
  });
});

test("partial birth details and older transcript disclosures stay out of provider prompts", async () => {
  await offline(async (advance) => {
    advance();
    const f = await fixture(worker, [priya], { history: [{
      id: "legacy-birth-data", conversation_id: "ai-phase9c-" + priya.id, sender_id: owner,
      content: "My birthplace is Lavender Harbor; can you help with interview preparation?",
      type: "text", created_at: new Date().toISOString(),
    }] });
    const inputs = [
      "Meri DOB 15 August 2002 hai.",
      "My date of birth is August 15, 2002.",
      "मेरी जन्म तिथि १५ अगस्त २००२ है।",
      "DOB 15/08/2002",
      "My birth time is 08:35 p.m. in Cedar Harbor.",
      "Mera janam Silver Harbor mein hua tha.",
    ];
    for (const input of inputs) {
      const reply = await f.chat(priya.id, input);
      assert.equal(reply.source, "local", input);
      assert.ok(!reply.events.some(({ type }) => type === "kundali_chart"));
    }
    assert.equal(f.calls.length, 0);
    const follow = await f.chat(priya.id, "Can you help with interview preparation?");
    assert.equal(follow.source, "cfBinding");
    const privatePattern = /2002|२००२|08:35|Cedar Harbor|Silver Harbor/u;
    assert.doesNotMatch(JSON.stringify(f.calls), privatePattern);
    assert.doesNotMatch(JSON.stringify(f.calls), /Lavender Harbor/u);
    assert.match(JSON.stringify(f.calls), /interview preparation/u);
  });
});

test("client chart summaries are ignored and computed facts retain private provenance", async () => {
  await offline(async (advance) => {
    advance();
    const f = await fixture(worker, [priya], { profile: {
      user_id: owner, dob: "2000-01-01", tob: "00:00", pob: "Synthetic equator",
      latitude: 0, longitude: 0, timezone: "UTC", chart_summary: "UNTRUSTED LEGACY SUMMARY",
      chart_key: "2000-01-01|00:00|Synthetic equator|0|0|UTC",
    } });
    const profile = await f.putBirthProfile({ chartSummary: "CLIENT CLAIM OF VERIFIED MARS" });
    assert.equal(profile.status, 200);
    assert.equal((await profile.json()).profile.hasChart, false);
    const refreshed = await f.putBirthProfile({ timezone: "UTC", chartSummary: "CLIENT CLAIM OF VERIFIED MARS" });
    assert.equal(refreshed.status, 200);
    const calculatedProfile = (await refreshed.json()).profile;
    assert.equal(calculatedProfile.hasChart, true);
    const opener = await f.chat(priya.id, "", { opener: true });
    const computed = opener.events.find(({ type }) => type === "kundali_chart");
    assert.ok(computed?.chart.planets.length);
    assert.deepEqual(computed.provenance, {
      status: "verified", inputCompleteness: "complete",
      method: "vedic-lahiri-whole-sign-vimshottari", version: "2",
    });
    assert.deepEqual(calculatedProfile.chartProvenance, computed.provenance);
    await f.chat(priya.id, "What do houses mean in traditional astrology?");
    assert.doesNotMatch(JSON.stringify(f.calls), /CLIENT CLAIM|UNTRUSTED LEGACY|verifiedProfileFacts|Synthetic equator|2000-01-01/u);
  });
});
