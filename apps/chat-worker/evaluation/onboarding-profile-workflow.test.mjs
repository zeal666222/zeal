// End-to-end: onboarding birth details → Worker D1 + Supabase mirror → AI consultants.
// Production issue: onboarding saved the profile without a sharing choice (consultant_consent NULL), so every
// shared-profile consultant answered with "choose in the private profile form" instead of a reading. Only Priya
// (pilot flag, no consent check) worked, which is all the earlier new-customer tests covered.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { bundleWorker, fixture, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { productionVars, productionModel } from "./production-env.mjs";
import { buildParts, parseExport } from "../release/d1-013-geonames/build-import.mjs";

const bundle = await bundleWorker();
const { worker, ChatRoom } = bundle;
const consultants = loadCatalog().manifest.consultants;
const ARJUN = "ai-astro-arjun";
const ROHAN = "ai-astro-rohan";
const EMMA = "ai-astro-emma";
const PRIYA = "ai-astro-priya";
const sample = (name) => readFileSync(new URL("./fixtures/geonames/" + name, import.meta.url), "utf8");
function geoDb() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../migrations/013_geonames_places.sql", import.meta.url), "utf8"));
  for (const part of buildParts(parseExport(sample("cities-sample.txt"), sample("admin1-sample.txt"), 0), "geonames-test", "paid")) db.exec(part);
  return db;
}
// A newly registered customer: Supabase has no BirthProfile yet; the mirror RPC accepts writes.
async function newCustomer(options = {}) {
  const supabase = [];
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    supabase.push(`${init?.method ?? "GET"} ${url.pathname}`);
    if (url.pathname === "/rest/v1/BirthProfile") return Response.json([]);
    if (url.pathname === "/rest/v1/rpc/mirror_chat_birth_profile") return Response.json(true);
    return new Response("unexpected", { status: 500 });
  };
  const f = await fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(), vars: productionVars(),
    serviceMirror: true, idempotency: true, geoDb: geoDb(), ...options });
  return { f, supabase };
}
// The Worker-side shape of what app/onboarding/page.tsx sends through /api/profile/birth (appBirthPatch).
const onboarding = { expectedRevision: -1, name: "Asha Fictional", dob: "2000-02-16", tob: "11:29",
  pob: "Meerut, Uttar Pradesh, India", latitude: 28.9845, longitude: 77.7064 };
const PRIVATE_VALUES = ["2000-02-16", "16 February 2000", "11:29", "16:00", "Meerut", "Asha Fictional", "28.98", "77.70"];
const hasChart = (reply) => reply.events.some(({ type }) => type === "kundali_chart");
const lagna = (reply) => /(?:Lagna|Ascendant)(?: \(Rising\))? — (\w+)/u.exec(reply.text)?.[1];
// The in-chat consent question was removed; no reply may ask it.
const CONSENT_Q = /Kya Zeal ke AI consultants|May Zeal's AI consultants use|Haan ya nahi likhiye/u;
const FORM_PROMPT = /Private profile form mein chunein|couldn't verify|verify nahi hui/u;
// Owner review 28 Dec 2026: normal answers are plain; details on request. The chart terms a plain answer leaves out.
const JARGON = /\b(?:Sun|Moon|Mercury|Venus|Mars|Jupiter|Saturn|Rahu|Ketu|Aries|Taurus|Gemini|Cancer|Leo|Virgo|Libra|Scorpio|Sagittarius|Capricorn|Aquarius|Pisces)\b|\bD-?\d{1,2}\b|\b(?:house|ghar) \d|\d(?:st|nd|rd|th) house|\b(?:lagna|ascendant|dasha|mahadasha|antardasha|vimshottari|combust|debilitat\w*|neech|ka malik|ruler of|rules your|Chart details|Method)\b|\d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4}/iu;
const questions = (text) => (text.match(/\?/gu) ?? []).length;
const mirrored = (supabase) => supabase.filter((call) => call === "POST /rest/v1/rpc/mirror_chat_birth_profile").length;
const assertNoPrivateValues = (f) => {
  const prompts = JSON.stringify(f.calls.map(({ messages }) => messages));
  for (const value of PRIVATE_VALUES) assert.ok(!prompts.includes(value), "private value reached the model: " + value);
};

