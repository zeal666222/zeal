// Production-equivalent workflow tests for the bugs seen in manual production testing.
// The environment is wrangler.toml's real [vars] (production flags), not hand-picked fixture options;
// only the flags a test is explicitly evaluating are overridden. The model is the fixture binding
// (no inference), the GeoNames table is real SQLite loaded with real GeoNames sample rows.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { bundleWorker, fixture, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { productionVars, productionModel } from "./production-env.mjs";
import { buildParts, parseExport, planImport, normalizeKey, D1_LIMITS } from "../release/d1-013-geonames/build-import.mjs";

const bundle = await bundleWorker();
const { worker, ChatRoom } = bundle;
const at = (name) => "ai-astro-" + name;
const sample = (file) => readFileSync(new URL("./fixtures/geonames/" + file, import.meta.url), "utf8");

function geoDb({ complete = true } = {}) {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../migrations/013_geonames_places.sql", import.meta.url), "utf8"));
  const parts = buildParts(parseExport(sample("cities-sample.txt"), sample("admin1-sample.txt"), 0), "geonames-test", "paid");
  for (const part of parts) db.exec(part);
  if (!complete) db.exec("UPDATE geo_dataset SET status = 'loading'");
  return db;
}

const consultants = loadCatalog().manifest.consultants;
const setup = (vars = {}, options = {}) => fixture(worker, consultants, {
  roomClass: ChatRoom, model: productionModel(), vars: productionVars(vars),
  // A signed-in user whose (empty) profile row is already reconciled with Supabase.
  profile: { revision: 1, mirror_reconciled: 1, mirrored_revision: 1 }, ...options,
});
const placePrompt = /birthplace|जन्म स्थान|Ek birthplace/u;

test("production vars are read from wrangler.toml", () => {
  const vars = productionVars();
  assert.equal(vars.ENVIRONMENT, "production");
  assert.equal(vars.AI_CHAT_PRIVATE_KUNDALI, "priya-v1");
  assert.equal(vars.AI_CHAT_SHARED_PROFILE, "v1");
  assert.ok(["offline", "geonames"].includes(vars.AI_CHAT_GEOCODER));
  assert.equal(vars.AI_CHAT_APPROVED_PROVIDERS, "cfBinding:" + vars.CF_AI_MODEL, "provider and model unchanged");
});

test("GeoNames import: normalizer matches the Worker, D1 write budgets are enforced", () => {
  for (const value of ["São Paulo", "Meerut, U.P.", "मेरठ", "  The   Hague "]) assert.equal(normalizeKey(value), bundle.geoKey(value));
  const data = parseExport(sample("cities-sample.txt"), sample("admin1-sample.txt"), 0);
  assert.equal(planImport(data, "paid").days, 1);
  const big = { places: Array(60_000).fill({}), names: Array(200_000).fill({}) };
  const free = planImport(big, "free");
  assert.equal(free.dailyBudget, D1_LIMITS.free.rowsWrittenPerDay * 0.9);
  assert.equal(free.days, 3);
  assert.throws(() => planImport({ places: Array(4_000_000).fill({}), names: [] }, "free"), /exceeds 90%/u);
  assert.throws(() => planImport(data, "unknown"), /--plan/u);
});

