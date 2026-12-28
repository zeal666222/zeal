// Production follow-up to 079846d:
//  - "Meri details batao", "Meri DOB kya thi?", "Mera birth time kya hai?", "Mera janm kahan hua hai?" must return the
//    actual saved values, locally (never through the provider), in every consultant's room.
//  - 10 AM → 11 AM → 10 AM showed Taurus/Aquarius, then Libra/Capricorn, then Virgo/Capricorn. The engine was
//    deterministic; the first "chart" was text the provider invented for a question that was not classified as a
//    chart request, so the unverified-placement check never ran. Identical saved inputs must give identical charts,
//    and a placement the provider states about the seeker is never delivered.
//  - Chart replies read naturally: no "Private astrology" label, method/disclaimer footers once per conversation.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { productionVars, productionModel } from "./production-env.mjs";

const bundle = await bundleWorker();
const { worker, ChatRoom } = bundle;
const consultants = loadCatalog().manifest.consultants;
const ARJUN = "ai-astro-arjun";
const ROHAN = "ai-astro-rohan";
const EMMA = "ai-astro-emma";
const LUNA = "ai-tarot-luna";
const AMARA = "ai-numero-amara";
const hasChart = (reply) => reply.events.some(({ type }) => type === "kundali_chart");
const PRIVATE = ["1995-08-20", "20 August 1995", "10:00", "11:00", "Meerut", "Asha Fictional", "28.98", "77.70"];
const profile = { revision: 2, mirror_reconciled: 1, mirrored_revision: 2, consultant_consent: 1, name: "Asha Fictional",
  dob: "1995-08-20", tob: "10:00", pob: "Meerut, Uttar Pradesh, India", latitude: 28.9845, longitude: 77.7064, timezone: "Asia/Kolkata" };

async function setup(options = {}) {
  globalThis.fetch = async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.pathname === "/rest/v1/BirthProfile") return Response.json([]);
    if (url.pathname === "/rest/v1/rpc/mirror_chat_birth_profile") return Response.json(true);
    return new Response("unexpected", { status: 500 });
  };
  return fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(), vars: productionVars(),
    serviceMirror: true, idempotency: true, profile: { ...profile }, ...options });
}
const noPrivateValuesToModel = (f) => {
  const prompts = JSON.stringify(f.calls.map(({ messages }) => messages));
  for (const value of PRIVATE) assert.ok(!prompts.includes(value), "private value reached the model: " + value);
};
async function panel(f, id = ARJUN) {
  const response = await f.privateChart(id);
  assert.equal(response.status, 200);
  const { chart } = await response.json();
  return JSON.stringify({ asc: chart.chart.ascendantSign, planets: chart.chart.planets.map(({ planet, sign, house, degree }) => [planet, sign, house, degree]) });
}

test("opening a legacy chart panel leaves the first consent revision writable", async () => {
  await offline(async () => {
    const f = await setup({ profile: { ...profile, consultant_consent: null, timezone: null } });
    const before = await f.putBirthProfile({ expectedRevision: 2 });
    assert.equal(before.status, 200);
    const { revision } = await before.json();
    const unopened = await f.privateChart(ARJUN);
    assert.equal(unopened.status, 200);
    assert.deepEqual(await unopened.json(), { chart: null, revision });
    assert.equal(f.profile().timezone, null);
    assert.equal(f.profile().consultant_consent, null);
    assert.equal((await f.privateChart(ARJUN, "outsider")).status, 403);

    const allow = await f.putBirthProfile({ expectedRevision: revision, shareWithConsultants: true });
    assert.equal(allow.status, 200);
    const recorded = await allow.json();
    assert.equal(recorded.profile.shareWithConsultants, true);
    const ready = await f.privateChart(ARJUN);
    const updated = await ready.json();
    assert.ok(updated.chart);
    assert.ok(updated.revision > recorded.revision, "the authorized panel can now repair the time zone");
    assert.equal((await f.putBirthProfile({ expectedRevision: recorded.revision, shareWithConsultants: false })).status, 409);
    assert.equal(f.profile().consultant_consent, 1);
    assert.deepEqual([f.profile().dob, f.profile().tob, f.profile().pob], [profile.dob, profile.tob, profile.pob]);
    assert.equal(f.calls.length, 0);
  });
});