test("new user: onboarding submission authorizes use, and the first message in every eligible room is a reading", async () => {
  await offline(async () => {
    const { f, supabase } = await newCustomer();
    // app/onboarding/page.tsx now always sends shareWithConsultants: true, after disclosing the use.
    assert.equal((await f.putBirthProfile({ ...onboarding, shareWithConsultants: true })).status, 200);
    assert.equal(f.profile().consultant_consent, 1);
    assert.ok(mirrored(supabase) > 0, "the authorization is mirrored through the existing sync");
    const first = await f.chat(ARJUN, "Mere baare mein batao");
    assert.ok(hasChart(first), first.text);
    // Owner review 28 Dec 2026: normal answers are plain; details on request.
    assert.match(first.text, /^\*\*Aapka chart\*\*\nZaroor\. Aapki kundali dekhi/u);
    assert.doesNotMatch(first.text, JARGON);
    assert.match(first.text, /Ise ishaara maaniye, vaada nahi\./u);
    assert.ok(questions(first.text) <= 1, first.text);
    assert.doesNotMatch(first.text, CONSENT_Q);
    assert.doesNotMatch(first.text, FORM_PROMPT, "no duplicate entry or form detour");
    // The chart itself, asked for by name, shows the verified D1 placements.
    const chart = await f.chat(ARJUN, "Meri kundali dikhao");
    assert.match(chart.text, /^\*\*Aapka chart\*\*\n\*\*D1 · Rashi · Sidereal \(Lahiri\) · Whole-sign houses\*\*[\s\S]*Lagna — \w+/u);
    const rohan = await f.chat(ROHAN, "Explain my D1 chart");
    assert.ok(hasChart(rohan), rohan.text);
    assert.equal(lagna(rohan), lagna(chart));
    for (const id of [EMMA, PRIYA]) assert.ok(hasChart(await f.chat(id, "Tell me about myself")), id);
    assert.equal(f.calls.length, 0);
    assertNoPrivateValues(f);
  });
});

test("a legacy profile with no recorded choice is never used silently; the one-time profile authorization decides", async () => {
  await offline(async () => {
    const { f, supabase } = await newCustomer();
    await f.putBirthProfile(onboarding);
    assert.equal(f.profile().consultant_consent, null);
    for (const id of [ARJUN, ROHAN, EMMA]) {
      const reply = await f.chat(id, "Mere baare mein batao");
      assert.ok(!hasChart(reply), id + ": " + reply.text);
      assert.match(reply.text, /message box ke upar wale card mein Allow chunein/u, id);
      assert.doesNotMatch(reply.text, CONSENT_Q, "no consent question inside the conversation");
      const panel = await f.privateChart(id);
      const body = panel.status === 200 ? await panel.json() : {};
      assert.equal(body.chart?.chart, undefined, id + ": no chart from an unauthorized profile");
    }
    // "haan" in chat is ordinary text: it cannot authorize.
    await f.chat(ARJUN, "haan");
    assert.equal(f.profile().consultant_consent, null, "no choice is invented for the seeker");
    // The card above the composer records the choice on the profile (ProfileAuthorizationCard → /api/profile/birth).
    const before = mirrored(supabase);
    assert.equal((await f.putBirthProfile({ expectedRevision: f.profile().revision, shareWithConsultants: true })).status, 200);
    assert.equal(f.profile().consultant_consent, 1);
    assert.ok(mirrored(supabase) > before, "mirrored through the existing sync");
    for (const id of [ARJUN, ROHAN, EMMA]) assert.ok(hasChart(await f.chat(id, "Mere baare mein batao")), id);
    assertNoPrivateValues(f);
  });
});

test("choosing Don't allow on the one-time card records a refusal that chat cannot override", async () => {
  await offline(async () => {
    const { f } = await newCustomer();
    await f.putBirthProfile(onboarding);
    assert.equal((await f.putBirthProfile({ expectedRevision: f.profile().revision, shareWithConsultants: false })).status, 200);
    assert.equal(f.profile().consultant_consent, 0);
    const reply = await f.chat(ARJUN, "Mere baare mein batao");
    assert.ok(!hasChart(reply));
    assert.doesNotMatch(reply.text, /card mein Allow/u, "a decided profile is not offered the card again");
  });
});

