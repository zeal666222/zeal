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
const CONSENT_Q = /Kya Zeal ke AI consultants aapki personal reading ke liye inhe use kar sakte hain\? Haan ya nahi likhiye/u;
const FORM_PROMPT = /Private profile form mein chunein|couldn't verify|verify nahi hui/u;
const mirrored = (supabase) => supabase.filter((call) => call === "POST /rest/v1/rpc/mirror_chat_birth_profile").length;
const assertNoPrivateValues = (f) => {
  const prompts = JSON.stringify(f.calls.map(({ messages }) => messages));
  for (const value of PRIVATE_VALUES) assert.ok(!prompts.includes(value), "private value reached the model: " + value);
};

test("new user, sharing left unticked: one consent reply, then the first reading uses the onboarding profile", async () => {
  await offline(async () => {
    const { f, supabase } = await newCustomer();
    assert.equal((await f.putBirthProfile(onboarding)).status, 200);
    assert.equal(f.profile().consultant_consent, null, "onboarding without the checkbox records no choice");
    const ask = await f.chat(ARJUN, "Mere baare mein batao");
    assert.match(ask.text, CONSENT_Q);
    assert.doesNotMatch(ask.text, FORM_PROMPT, "no duplicate entry or form detour");
    assert.ok(!hasChart(ask), "nothing is used before the seeker agrees");
    const before = mirrored(supabase);
    const reading = await f.chat(ARJUN, "haan");
    assert.ok(hasChart(reading), reading.text);
    assert.match(reading.text, /\*\*D1 · Rashi\*\*[\s\S]*Lagna — \w+/u);
    assert.equal(f.profile().consultant_consent, 1);
    assert.ok(mirrored(supabase) > before, "the consent is mirrored through the existing sync");
    // Every eligible consultant now uses the same profile without asking again.
    const rohan = await f.chat(ROHAN, "Explain my D1 chart");
    assert.ok(hasChart(rohan), rohan.text);
    assert.equal(lagna(rohan), lagna(reading));
    assert.ok(hasChart(await f.chat(EMMA, "Tell me about myself")));
    assertNoPrivateValues(f);
  });
});

test("new user who ticked the onboarding checkbox gets a reading on the very first message", async () => {
  await offline(async () => {
    const { f } = await newCustomer();
    await f.putBirthProfile({ ...onboarding, shareWithConsultants: true });
    assert.equal(f.profile().consultant_consent, 1);
    for (const id of [ARJUN, ROHAN, PRIYA]) {
      const reply = await f.chat(id, "Mere baare mein batao");
      assert.ok(hasChart(reply), id + ": " + reply.text);
      assert.doesNotMatch(reply.text, CONSENT_Q);
    }
    assert.equal(f.calls.length, 0);
  });
});

test("declining the consent question is recorded and respected by every consultant", async () => {
  await offline(async () => {
    const { f } = await newCustomer();
    await f.putBirthProfile(onboarding);
    await f.chat(ROHAN, "Explain my D1 chart");
    const declined = await f.chat(ROHAN, "nahi");
    // The question followed an English request, so the answer is in English.
    assert.match(declined.text, /^Understood\. Your saved birth details won't be used for readings\./u);
    assert.equal(f.profile().consultant_consent, 0);
    const later = await f.chat(ARJUN, "Mere baare mein batao");
    assert.ok(!hasChart(later));
    assert.doesNotMatch(later.text, CONSENT_Q, "an explicit refusal is not asked again");
    assertNoPrivateValues(f);
  });
});

test("a consent answer only counts directly after the consent question", async () => {
  await offline(async () => {
    const { f } = await newCustomer();
    await f.putBirthProfile(onboarding);
    await f.chat(ARJUN, "What is KP astrology?");
    const reply = await f.chat(ARJUN, "haan");
    assert.ok(!hasChart(reply));
    assert.equal(f.profile().consultant_consent, null);
    assert.equal(bundle.consentAnswer("haan", "Some other reply."), undefined);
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
    const first = await f.chat(ARJUN, "Mere baare mein batao");
    const emmaFirst = await f.chat(EMMA, "Tell me about myself");
    const before = mirrored(supabase);
    const edit = await f.editPrivateChart(ROHAN, { expectedRevision: f.profile().revision, tob: "16:00" });
    assert.equal(edit.status, 200);
    assert.equal(f.profile().tob, "16:00");
    assert.ok(mirrored(supabase) > before, "the edit is mirrored to Supabase");
    // A follow-up in Arjun's room relies on its earlier reading context; it must use the edited profile.
    const followUp = await f.chat(ARJUN, "Aur weaknesses?");
    assert.ok(hasChart(followUp), followUp.text);
    const fresh = await f.chat(ARJUN, "Mere baare mein batao");
    assert.notEqual(lagna(fresh), lagna(first), "the 16:00 chart has a different lagna");
    assert.equal(lagna(await f.chat(ROHAN, "Explain my D1 chart")), lagna(fresh));
    assert.notEqual(lagna(await f.chat(EMMA, "Tell me about myself")), lagna(emmaFirst));
    assertNoPrivateValues(f);
  });
});

test("conversational corrections are recognised, saved, recalculated and confirmed", async () => {
  await offline(async () => {
    const { f, supabase } = await newCustomer();
    await f.putBirthProfile({ ...onboarding, shareWithConsultants: true });
    const first = await f.chat(ARJUN, "Mere baare mein batao");
    const revision = f.profile().revision;
    const before = mirrored(supabase);
    const corrected = await f.chat(ARJUN, "Mera birth time 11:29 AM nahi, 4 PM hai");
    assert.equal(f.profile().tob, "16:00");
    assert.equal(f.profile().revision, revision + 1);
    assert.ok(mirrored(supabase) > before);
    assert.ok(hasChart(corrected));
    assert.match(corrected.text, /^\*\*Private astrology\*\*\nAapki saved birth details update ho gayi hain aur kundali dobara calculate ki gayi hai\./u,
      "confirmed, and the chart reply keeps its private marker");
    assert.notEqual(lagna(corrected), lagna(first));
    assert.equal(lagna(await f.chat(ROHAN, "Explain my D1 chart")), lagna(corrected), "other consultants use the corrected profile");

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