test("saved-detail questions return the actual saved values, locally, in every consultant's room", async () => {
  await offline(async () => {
    const f = await setup();
    const cases = [
      ["Mera birth time kya hai?", /^Aapka saved birth time 10:00 AM hai\.$/u],
      ["Meri DOB kya thi?", /^Aapki saved date of birth 20 August 1995 hai\.$/u],
      ["Mera janm kahan hua hai?", /^Aapka saved birthplace Meerut, Uttar Pradesh, India hai\.$/u],
      ["Meri details batao", /^Aapki saved birth details:\nNaam: Asha Fictional\nDate of birth: 20 August 1995\nBirth time: 10:00 AM\nBirthplace: Meerut, Uttar Pradesh, India\n\nKuch galat ho to sahi value yahin bata dijiye\.$/u],
      ["What is my birth time?", /^Your saved birth time is 10:00 AM\.$/u],
      ["मेरा जन्म समय क्या है?", /^आपका सहेजा गया जन्म समय 10:00 AM है।$/u],
    ];
    for (const id of [ARJUN, EMMA, LUNA, AMARA]) {
      for (const [message, expected] of cases) {
        const reply = await f.chat(id, message);
        assert.match(reply.text, expected, `${id}: ${message}`);
        assert.ok(!hasChart(reply));
      }
    }
    assert.equal(f.calls.length, 0, "answered from the saved profile, never by the model");
    assert.equal(f.profile().revision, 2, "reading details never writes the profile");
  });
});

test("saved-detail answers follow the latest profile and stay private to its owner", async () => {
  await offline(async () => {
    const f = await setup();
    assert.equal((await f.editPrivateChart(ARJUN, { expectedRevision: 2, tob: "11:00" })).status, 200);
    assert.match((await f.chat(LUNA, "Mera birth time kya hai?")).text, /^Aapka saved birth time 11:00 AM hai\.$/u);
    assert.match((await f.chat(ARJUN, "Mera birth time kya hai?")).text, /11:00 AM/u);
    for (const id of [ARJUN, LUNA]) {
      const outsider = await f.chat(id, "Meri details batao", { who: "outsider" });
      assert.equal(outsider.status, 403);
    }
    // Missing values are named, and only those are requested.
    const g = await setup({ profile: { ...profile, tob: null } });
    assert.match((await g.chat(ROHAN, "Mera birth time kya hai?")).text, /^Aapka birth time abhi saved nahi hai\. Yahin likh dijiye, save ho jayega\.$/u);
  });
});

test("every saved-profile reply, whole or one field, in every language, is excluded from provider history", async () => {
  // Every template the reply builder can produce is recognised by the history filter.
  const languages = ["en", "hi", "roman-hi", "mixed"];
  for (const language of languages) {
    for (const field of ["all", "date", "time", "place"]) {
      for (const saved of [profile, { ...profile, dob: null, tob: null, pob: null }]) {
        const text = bundle.savedProfileReply(saved, language, field);
        assert.ok(bundle.isSavedProfileReply(text), `${language}/${field}: ${text}`);
      }
    }
  }
  assert.ok(!bundle.isSavedProfileReply("Your saved birth time matters in astrology because the ascendant moves quickly."));
  // End to end: after the recall replies, the next provider turn in the same room carries none of them.
  await offline(async () => {
    for (const id of [ARJUN, LUNA]) {
      const f = await setup();
      const questions = ["Meri details batao", "Meri DOB kya thi?", "Mera birth time kya hai?", "Mera janm kahan hua hai?",
        "What is my birth time?", "मेरा जन्म कहाँ हुआ था?"];
      const replies = [];
      for (const question of questions) replies.push((await f.chat(id, question)).text);
      assert.equal(f.calls.length, 0);
      await f.chat(id, "What does Saturn represent in general?");
      assert.equal(f.calls.length, 1, id);
      const sent = JSON.stringify(f.calls[0].messages);
      for (const reply of replies) {
        for (const line of reply.split("\n").filter(Boolean)) assert.ok(!sent.includes(line), `${id}: "${line}" reached the provider`);
      }
      for (const value of ["20 August 1995", "10:00 AM", "Meerut", "Asha Fictional"]) assert.ok(!sent.includes(value), id + ": " + value);
    }
  });
});

test("a recall question is not confused with readings, corrections, statements or other people", () => {
  const kind = (text) => bundle.classifyPrivateIntake(text, null, true, true, false)?.kind;
  for (const text of ["Mere baare mein batao", "Meri kundali batao", "Mera lagna kya hai?",
    "Using my saved birth details, explain my Western Sun, Moon and Rising signs together.",
    "Meri details ke hisaab se kundali banao", "Mera birth time 10 AM hai", "Mera birth time 10 AM nahi, 11 AM hai",
    "Meri behen ka birth time kya hai?", "My saved birth details are wrong"]) {
    assert.notEqual(kind(text), "recall", text);
  }
});

