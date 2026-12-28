import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { bundleWorker, fixture, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { DatabaseSync } from "node:sqlite";

// Real SQLite behind the D1 statement surface the guards use.
const sqliteD1 = () => {
  const db = new DatabaseSync(":memory:");
  const statement = (query, args = []) => ({
    bind: (...values) => statement(query, values),
    async first() { return db.prepare(query).get(...args) ?? null; },
    async run() { const result = db.prepare(query).run(...args); return { meta: { changes: Number(result.changes) } }; },
  });
  return { prepare: (query) => statement(query) };
};

const bundle = await bundleWorker();
const { worker, ChatRoom, PersonaEngine, interpretationIntent, validateChartNarration, chartNarrationEnabled,
  ianaZoneFor, resolveIntakePlaceWithGeocoder, admitLiveTestCall, liveTestApproved, liveTestLimits, LIVE_TEST_HARD_LIMITS,
  resourceScopeAllows } = bundle;

const profile = { dob: "2000-02-16", tob: "11:29", pob: "Prayagraj", latitude: 25.43, longitude: 81.84,
  timezone: "Asia/Kolkata", consultant_consent: 1, revision: 4 };
const ids = ["priya", "rohan", "arjun", "carlos", "fatima", "hans"].map((name) => "ai-astro-" + name);
const setup = (options = {}) => fixture(worker, loadCatalog().manifest.consultants.filter((c) => ids.includes(c.id)), {
  privateKundali: true, sharedProfile: true, roomClass: ChatRoom, chartSecurity: { mode: "local-v1" }, profile: { ...profile }, ...options,
});
const at = (name) => "ai-astro-" + name;
const tools = (text, previous) => interpretationIntent(text, previous, true, false)?.intent?.tools;

test("UAT: career questions select D10 and D1 even when they name the kundali, rashi or birth chart", () => {
  for (const text of ["Analyse my kundali for career", "Career according to my birth chart", "मेरी कुंडली में करियर कैसा है?",
    "meri kundali se career batao", "I want to know about my career from my rashi", "What does my chart say about my career?",
    "Which profession suits me astrologically?", "According to my planets, is business good for me?"]) {
    assert.deepEqual(tools(text), ["d10", "d1"], text);
  }
  // Phase 1 intent routing: a career word alone is a conversation, not a calculator request.
  for (const text of ["Which profession suits me?", "Is business good for me?", "Give me some career guidance"]) {
    assert.equal(tools(text), undefined, text);
  }
  // An explicitly named division is still honoured exactly.
  assert.deepEqual(tools("Explain my D1 for career"), ["d1"]);
  assert.deepEqual(tools("Show my D10 chart"), ["d10"]);
});

test("UAT: multi-part requests keep every topic in the order asked", () => {
  const result = interpretationIntent("Analyse my kundali for career and marriage", undefined, true, false);
  assert.deepEqual(result.intent.tools, ["d10", "d9", "d1"]);
  assert.deepEqual(result.intent.topics, ["career", "relationships"]);
  assert.equal(result.intent.topic, "career");
  assert.deepEqual(tools("How is my love life in my kundali, and what about money?"), ["d9", "d2", "d1"]);
  assert.equal(tools("How is my love life, and what about money?"), undefined, "no chart named: conversation");
});

test("UAT: a kundali career question answers D10 and D1 with question-specific verified house facts", async () => {
  await offline(async () => {
    const f = await setup();
    await f.chat(at("priya"), "", { opener: true });
    const reply = await f.chat(at("priya"), "Analyse my kundali for career");
    // Owner review 28 Dec 2026: normal answers are plain; details on request. The career question is a short plain
    // reading from the saved chart; the D1 and D10 house facts come with an explicit chart-details request.
    assert.match(reply.text, /^\*\*Your chart\*\*\nReading your chart, your career grows best through /u);
    assert.doesNotMatch(reply.text, /\b(?:Sun|Moon|Mercury|Venus|Mars|Jupiter|Saturn|Rahu|Ketu|Aries|Taurus|Gemini|Cancer|Leo|Virgo|Libra|Scorpio|Sagittarius|Capricorn|Aquarius|Pisces)\b|\bD-?\d{1,2}\b|\bhouse \d|\d(?:st|nd|rd|th) house|\b(?:lagna|dasha|vimshottari|combust|debilitated|ruler|rules your|Chart details)\b|\b20\d\d\b/iu);
    assert.match(reply.text, /not a guarantee|not a promise/u);
    assert.ok((reply.text.match(/\?/gu) ?? []).length <= 1, reply.text);
    const details = await f.chat(at("priya"), "Show the chart details for my career");
    assert.match(details.text, /- D1 · Rashi[^\n]*: 10th-house ruler \w+, house \d{1,2} \(\w+[\s\S]*- D10 · Dashamsha[^\n]*: rising sign \w+; 10th-house ruler \w+, house \d{1,2}/u);
    // Two topics in one question get one short consultation (Priya production case, 27 Dec 2026); the divisional
    // placements are for an explicit chart-details request.
    const brief = await f.chat(at("priya"), "Analyse my kundali for career and marriage");
    // Owner review 28 Dec 2026: normal answers are plain; details on request. Both topics, in plain paragraphs with no
    // bold sub-headings.
    assert.match(brief.text, /^\*\*Your chart\*\*\nHere's work and relationships together, briefly, from your chart\./u, brief.text);
    assert.match(brief.text, /career|work/u, brief.text);
    assert.match(brief.text, /relationship/u, brief.text);
    assert.doesNotMatch(brief.text.replace(/^\*\*Your chart\*\*\n/u, ""), /\*\*/u, "no bold sub-headings");
    assert.ok((brief.text.match(/\?/gu) ?? []).length <= 1, brief.text);
    assert.doesNotMatch(brief.text, /D10 · Dashamsha|D9 · Navamsha|House 7 \(/u, brief.text);
    const multi = await f.chat(at("priya"), "Show the chart details for my career and marriage");
    assert.match(multi.text, /D10 · Dashamsha[\s\S]*D9 · Navamsha[\s\S]*D1 · Rashi/u);
    assert.match(multi.text, /House 7 \(partnership and reciprocity\)/u);
    // A planet's symbolism is explained once, not repeated in every division.
    for (const planet of ["Saturn", "Sun", "Mercury", "Venus"]) {
      assert.ok((multi.text.match(new RegExp(`${planet} stands for`, "gu")) ?? []).length <= 1, planet);
    }
    assert.equal(f.calls.length, 0, "no chart-derived provider egress");
  });
});

test("UAT: consultants without a chart tool answer topic questions instead of a canned refusal", async () => {
  await offline(async () => {
    // Without local-v1 (current production), Carlos, Fatima and Hans have no chart tool.
    const f = await setup({ chartSecurity: undefined });
    for (const name of ["carlos", "fatima", "hans", "carlos"]) {
      const reply = await f.chat(at(name), "Tell me about my career");
      assert.doesNotMatch(reply.text, /does not offer Vedic D1 or D9/u, name);
    }
    assert.ok(f.calls.length >= 4, "the normal consultant reply ran");
    assert.doesNotMatch(JSON.stringify(f.calls), /Prayagraj|2000-02-16|11:29/u);
    // An explicit chart request still keeps the profile-only boundary for them.
    assert.match((await f.chat(at("hans"), "Show my D9 chart")).text, /does not offer Vedic D1 or D9/u);
    // Arjun now uses the verified Parashari calculator.
    assert.doesNotMatch((await f.chat(at("arjun"), "Show my D9 chart")).text, /does not offer Vedic D1 or D9/u);
  });
});

test("graph context is additive: category expertise, style, examples and domain knowledge stay in the prompt", () => {
  const contract = { systemPrompt: "CATEGORY EXPERTISE\nVedic career timing\n\nINDIVIDUAL STYLE\nCalm\n\nSUPPORTED CAPABILITIES\nConcepts" };
  const graph = { version: "graph-v3", profile: "Rohan Sharma\nculture", languages: "English", sources: [],
    evidence: [{ id: "focus", title: "Vimshottari and career decisions", kind: "method", summary: "Periods are reflective.", sources: [] }] };
  const messages = PersonaEngine.buildMessages({ contract, consultantId: "ai-astro-rohan", history: [], request: "career dasha",
    preferences: { language: "en" }, tarotIntent: "none", references: [], graph,
    domainKnowledge: { status: "matched", entries: [{ id: "career-house", text: "The 10th house describes work." }] } });
  const system = messages[0].content;
  for (const section of ["CATEGORY EXPERTISE", "INDIVIDUAL STYLE", "SUPPORTED CAPABILITIES", "CONSULTANT PROFILE"]) assert.match(system, new RegExp(section, "u"));
  const data = messages.find(({ content }) => content.startsWith("READ-ONLY CONTEXT DATA")).content;
  assert.match(data, /consultantKnowledge/u);
  assert.match(data, /domainKnowledge/u);
});

test("the owner keeps the original message while provider prompts and the preview stay minimized", async () => {
  await offline(async () => {
    const f = await setup({ profile: undefined });
    const original = "My birth date is 1994-03-11, time 06:45, born in Jaipur. Analyse my kundali for career";
    await f.chat(at("rohan"), original);
    assert.ok(f.history.some(({ content }) => content === original), "original is stored for the owner");
    assert.doesNotMatch(JSON.stringify(f.history), /"\[private\]"/u, "no visible placeholder in the room");
    await f.chat(at("rohan"), "Jaipur");
    await f.chat(at("rohan"), "Save my primary concern is fictional exam stress");
    await f.chat(at("rohan"), "What should I focus on this week?");
    assert.doesNotMatch(JSON.stringify(f.calls), /1994-03-11|06:45|Jaipur|fictional exam stress/u);
  });
});

test("chart narration is disabled by default and accepts only placements in the verified facts", () => {
  assert.equal(chartNarrationEnabled({ ENVIRONMENT: "production", CF_AI_MODEL: "m" }), false);
  assert.equal(chartNarrationEnabled({ ENVIRONMENT: "development", AI_PROVIDER_MODE: "mock", AI_CHART_NARRATION: "approved-v1", CF_AI_MODEL: "m" }), false);
  const projection = { status: "verified", division: 1, topic: "career", convention: {}, facts: [
    { id: "a", kind: "planet", planet: "Saturn", sign: "Capricorn", house: 10 },
    { id: "b", kind: "planet", planet: "Sun", sign: "Aquarius", house: 11 },
  ] };
  const focus = [{ topic: "career", house: 10, sign: "Capricorn", lord: "Saturn", lordHouse: 10, occupants: ["Saturn"] }];
  assert.equal(validateChartNarration("Saturn in Capricorn in the 10th house suggests steady, patient effort at work.", projection, focus), true);
  assert.equal(validateChartNarration("Saturn in Leo in the 10th house suggests leadership.", projection, focus), false);
  assert.equal(validateChartNarration("Jupiter blesses your career.", projection, focus), false);
  assert.equal(validateChartNarration("Saturn sits in the 7th house.", projection, focus), false);
  assert.equal(validateChartNarration("Expect a promotion in 2027.", projection, focus), false);
});

test("geocoder is opt-in, needs consent, sends only the place and never guesses a longitude zone", async () => {
  const seen = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url) => {
    seen.push(String(url));
    return Response.json([{ lat: "40.7128", lon: "-74.006", address: { city: "New York", state: "New York", country: "United States", country_code: "us" } }]);
  };
  try {
    assert.equal(await resolveIntakePlaceWithGeocoder("Springfield Town", {}, { consent: true }), null);
    assert.equal(await resolveIntakePlaceWithGeocoder("Springfield Town", { AI_CHAT_GEOCODER: "online" }), null);
    assert.equal(await resolveIntakePlaceWithGeocoder("my secret 1994-03-11", { AI_CHAT_GEOCODER: "online" }, { consent: true }), null);
    assert.equal(seen.length, 0);
    const place = await resolveIntakePlaceWithGeocoder("Brooklyn New York", { AI_CHAT_GEOCODER: "online" }, { consent: true });
    assert.equal(place.timezone, "America/New_York");
    assert.equal(seen.length, 1);
    assert.match(seen[0], /q=Brooklyn%20New%20York$/u);
  } finally {
    globalThis.fetch = original;
  }
  assert.equal(ianaZoneFor("gb", undefined, 51.5, -0.12), "Europe/London");
  assert.equal(ianaZoneFor("us", undefined, 34.05, -118.24), "America/Los_Angeles");
  assert.equal(ianaZoneFor("us", undefined, 21.3, -157.8), null, "Hawaii is not borrowed from a distant city");
  assert.equal(ianaZoneFor(undefined, undefined, 10, 10), null);
});

test("first-time birth details resume in their private room after one-time geocoding consent", async () => {
  await offline(async () => {
    const f = await setup({ profile: undefined, geocoder: "online", idempotency: true, providerMode: "mock" });
    const original = globalThis.fetch;
    const lookups = [];
    globalThis.fetch = async (input) => {
      lookups.push(new URL(input).searchParams.get("q"));
      return Response.json([{ lat: "28.4069", lon: "77.8498",
        address: { city: "Bulandshahr", state: "Uttar Pradesh", country: "India", country_code: "in" } }]);
    };
    try {
      const priya = at("priya");
      const details = "16 February 2000, 11.29 AM, Bulandshahr";
      assert.match((await f.chat(priya, details)).text, /external map service/u);
      // The details she typed authorize their private use (shared rule); the map lookup still needs its own consent.
      assert.equal(f.profile().consultant_consent, 1);
      assert.equal(f.profile().pob, null);
      assert.deepEqual(lookups, [], "sharing consent never authorizes the lookup");
      await f.chat(at("rohan"), "Yes");
      assert.deepEqual(lookups, []);
      const result = await f.chat(priya, "Yes, you can look it up");
      assert.equal(result.events.find(({ type }) => type === "kundali_chart").birth.pob, "Bulandshahr, Uttar Pradesh, India");
      assert.equal(f.profile().consultant_consent, 1, "approving the lookup changes no sharing choice");
      assert.equal(f.history.find(({ content }) => content === details).type, "private_birthplace");
      await f.chat(priya, "Yes");
      await f.chat(priya, "Withdraw geocoding permission");
      assert.equal(f.profile().pob, "Bulandshahr, Uttar Pradesh, India");
      assert.match((await f.chat(priya, "Update my birthplace: Muzaffarnagar")).text, /external map service/u);
      assert.deepEqual(lookups.map((place) => place.toLowerCase()), ["bulandshahr"]);
    } finally {
      globalThis.fetch = original;
    }
  });
});

test("existing profile-sharing consent cannot authorize a birthplace lookup, including stale confirmations", async () => {
  await offline(async (advance) => {
    const f = await setup({ profile: { ...profile, pob: null, latitude: null, longitude: null, timezone: null }, geocoder: "online" });
    const priya = at("priya");
    const prompt = /send just your birth city/u;
    await f.chat(priya, "Analyze my D9 chart");
    assert.match((await f.chat(priya, "Muzaffarnagar")).text, prompt);
    assert.equal(f.profile().consultant_consent, 1);
    assert.equal((await f.putBirthProfile({ tob: "11:30", expectedRevision: f.profile().revision })).status, 200);
    await f.chat(priya, "Yes");
    assert.equal(f.profile().pob, null);
    await f.chat(priya, "Analyze my D9 chart");
    assert.match((await f.chat(priya, "Muzaffarnagar")).text, prompt);
    for (let minute = 0; minute < 30; minute++) advance();
    await f.refreshAuth();
    await f.chat(priya, "Yes");
    assert.equal(f.profile().pob, null);
    assert.equal(f.profile().consultant_consent, 1);
    await f.chat(priya, "What does Saturn symbolize in traditional astrology?");
    assert.ok(f.calls.length > 0);
    assert.doesNotMatch(JSON.stringify(f.calls), /Muzaffarnagar|send just your birth city/u);
  });
});

test("live-test calls need a short explicit approval and stop at the durable daily budget", async () => {
  const now = Date.parse("2026-12-13T12:00:00Z");
  assert.equal(liveTestApproved({}, now), false);
  assert.equal(liveTestApproved({ AI_LIVE_TEST_APPROVED_UNTIL: "2026-12-30T00:00:00Z" }, now), false, "more than seven days");
  assert.equal(liveTestApproved({ AI_LIVE_TEST_APPROVED_UNTIL: "2026-12-14T00:00:00Z" }, now), true);
  assert.deepEqual(liveTestLimits({ AI_LIVE_TEST_MAX_REQUESTS_PER_DAY: "999999", AI_LIVE_TEST_MAX_OUTPUT_TOKENS: "5000" }),
    { requestsPerDay: LIVE_TEST_HARD_LIMITS.requestsPerDay, tokensPerDay: 25_000, outputTokens: LIVE_TEST_HARD_LIMITS.outputTokens });
  const env = { DB: sqliteD1(), ENVIRONMENT: "live-test", AI_LIVE_TEST_APPROVED_UNTIL: "2026-12-14T00:00:00Z",
    AI_LIVE_TEST_MAX_REQUESTS_PER_DAY: "2" };
  const messages = [{ role: "user", content: "hello" }];
  assert.deepEqual(await admitLiveTestCall({ ...env, AI_LIVE_TEST_APPROVED_UNTIL: undefined }, messages, 1200, now), null);
  assert.deepEqual(await admitLiveTestCall(env, messages, 1200, now), { maxTokens: 400 });
  assert.deepEqual(await admitLiveTestCall(env, messages, 100, now), { maxTokens: 100 });
  assert.equal(await admitLiveTestCall(env, messages, 100, now), null, "third request of the day is refused");
});

test("isolated configs fail closed on non-loopback hosts and databases without the isolation marker", async () => {
  const DB = sqliteD1();
  const scoped = { DB, ENVIRONMENT: "development", AI_PROVIDER_MODE: "mock", RESOURCE_SCOPE: "local-mock" };
  assert.equal(await resourceScopeAllows(scoped, new URL("http://127.0.0.1:8788/api")), false, "no marker in this database");
  await DB.prepare("CREATE TABLE zeal_resource_scope (scope TEXT PRIMARY KEY)").run();
  await DB.prepare("INSERT INTO zeal_resource_scope VALUES ('local-mock')").run();
  assert.equal(await resourceScopeAllows(scoped, new URL("https://zeal-chat.example.workers.dev/api")), false);
  assert.equal(await resourceScopeAllows({ ...scoped, AI_PROVIDER_MODE: undefined }, new URL("http://127.0.0.1:8788/api")), false);
  assert.equal(await resourceScopeAllows(scoped, new URL("http://127.0.0.1:8788/api")), true);
  assert.equal(await resourceScopeAllows({ DB, ENVIRONMENT: "live-test" }, new URL("http://127.0.0.1:8789/api")), false);
  assert.equal(await resourceScopeAllows({ ENVIRONMENT: "production" }, new URL("https://chat.zeal.example/api")), true);
});

test("live-test health is ready without R2 or Supabase, keeps the scope guard, and needs REST AI credentials", async () => {
  const health = async (env, host = "127.0.0.1:8789") => {
    const { worker: fresh } = await bundleWorker();
    const res = await fresh.fetch(new Request(`http://${host}/api/health`), env, { waitUntil() {} });
    return { status: res.status, body: await res.json() };
  };
  const DB = sqliteD1();
  await DB.prepare("CREATE TABLE zeal_resource_scope (scope TEXT PRIMARY KEY)").run();
  await DB.prepare("INSERT INTO zeal_resource_scope VALUES ('live-test')").run();
  const live = { DB, ENVIRONMENT: "live-test", RESOURCE_SCOPE: "live-test", CF_ACCOUNT_ID: "acct", CF_AI_TOKEN: "test-token",
    AI_CHAT_APPROVED_PROVIDERS: "cloudflareAi:@cf/meta/llama-3.3-70b-instruct-fp8-fast", CF_AI_MODEL: "@cf/meta/llama-3.3-70b-instruct-fp8-fast" };
  const ok = await health(live);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.checks.r2, "not-configured (isolated live-test)");
  assert.equal(ok.body.checks.supabase, "not-configured (isolated live-test)");
  assert.equal((await health(live, "chat.example.com")).status, 503, "scope guard still refuses non-loopback hosts");
  assert.equal((await health({ ...live, DB: sqliteD1() })).status, 503, "scope guard still refuses unmarked databases");
  assert.equal((await health({ ...live, CF_AI_TOKEN: "" })).status, 503, "no REST credentials means not ready");
  const production = await health({ DB: sqliteD1(), ENVIRONMENT: "production", SUPABASE_URL: "http://127.0.0.1:9/x" }, "chat.zeal.example");
  assert.equal(production.status, 503, "production still requires R2 and the AI binding");
  assert.match(production.body.checks.r2, /^fail/);
});

test("Worker fetches never use redirect: \"error\", which workerd rejects before any request is sent", async () => {
  const { readdir, readFile } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const root = fileURLToPath(new URL("../src/", import.meta.url));
  const files = (await readdir(root, { recursive: true })).filter((file) => file.endsWith(".ts"));
  for (const file of files) {
    const source = await readFile(join(root, file), "utf8");
    assert.doesNotMatch(source, /redirect\s*:\s*["']error["']/, file);
  }
});