test("an explicit refusal is respected by every consultant and never overridden", async () => {
  await offline(async () => {
    const { f } = await newCustomer();
    await f.putBirthProfile({ ...onboarding, shareWithConsultants: false });
    assert.equal(f.profile().consultant_consent, 0);
    for (const id of [ARJUN, ROHAN, EMMA]) {
      const reply = await f.chat(id, "Mere baare mein batao");
      assert.ok(!hasChart(reply), id + ": " + reply.text);
      assert.doesNotMatch(reply.text, CONSENT_Q);
    }
    const panel = await f.privateChart(ARJUN);
    const body = panel.status === 200 ? await panel.json() : {};
    assert.equal(body.chart?.chart, undefined, "no chart is built from a refused profile");
    // "haan" is ordinary text now; it cannot flip the stored refusal.
    await f.chat(ARJUN, "haan");
    assert.equal(f.profile().consultant_consent, 0);
    // The seeker's own details are still theirs to read.
    assert.match((await f.chat(ARJUN, "Mera birth time kya hai?")).text, /^Aapka saved birth time 11:29 AM hai\.$/u);
    assertNoPrivateValues(f);
  });
});

test("incomplete onboarding asks only for the missing birth time", async () => {
  await offline(async () => {
    const { f } = await newCustomer();
    await f.putBirthProfile({ ...onboarding, tob: null, shareWithConsultants: true });
    const reply = await f.chat(ARJUN, "Mere baare mein batao");
    assert.ok(!hasChart(reply));
    assert.match(reply.text, /Bas exact birth time chahiye/u);
    assert.doesNotMatch(reply.text, /birth date|birthplace/u, "fields already saved are not requested again");
    const completed = await f.chat(ARJUN, "Mera birth time 11:29 AM hai");
    assert.ok(hasChart(completed), completed.text);
    assert.equal(f.profile().tob, "11:29");
  });
});

test("Kundali Edit recalculates, and the next reply in every room uses the new chart (no stale context)", async () => {
  await offline(async () => {
    const { f, supabase } = await newCustomer();
    await f.putBirthProfile({ ...onboarding, shareWithConsultants: true });
    // Owner review 28 Dec 2026: normal answers are plain; details on request. The chart is compared through an
    // explicit chart request, which still shows placements; the plain overview must change with it.
    const plainFirst = await f.chat(ARJUN, "Mere baare mein batao");
    const first = await f.chat(ARJUN, "Meri kundali dikhao");
    const emmaFirst = await f.chat(EMMA, "Show my chart");
    assert.ok(lagna(first) && lagna(emmaFirst), "explicit chart requests show the rising sign");
    const before = mirrored(supabase);
    const edit = await f.editPrivateChart(ROHAN, { expectedRevision: f.profile().revision, tob: "16:00" });
    assert.equal(edit.status, 200);
    assert.equal(f.profile().tob, "16:00");
    assert.ok(mirrored(supabase) > before, "the edit is mirrored to Supabase");
    // A follow-up in Arjun's room relies on its earlier reading context; it must use the edited profile.
    const followUp = await f.chat(ARJUN, "Aur weaknesses?");
    assert.ok(hasChart(followUp), followUp.text);
    const plainFresh = await f.chat(ARJUN, "Mere baare mein batao");
    assert.ok(hasChart(plainFresh), plainFresh.text);
    assert.notEqual(plainFresh.text, plainFirst.text, "the plain overview is read from the 16:00 chart");
    const fresh = await f.chat(ARJUN, "Meri kundali dikhao");
    assert.ok(lagna(fresh), fresh.text);
    assert.notEqual(lagna(fresh), lagna(first), "the 16:00 chart has a different lagna");
    assert.equal(lagna(await f.chat(ROHAN, "Explain my D1 chart")), lagna(fresh));
    const emmaFresh = await f.chat(EMMA, "Show my chart");
    assert.ok(lagna(emmaFresh), emmaFresh.text);
    assert.notEqual(lagna(emmaFresh), lagna(emmaFirst));
    assertNoPrivateValues(f);
  });
});