test("identical saved birth details always produce the identical chart (10 AM → 11 AM → 10 AM)", async () => {
  await offline(async () => {
    const f = await setup();
    const ten = await panel(f);
    const reading = await f.chat(ARJUN, "Mere baare mein batao");
    const lagnaAt = (reply) => /Lagna — (\w+)/u.exec(reply.text)?.[1];
    const tenLagna = lagnaAt(reading);
    // Kundali Edit, exactly as BirthIntakeModal sends it (place, coordinates and zone from the prefill).
    const edit = (tob) => f.editPrivateChart(ARJUN, { expectedRevision: f.profile().revision, name: profile.name, dob: profile.dob,
      tob, pob: profile.pob, latitude: profile.latitude, longitude: profile.longitude, timezone: profile.timezone, concern: "" });
    assert.equal((await edit("11:00")).status, 200);
    const eleven = await panel(f);
    assert.notEqual(eleven, ten, "an hour later is a different chart");
    assert.equal((await edit("10:00")).status, 200);
    assert.equal(await panel(f), ten, "back to 10 AM gives exactly the 10 AM chart");
    assert.equal(lagnaAt(await f.chat(ROHAN, "Mere baare mein batao")), tenLagna);
    // The same round trip by chat correction.
    await f.chat(ARJUN, "Mera birth time 10 AM nahi, 11 AM hai");
    assert.equal(await panel(f), eleven);
    await f.chat(ARJUN, "Mera birth time 11 AM nahi, 10 AM hai");
    assert.equal(await panel(f), ten);
    const p = f.profile();
    assert.deepEqual([p.dob, p.tob, p.latitude, p.longitude, p.timezone], [profile.dob, "10:00", profile.latitude, profile.longitude, "Asia/Kolkata"],
      "the calculation inputs are unchanged by the round trip");
    assert.ok(p.revision >= 6, "every change is a new revision");
  });
});

test("a placement the provider invents about the seeker is never delivered, whatever was asked", async () => {
  await offline(async () => {
    const invented = "Aapka lagna Taurus hai aur Moon Aquarius mein hai, isliye aap shant hain.";
    for (const [id, message] of [[LUNA, "Aaj ke liye kuch guidance do"], [AMARA, "Mujhe thoda motivate karo"], [ARJUN, "Aaj mood theek nahi hai"]]) {
      const f = await setup({ binding: async () => new Response(mockWire.reply(invented)).body });
      const reply = await f.chat(id, message);
      assert.doesNotMatch(reply.text, /Taurus|Aquarius/u, `${id}: ${reply.text}`);
    }
    // An explicitly hypothetical example is still allowed.
    const example = "If your Moon is in Cancer, tradition links it with nurturing. Each chart is read as a whole.";
    const f = await setup({ binding: async () => new Response(mockWire.reply(example)).body });
    assert.equal((await f.chat(ARJUN, "What does a Cancer Moon mean in general?")).text, example);
  });
});

test("chart replies read naturally: no technical label, footers once per conversation, still kept from the provider", async () => {
  await offline(async () => {
    const f = await setup();
    const first = await f.chat(ARJUN, "Mere baare mein batao");
    assert.match(first.text, /^\*\*Aapka chart\*\*\n/u);
    assert.doesNotMatch(first.text, /Private astrology/u);
    // Owner review 28 Dec 2026: normal answers are plain; details on request. "Mere baare mein batao" is a plain
    // overview: its own caution stands in for the closing note (so the note is not doubled), and the method note is
    // left for an explicit request for the chart details.
    assert.ok((first.text.match(/aage kya hoga, yeh chart se tay nahi hota/gu) ?? []).length <= 1, first.text);
    assert.match(first.text, /aage kya hoga, yeh chart se tay nahi hota|ishaara maaniye, vaada nahi/u, first.text);
    assert.doesNotMatch(first.text, /Method: yeh verified Vedic engine|\*\*D1 · Rashi/u, first.text);
    let footers = (first.text.match(/aage kya hoga, yeh chart se tay nahi hota/gu) ?? []).length;
    for (const message of ["Aur weaknesses?", "Meri kundali se career kaisi rahegi?"]) {
      const reply = await f.chat(ARJUN, message);
      assert.ok(hasChart(reply), message);
      assert.doesNotMatch(reply.text, /aage kya hoga, yeh chart se tay nahi hota|Method: yeh verified Vedic engine/u, message);
      footers += (reply.text.match(/aage kya hoga, yeh chart se tay nahi hota/gu) ?? []).length;
    }
    assert.ok(footers <= 1, "the closing note appears at most once per conversation");
    const english = await f.chat(EMMA, "Tell me about my chart");
    assert.match(english.text, /^\*\*Your chart\*\*\n/u);
    assert.ok(bundle.isPrivateChartReply(first.text) && bundle.isPrivateChartReply(english.text));
    assert.ok(bundle.isPrivateChartReply("**Private astrology**\n**D1 · Rashi**\n"), "earlier stored replies stay excluded");
    // A later provider turn in the same room never replays the chart reply.
    await f.chat(ARJUN, "What does Saturn represent in Vedic astrology?");
    assert.ok(f.calls.length > 0);
    // Only a value-free record of the reading reaches the provider (BUG-008), never the reply.
    assert.doesNotMatch(JSON.stringify(f.calls.map(({ messages }) => messages)), /Lagna —|Aapka chart|Ganana se mili|\bbhav \d/u);
    noPrivateValuesToModel(f);
  });
});