test("GeoNames lookup: worldwide places, hints, ambiguity, wrong regions and incomplete imports", async () => {
  const db = geoDb();
  const env = { AI_CHAT_GEOCODER: "geonames",
    DB: { prepare: (q) => ({ bind: (...a) => ({ all: async () => ({ results: db.prepare(q).all(...a) }) }) }) } };
  const look = (text) => bundle.lookupGeoNamesPlace(env, text);
  for (const text of ["Meerut", "Meerut, UP", "Meerut Uttar Pradesh India", "मेरठ"]) {
    const result = await look(text);
    assert.equal(result.kind, "found", text);
    assert.equal(result.place.pob, "Meerut, Uttar Pradesh, India");
    assert.equal(result.place.timezone, "Asia/Kolkata");
  }
  assert.equal((await look("Bulandshahr, UP")).place.pob, "Bulandshahr, Uttar Pradesh, India");
  assert.equal((await look("Dehradun, UK")).place.pob, "Dehradun, Uttarakhand, India");
  assert.equal((await look("Sao Paulo")).place.timezone, "America/Sao_Paulo");
  assert.equal((await look("Kathmandu")).place.timezone, "Asia/Kathmandu");
  assert.equal((await look("London")).place.pob, "London, England, United Kingdom", "a dominant city is not ambiguous");
  assert.equal((await look("Springfield")).kind, "ambiguous");
  assert.equal((await look("Hyderabad")).kind, "ambiguous");
  assert.equal((await look("Hyderabad, Pakistan")).place.timezone, "Asia/Karachi");
  assert.equal((await look("Springfield IL")).place.timezone, "America/Chicago");
  assert.equal((await look("Meerut, Texas")).kind, "none", "a contradicting region is never ignored");
  assert.equal((await look("Atlantis")).kind, "none");
  assert.equal((await bundle.lookupGeoNamesPlace({ ...env, AI_CHAT_GEOCODER: "offline" }, "Meerut")).kind, "unavailable");
  const loading = geoDb({ complete: false });
  assert.equal((await bundle.lookupGeoNamesPlace({ AI_CHAT_GEOCODER: "geonames",
    DB: { prepare: (q) => ({ bind: (...a) => ({ all: async () => ({ results: loading.prepare(q).all(...a) }) }) }) } }, "Khurja Town")).kind, "none",
  "a partial import is never read");
});

test("bug 1/4: Priya builds D1/D9 from Bulandshahr given with the other details in one message", async () => {
  await offline(async () => {
    const f = await setup({ AI_CHAT_GEOCODER: "geonames" }, { geoDb: geoDb(), idempotency: true });
    const priya = await f.chat(at("priya"), "My birth details: 16 February 2000, 11:29 AM, Bulandshahr, UP");
    const chart = priya.events.find(({ type }) => type === "kundali_chart");
    assert.ok(chart, priya.text);
    assert.equal(chart.birth.pob, "Bulandshahr, Uttar Pradesh, India");
    assert.match(priya.text, /^Birthplace: Bulandshahr, Uttar Pradesh, India\n/u);
    assert.equal(f.profile().timezone, "Asia/Kolkata");
    assert.equal(f.calls.length, 0, "birth details never reach the model");
    const sent = f.history.find(({ content }) => content.startsWith("My birth details"));
    assert.equal(sent.type, "private_birthplace");
  });
});