test("conversational corrections are recognised, saved, recalculated and confirmed", async () => {
  await offline(async () => {
    const { f, supabase } = await newCustomer();
    await f.putBirthProfile({ ...onboarding, shareWithConsultants: true });
    const firstChart = await f.chat(ARJUN, "Meri kundali dikhao");
    assert.ok(lagna(firstChart), firstChart.text);
    const first = await f.chat(ARJUN, "Mere baare mein batao");
    const revision = f.profile().revision;
    const before = mirrored(supabase);
    const corrected = await f.chat(ARJUN, "Mera birth time 11:29 AM nahi, 4 PM hai");
    assert.equal(f.profile().tob, "16:00");
    assert.equal(f.profile().revision, revision + 1);
    assert.ok(mirrored(supabase) > before);
    assert.ok(hasChart(corrected));
    assert.match(corrected.text, /^\*\*Aapka chart\*\*\nAapki saved birth details update ho gayi hain aur kundali dobara calculate ki gayi hai\./u,
      "confirmed, and the chart reply keeps its private marker");
    // Owner review 28 Dec 2026: normal answers are plain; details on request. The re-answer is plain and read from
    // the corrected chart; the placements are compared through an explicit chart request.
    assert.doesNotMatch(corrected.text, JARGON);
    assert.ok(questions(corrected.text) <= 1, corrected.text);
    assert.ok(!corrected.text.includes(first.text.replace(/^\*\*Aapka chart\*\*\n/u, "")), "not the reading of the old chart");
    const correctedChart = await f.chat(ARJUN, "Meri kundali dikhao");
    assert.ok(lagna(correctedChart), correctedChart.text);
    assert.notEqual(lagna(correctedChart), lagna(firstChart));
    assert.equal(lagna(await f.chat(ROHAN, "Explain my D1 chart")), lagna(correctedChart), "other consultants use the corrected profile");

    await f.chat(ARJUN, "My birth time is 11:29 AM, not 4 PM");
    assert.equal(f.profile().tob, "11:29");
    await f.chat(ARJUN, "Meri DOB 16 Feb 2000 nahi, 17 Feb 2000 hai");
    assert.equal(f.profile().dob, "2000-02-17");
    await f.chat(ARJUN, "Birth time 11:30 AM kar do");
    assert.equal(f.profile().tob, "11:30");
    const unchanged = f.profile().revision;
    await f.chat(ARJUN, "Mera birth time 10 AM nahi pata");
    await f.chat(ARJUN, "Career mein growth nahi, stability chahiye");
    assert.equal(f.profile().revision, unchanged, "sentences that are not corrections change nothing");
    assertNoPrivateValues(f);
  });
});

test("an ambiguous corrected birthplace is confirmed before it is saved", async () => {
  await offline(async () => {
    const { f } = await newCustomer();
    await f.putBirthProfile({ ...onboarding, shareWithConsultants: true });
    const revision = f.profile().revision;
    const reply = await f.chat(ARJUN, "Mera birthplace Meerut nahi, Springfield hai");
    assert.match(reply.text, /Springfield/u);
    assert.ok(!hasChart(reply));
    assert.match(reply.text, /^Is naam ki ek se zyada jagah mili:\n1\. Springfield/u);
    assert.equal(f.profile().revision, revision, "nothing is saved until the seeker chooses");
    assert.equal(f.profile().pob, onboarding.pob);
    const picked = await f.chat(ARJUN, "2");
    assert.equal(f.profile().revision, revision + 1);
    assert.match(f.profile().pob, /^Springfield, /u);
    assert.notEqual(f.profile().timezone, "Asia/Kolkata", "the corrected place brings its own zone");
    assert.ok(hasChart(picked), picked.text);
  });
});

test("privacy: another account cannot read the room, its chart, or answer the consent question", async () => {
  await offline(async () => {
    const { f } = await newCustomer();
    await f.putBirthProfile(onboarding);
    await f.chat(ARJUN, "Mere baare mein batao");
    assert.equal((await f.chat(ARJUN, "haan", { who: "outsider" })).status, 403);
    assert.equal(f.profile().consultant_consent, null, "only the owner can consent");
    assert.equal((await f.privateChart(ARJUN, "outsider")).status, 403);
    assert.equal((await f.editPrivateChart(ARJUN, { expectedRevision: f.profile().revision, tob: "16:00" }, "outsider")).status, 403);
    assert.equal(f.profile().tob, "11:29");
    assertNoPrivateValues(f);
  });
});