test("bug 2/5: details given separately are collected together, without repeated prompts", async () => {
  await offline(async () => {
    const f = await setup({ AI_CHAT_GEOCODER: "geonames" }, { geoDb: geoDb() });
    const priya = at("priya");
    await f.chat(priya, "", { opener: true });
    assert.match((await f.chat(priya, "Please make my kundali")).text, /birth date, exact birth time and birthplace/u);
    assert.match((await f.chat(priya, "16 Feb 2000")).text, /I still need your exact birth time and birthplace/u);
    assert.match((await f.chat(priya, "11:29 AM")).text, /I just need your birthplace/u);
    const failed = await f.chat(priya, "Meerut, Texas");
    assert.match(failed.text, /couldn't find that birthplace/u);
    const again = await f.chat(priya, "Meerut, Texas");
    assert.notEqual(again.text, failed.text, "the same prompt is not sent twice in a row");
    // Ordinary conversation during a pending intake reaches the consultant.
    for (const text of ["What does Saturn represent in Vedic astrology?", "I am worried about my career", "Okay"]) {
      const before = f.calls.length;
      const reply = await f.chat(priya, text);
      assert.equal(f.calls.length, before + 1, text);
      assert.doesNotMatch(reply.text, placePrompt, text);
    }
    const done = await f.chat(priya, "Meerut");
    assert.ok(done.events.find(({ type }) => type === "kundali_chart"), done.text);
    assert.equal(f.profile().pob, "Meerut, Uttar Pradesh, India");
  });
});

test("ambiguous birthplaces offer numbered options and a number picks one", async () => {
  await offline(async () => {
    const f = await setup({ AI_CHAT_GEOCODER: "geonames" }, { geoDb: geoDb() });
    const priya = at("priya");
    const options = await f.chat(priya, "Born 16 February 2000 at 11:29 AM in Springfield");
    assert.match(options.text, /^I found more than one place with that name:\n1\. Springfield, Missouri/u);
    assert.equal(f.profile().pob, null);
    const pick = await f.chat(priya, "3");
    assert.match(pick.text, /^Birthplace: Springfield, Illinois, United States\n/u);
    assert.equal(f.profile().timezone, "America/Chicago");
    assert.ok(pick.events.find(({ type }) => type === "kundali_chart"));
  });
});

test("deployed before the GeoNames import (production flags, no table) fails gracefully and never traps the user", async () => {
  await offline(async () => {
    const f = await setup({}, {});
    const priya = at("priya");
    // (A place not looked up earlier in this file, so the per-isolate cache cannot answer it.)
    const reply = await f.chat(priya, "My birth details: 16 February 2000, 11:29 AM, Bulandshahr, Uttar Pradesh");
    assert.match(reply.text, /couldn't find that birthplace/u);
    const before = f.calls.length;
    await f.chat(priya, "What does Saturn represent in Vedic astrology?");
    assert.equal(f.calls.length, before + 1);
    // Bundled gazetteer cities keep working exactly as before.
    const lucknow = await f.chat(priya, "Lucknow");
    assert.ok(lucknow.events.find(({ type }) => type === "kundali_chart"), lucknow.text);
  });
});

test("bug 3: Arjun builds Parashari D1/D9, labels the method and still declines KP/Nadi calculations", async () => {
  await offline(async () => {
    const f = await setup({ AI_CHAT_GEOCODER: "geonames" }, { geoDb: geoDb() });
    const arjun = at("arjun");
    const start = await f.chat(arjun, "Show my birth chart");
    assert.doesNotMatch(start.text, /does not offer/u);
    // Details typed in this room are the seeker's own consent for this consultant (existing shared-profile rule).
    const reply = await f.chat(arjun, "My birth details: 16 February 2000, 11:29 AM, Meerut, UP");
    assert.ok(reply.events.find(({ type }) => type === "kundali_chart"), reply.text);
    assert.match(reply.text, /Parashari astrology with the Lahiri sidereal zodiac; KP and Nadi aren't calculated here\./u);
    const kp = await f.chat(arjun, "Calculate my KP sub-lords");
    assert.match(kp.text, /separate calculations this chat can't make, so I won't guess them/u);
    assert.ok(!kp.events.some(({ type }) => type === "kundali_chart"), "a KP calculation request never gets a Parashari chart");
    const system = f.calls.at(-1)?.messages?.[0]?.content ?? "";
    if (system) assert.match(system, /call them Parashari, never KP or Nadi/u);
  });
});

test("bug 7: tool access across all 44 consultants under the deployed flags, with and without local-v1", () => {
  // e6be13b activated local-v1 in production; the expectation follows the deployed flag instead of assuming it.
  const deployed = productionVars();
  const prod = productionVars({ AI_CHART_INTERPRETATION_MODE: undefined }); // rollback configuration
  const proposed = productionVars({ AI_CHART_INTERPRETATION_MODE: "local-v1" });
  for (const { id, category } of consultants) {
    assert.equal(bundle.hasPrivateChartTool(deployed, id, category),
      bundle.hasPrivateChartTool(deployed.AI_CHART_INTERPRETATION_MODE === "local-v1" ? proposed : prod, id, category), id + " deployed");
  }
  const vedic = ["priya", "devika", "rohan", "swati", "arjun"].map(at);
  const western = ["ananya", "emma", "isabel", "kenji", "carlos", "hans", "fatima"].map(at);
  const categoryTool = { NUMEROLOGIST: "numerology", PALMIST: "palm", VASTU: "vastu", PSYCHOLOGIST: "wellbeing", HEALER: "wellbeing" };
  const probe = { numerology: "Calculate my life path number", palm: "Please read my palm lines",
    vastu: "Check the vastu of my home entrance", wellbeing: "Can you guide me through a breathing exercise?" };
  assert.equal(consultants.length, 44);
  for (const { id, category } of consultants) {
    if (category === "ASTROLOGER") {
      assert.equal(bundle.hasPrivateChartTool(prod, id, category), vedic.includes(id), id + " without local-v1");
      assert.equal(bundle.hasPrivateChartTool(proposed, id, category), true, id + " with local-v1");
      assert.equal(bundle.hasWesternPrivateChartTool(proposed, id), western.includes(id), id);
    } else {
      assert.equal(bundle.hasPrivateChartTool(proposed, id, category), false, id + " never gets a birth chart");
      const tool = categoryTool[category];
      if (tool) assert.equal(bundle.localConsultantRequest(category, probe[tool])?.kind, tool, id);
    }
  }
});

test("local-v1 activation preflight: production flags + local-v1 give grounded chart answers and keep birth data local", async () => {
  await offline(async () => {
    const f = await setup({ AI_CHART_INTERPRETATION_MODE: "local-v1" }, { geoDb: geoDb() });
    const priya = at("priya");
    await f.chat(priya, "My birth details: 16 February 2000, 11:29 AM, Meerut, UP");
    const career = await f.chat(priya, "Analyse my kundali for career");
    // Owner review 28 Dec 2026: normal answers are plain; details on request (was: "rules your 10th house" + D10 lines).
    // Still grounded: read locally from the verified chart (D10 attached), answered in everyday words.
    assert.ok(career.events.find(({ type }) => type === "kundali_chart")?.divisionalCharts?.some(({ division }) => division === 10), career.text);
    assert.match(career.text, /^\*\*Your chart\*\*\nReading your chart, your career grows best through [^\n]+\n\n[^\n]*not a guarantee\./u, career.text);
    assert.doesNotMatch(career.text, /\b(?:Sun|Moon|Mercury|Venus|Mars|Jupiter|Saturn|Rahu|Ketu)\b|\bD-?\d{1,2}\b|house \d|\d(?:st|nd|rd|th) house|rules your|ruler|rising sign|dasha/u, career.text);
    assert.ok((career.text.match(/\?/gu) ?? []).length <= 1, career.text);
    const hans = await f.chat(at("hans"), "Show my natal chart");
    assert.match(hans.text, /Midpoints and 90-degree dial results are not calculated/u);
    assert.equal((await (await f.privateChart(at("hans"))).json()).chart.provenance.method, "western-tropical-whole-sign");
    // A general question reaches the model with value-free chart state and no birth values.
    const before = f.calls.length;
    await f.chat(priya, "What does Saturn represent in Vedic astrology?");
    assert.equal(f.calls.length, before + 1);
    const prompt = JSON.stringify(f.calls.at(-1).messages);
    assert.match(prompt, /PRIVATE CHART STATE: The seeker's verified chart is already in their private chart panel/u);
    assert.doesNotMatch(JSON.stringify(f.calls), /Meerut|2000-02-16|11:29|28\.98/u);
  });
});

// A brand-new customer: no D1 row, Supabase reachable with no BirthProfile yet, then onboarding saves the
// profile through PUT /api/profile/birth exactly as apps/web/app/onboarding/page.tsx does (web place picker:
// name + coordinates, no timezone; keys mapped by apps/web/lib/chat/seeker-sync.ts appBirthPatch).
async function newCustomer(vars = {}, { birthProfiles = [], ...options } = {}) {
  const supabase = [];
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    supabase.push(`${init?.method ?? "GET"} ${url.pathname}`);
    if (url.pathname === "/rest/v1/BirthProfile") return Response.json(birthProfiles);
    if (url.pathname === "/rest/v1/rpc/mirror_chat_birth_profile") return Response.json(true);
    return new Response("unexpected", { status: 500 });
  };
  const f = await fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(), vars: productionVars(vars),
    serviceMirror: true, idempotency: true, ...options });
  return { f, supabase };
}
// What app/onboarding/page.tsx sends: submitting after its disclosure authorizes private use.
const onboarding = { expectedRevision: -1, name: "Asha Fictional", dob: "2000-02-16", tob: "11:29",
  pob: "Meerut, Uttar Pradesh, India", latitude: 28.9845, longitude: 77.7064, shareWithConsultants: true };

test("new customer: onboarding profile answers profile questions and builds a Kundali (no GeoNames data)", async () => {
  await offline(async () => {
    const { f, supabase } = await newCustomer();
    const saved = await f.putBirthProfile(onboarding);
    assert.equal(saved.status, 200);
    assert.equal(f.profile().timezone, "Asia/Kolkata", "zone completed server-side from the country rule");
    assert.equal(f.profile().mirror_reconciled, 1);
    assert.ok(supabase.includes("POST /rest/v1/rpc/mirror_chat_birth_profile"), "the profile is mirrored to Supabase");
    const priya = at("priya");
    const recall = await f.chat(priya, "Please tell me my date of birth and birthplace.");
    assert.equal(recall.text, "Here are your saved birth details:\nName: Asha Fictional\nDate of birth: 16 February 2000\n"
      + "Birth time: 11:29 AM\nBirthplace: Meerut, Uttar Pradesh, India\n\nIf anything is wrong, just tell me the correct value here.");
    const kundali = await f.chat(priya, "Show my kundali");
    assert.doesNotMatch(kundali.text, /couldn't verify the chart input/u);
    assert.ok(kundali.events.find(({ type }) => type === "kundali_chart"), kundali.text);
    // The recalled values never reach the model.
    await f.chat(priya, "What does Saturn represent in Vedic astrology?");
    assert.doesNotMatch(JSON.stringify(f.calls), /Meerut|2000-02-16|16 February 2000|11:29/u);
  });
});

test("new customer: GeoNames fills the zone for a multi-zone country; a far-away mismatch is never guessed", async () => {
  await offline(async () => {
    const { f } = await newCustomer({}, { geoDb: geoDb() });
    await f.putBirthProfile({ ...onboarding, pob: "Springfield, Illinois, United States", latitude: 39.8, longitude: -89.64 });
    assert.equal(f.profile().timezone, "America/Chicago");
    await f.putBirthProfile({ expectedRevision: f.profile().revision, pob: "Springfield, Oregon, United States",
      latitude: 10, longitude: 10 });
    assert.equal(f.profile().timezone, null, "coordinates far from every match keep the zone unknown");
  });
});

test("existing customer saved without a zone is repaired on the next chat turn", async () => {
  await offline(async () => {
    const { f } = await newCustomer({}, { profile: { revision: 3, mirror_reconciled: 1, mirrored_revision: 3, consultant_consent: 1,
      dob: "2000-02-16", tob: "11:29", pob: "Bulandshahr, Uttar Pradesh, India", latitude: 28.4, longitude: 77.85, timezone: null } });
    const kundali = await f.chat(at("priya"), "Please make my kundali");
    assert.equal(f.profile().timezone, "Asia/Kolkata");
    assert.ok(kundali.events.find(({ type }) => type === "kundali_chart"), kundali.text);
  });
});

// The mandatory customer registration (apps/web/actions/auth.ts completeCustomerProfile): it first upserts a
// Supabase BirthProfile row holding only registration metadata, then reads the canonical revision from the Worker
// and saves the birth details. The birthplace is free text (no coordinates, no zone) and birth time is optional.
const OWNER = "00000000-0000-4000-8000-000000000001";
const registrationRow = { userId: OWNER, currentLocation: "Delhi", hometown: "Meerut", preferredLanguage: "English", phone: null,
  fullName: null, dateOfBirth: null, timeOfBirth: null, placeOfBirth: null, latitude: null, longitude: null, timezone: null, d1Revision: null };
async function register(placeOfBirth, options = {}) {
  const customer = await newCustomer({}, { birthProfiles: [registrationRow], geoDb: geoDb(), ...options });
  const canonical = await (await customer.f.getBirthProfile()).json();
  const saved = await customer.f.putBirthProfile({ expectedRevision: canonical.revision, name: "Asha Fictional",
    dob: "2000-02-16", pob: placeOfBirth });
  assert.equal(saved.status, 200, await saved.clone().text());
  return customer;
}
const genericError = /couldn't verify the (?:natal )?chart input/u;
const productionMessages = ["Please tell me my date of birth and birthplace.", "My birth time is 8:30 AM. Please generate my Kundali.",
  "My birth time is 8:30 AM.", "Please generate my Kundali."];

test("registration → chat: the four production messages, birthplace saved as text only", async () => {
  await offline(async () => {
    const { f, supabase } = await register("Meerut");
    const saved = f.profile();
    assert.deepEqual([saved.pob, saved.latitude != null, saved.timezone, saved.tob], ["Meerut", true, "Asia/Kolkata", null],
      "coordinates and zone completed server-side; the typed name is kept");
    assert.ok(supabase.includes("POST /rest/v1/rpc/mirror_chat_birth_profile"));
    const priya = at("priya");
    const replies = [];
    for (const message of productionMessages) replies.push(await f.chat(priya, message));
    assert.match(replies[0].text, /^Here are your saved birth details:\n(?:Name: [^\n]+\n)?Date of birth: 16 February 2000\nBirth time: not saved yet\nBirthplace: Meerut\n\nShare it here and I'll save it\.$/u);
    for (const reply of replies) assert.doesNotMatch(reply.text, genericError);
    assert.equal(f.profile().tob, "08:30", "birth time saved from the combined message");
    for (const reply of replies.slice(1)) assert.ok(reply.events.find(({ type }) => type === "kundali_chart"), reply.text);
    assert.equal(f.profile().dob, "2000-02-16");
    assert.doesNotMatch(JSON.stringify(f.calls), /Meerut|2000-02-16|08:30|8:30/u, "no birth details reach the model");
  });
});

test("a lone labelled birth time fills a missing time; a different saved time is never overwritten from chat", async () => {
  await offline(async () => {
    const { f } = await register("Bulandshahr");
    const revision = f.profile().revision;
    const filled = await f.chat(at("priya"), "My birth time is 8:30 AM.");
    assert.doesNotMatch(filled.text, genericError);
    assert.equal(f.profile().tob, "08:30");
    assert.equal(f.profile().revision, revision + 1, "one revision-checked write");
    await f.chat(at("priya"), "My birth time is 9:45 AM.");
    assert.equal(f.profile().tob, "08:30", "a conflicting value goes to the private form, not an overwrite");
  });
});

test("existing profile saved as text only (before this fix) is repaired on the next chat turn", async () => {
  await offline(async () => {
    const { f } = await newCustomer({}, { geoDb: geoDb(), profile: { revision: 3, mirror_reconciled: 1, mirrored_revision: 3, consultant_consent: 1,
      name: "Asha Fictional", dob: "2000-02-16", tob: "08:30", pob: "Bulandshahr", latitude: null, longitude: null, timezone: null } });
    const reply = await f.chat(at("priya"), "Please generate my Kundali.");
    assert.ok(reply.events.find(({ type }) => type === "kundali_chart"), reply.text);
    const row = f.profile();
    assert.deepEqual([row.pob, row.dob, row.tob, row.timezone, row.revision], ["Bulandshahr", "2000-02-16", "08:30", "Asia/Kolkata", 4]);
  });
});

test("ambiguous saved birthplace asks which one; the number picks it and builds the chart", async () => {
  await offline(async () => {
    const { f } = await register("Springfield");
    assert.equal(f.profile().latitude, null, "never guessed");
    await f.chat(at("priya"), "My birth time is 8:30 AM.");
    const ask = await f.chat(at("priya"), "Please generate my Kundali.");
    assert.doesNotMatch(ask.text, genericError);
    assert.match(ask.text, /more than one place[\s\S]*1\. Springfield/u);
    const picked = await f.chat(at("priya"), "2");
    assert.ok(picked.events.find(({ type }) => type === "kundali_chart"), picked.text);
    assert.match(f.profile().pob, /^Springfield, /u);
    assert.ok(f.profile().timezone);
    assert.doesNotMatch(JSON.stringify(f.calls), /Springfield/u, "the options never reach the model");
  });
});

test("unknown saved birthplace asks for city and country; the clarified place replaces it", async () => {
  await offline(async () => {
    const { f } = await register("Xyzabad");
    await f.chat(at("priya"), "My birth time is 8:30 AM.");
    const ask = await f.chat(at("priya"), "Please generate my Kundali.");
    assert.doesNotMatch(ask.text, genericError);
    assert.match(ask.text, /couldn't find that birthplace/u);
    const answered = await f.chat(at("priya"), "Meerut, Uttar Pradesh, India");
    assert.ok(answered.events.find(({ type }) => type === "kundali_chart"), answered.text);
    assert.deepEqual([f.profile().dob, f.profile().tob, f.profile().timezone], ["2000-02-16", "08:30", "Asia/Kolkata"]);
    assert.match(f.profile().pob, /Meerut/u);
  });
});
