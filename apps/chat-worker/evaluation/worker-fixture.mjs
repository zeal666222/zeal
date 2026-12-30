import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { SignJWT } from "jose";
import { readFileSync } from "node:fs";
import { hashBytes } from "./catalog.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
export const fixtureModel = "zeal-fixture-model-v1";
export const mockReply = "Here is a synthetic fixture reply for the evaluation.";
const owner = "00000000-0000-4000-8000-000000000001";
const outsider = "00000000-0000-4000-8000-000000000002";
const project = "https://phase9c-auth.invalid";
const secret = "phase9c-published-local-fixture-key-never-for-use-outside-this-run";
const clock = Date.parse("2026-04-15T12:00:00Z");
const encoder = new TextEncoder();
let fixtureRunActive = false;
let bundleInstance = 0;
const frame = (text) => "data: " + JSON.stringify({ choices: [{ delta: { content: text } }] }) + "\n\n";
const end = "data: [DONE]\n\n";
const fixedSigner = async (sub, valid = true) => new SignJWT({ role: "authenticated" })
  .setProtectedHeader({ alg: "HS256" }).setSubject(sub).setIssuer(project + "/auth/v1")
  .setAudience("authenticated").setIssuedAt(Date.now() / 1000 - 5).setExpirationTime(Date.now() / 1000 + 60)
  .sign(encoder.encode(valid ? secret : secret + "-other"));

export async function bundleWorker({ interceptMock = false } = {}) {
  const { outputFiles } = await build({
    absWorkingDir: root,
    stdin: {
      contents: `
        export { default as worker } from "./src/index";
        export { readSeekerProfile, saveSeekerProfile } from "./src/seeker-profile";
        export { prepareApprovedChartEvidence } from "./src/kundali/chart-egress-preflight";
        export { canonicalLegacyBirthDate, canonicalLegacyBirthTime } from "./src/support/legacy-birth";
        export { ensureChart, recomputeChart } from "./src/kundali/service";
        export { retrieveConsultantGraph, withoutGraphGuidance } from "./src/knowledge/consultant-graph";
        export { mirrorProfile, retryPendingProfiles, loadCanonicalProfile } from "./src/profile-sync";
        export { ChatRoom } from "./src/chat-room";
        export { nextChartConsent } from "./src/kundali/chart-consent-state";
        export { chartHeadings } from "./src/kundali/local-tool-reply";
        export { chartConsentDecision, chartConsentReply } from "./src/kundali/turn-intent";
        export { geoKey, lookupGeoNamesPlace } from "./src/kundali/geonames";
        export { calculateLocalAstrology, resolveLocalBirthTime } from "./src/domain/astrology";
        export { calculateNumerology } from "./src/domain/numerology";
        export { COMMUNICATION_VERSION, resolveCommunication, inferConversationLanguage } from "./src/support/multilingual";
        export { resolveChatPreferences } from "./src/support/language";
        export { matchesTerminology, normalizeTerms } from "./src/support/domain-terms";
        export { selectCommunicationExample, PersonaEngine } from "./src/persona-engine";
        export { personaDraftFor } from "./src/personas/drafts";
        export { scopedPersonaVersion } from "./src/persona-loader";
        import { personaDrafts as __drafts } from "./src/personas/drafts";
        export const personaDraftExampleTurns = () => __drafts.flatMap(({ configuration }) =>
          configuration.examples.flatMap(({ turns }) => turns.map(({ content }) => content)));
        export { fingerprint, selectManagedExample } from "./src/training/config";
        export { managedConfiguration, verifyLocalBundle } from "./src/training/release";
        export { minimizeChatText, redactBirthData } from "./src/chat-privacy";
        export { requestBoundary, screenReply, hasUnsafeMedicalClaim } from "./src/moderation";
        export { classifyTarotIntent } from "./src/tarot/tarot-deck";
        export { retrieveDomainKnowledge } from "./src/knowledge/retrieve";
        export { buildConversationMemory } from "./src/conversation-memory";
        export { approvedChatProviders, callAI } from "./src/ai-engine";
        export { drawCards, FULL_DECK } from "./src/tarot/tarot-deck";
        export { namedCards } from "./src/tarot/draw-fidelity";
        export { withoutSentences } from "./src/ai-chat-handler";
        export { hasUnreviewedAttribution } from "./src/knowledge/consultant-graph";
        export { isOpenFollowUp } from "./src/crisis-follow-up";
        export { invitesThirdPartyChart } from "./src/kundali/third-party-invite";
        export { numerologyMethodQuestion, numerologyMethodReply } from "./src/domain/numerology-method";
        export { computeNavamsaLongitude } from "../../packages/astrology/src/vedic/navamsa";
        export { parseBirthDateTime } from "../../packages/astrology/src/vedic/rashi";
        export { interpretationIntent } from "./src/kundali/interpretation-intent";
        export { correctionRequest, isSavedProfileReply, savedProfileReply, classifyPrivateIntake, resolveIntakePlaceWithGeocoder, hasPrivateChartTool, hasVedicCalculator, hasWesternPrivateChartTool, canUsePrivateChart } from "./src/kundali/private-intake";
        export { localConsultantRequest } from "./src/domain/private-consultant-tools";
        export { chartNarrationEnabled, prepareChartNarration, validateChartNarration } from "./src/kundali/chart-narration";
        export { isPrivateChartReply } from "./src/kundali/private-interpretation";
        export { chartFactsBlock, consultationEvidence, neutralSeeker, pruneChartReply, withOutcomeLimit } from "./src/support/consultation-context";
        export { ianaZoneFor } from "./src/kundali/geo-timezone";
        export { admitLiveTestCall, liveTestApproved, liveTestLimits, LIVE_TEST_HARD_LIMITS } from "./src/ai-engine/live-test-guard";
        export { resourceScopeAllows } from "./src/resource-scope";
      `,
      resolveDir: root, loader: "ts",
    },
    bundle: true, write: false, platform: "browser", format: "esm", target: "es2022",
    plugins: interceptMock ? [{
      name: "offline-chart-mock-observer",
      setup(builder) {
        builder.onLoad({ filter: /mock\.ts$/ }, ({ path }) => {
          if (!path.replaceAll("\\", "/").endsWith("/packages/local-ai/mock.ts")) return;
          return {
            loader: "ts",
            contents: readFileSync(path, "utf8").replace("export function mockAI(", "function builtInMockAI(") + `
              export function mockAI(options, scenario) {
                return globalThis.zealOfflineChartMock?.(options, scenario) ?? builtInMockAI(options, scenario);
              }
            `,
          };
        });
      },
    }] : [],
  });
  const bytes = outputFiles[0].contents;
  const module = await import("data:text/javascript;base64," + Buffer.from(bytes).toString("base64") + "#" + ++bundleInstance);
  // The in-memory room consent double applies the worker's own rules.
  bundledConsentRules = module.nextChartConsent;
  return { ...module, workerFingerprint: hashBytes(bytes) };
}

let bundledConsentRules;
// Own the process globals only while running serial fixtures in the standalone CLI.
export async function offline(operation, observeLog = () => {}) {
  if (fixtureRunActive) throw new Error("Run evaluation fixtures serially");
  fixtureRunActive = true;
  const originals = { fetch: globalThis.fetch, date: Date, log: console.log, warn: console.warn };
  let unexpectedFetches = 0;
  let fixtureTime = clock;
  globalThis.fetch = () => {
    unexpectedFetches++;
    throw new Error("Network disabled in offline evaluation");
  };
  globalThis.Date = class extends originals.date {
    constructor(...args) { super(...(args.length ? args : [fixtureTime])); }
    static now() { return fixtureTime; }
  };
  console.log = (message) => observeLog(message);
  console.warn = () => {};
  try {
    const result = await operation(() => { fixtureTime += 61_000; });
    assert.equal(unexpectedFetches, 0, "Unexpected outbound fetch in offline run");
    return result;
  } finally {
    globalThis.fetch = originals.fetch;
    globalThis.Date = originals.date;
    console.log = originals.log;
    console.warn = originals.warn;
    fixtureRunActive = false;
  }
}

function rowFor(entry, overrides) {
  const p = entry.profile;
  return {
    id: entry.id, name: entry.displayName, category: entry.category, bio: p.catalogueBio,
    specialties: JSON.stringify(entry.specializations), languages: JSON.stringify(entry.supportedLanguages),
    persona: entry.communicationStyle, is_paid: Number(entry.seededConfiguration.isPaid),
    per_minute_rate: entry.seededConfiguration.rate, is_active: 1,
    safety_level: entry.promptConfiguration.safetyLevel,
    banned_patterns: JSON.stringify(entry.promptConfiguration.bannedPatterns),
    location: p.location, country: p.country, religion: p.religion, lineage: p.lineage,
    native_language: p.nativeLanguage, gender: p.gender,
    ...overrides,
  };
}

export async function fixture(worker, entries, options = {}) {
  const rooms = new Map(entries.map((entry) => ["ai-phase9c-" + entry.id, entry.id]));
  const consultants = new Map(entries.map((entry) => [entry.id, rowFor(entry, options.row)]));
  const history = [...(options.history ?? [])];
  const published = [];
  const previews = [];
  const intakeStorage = new Map();
  const roomObjects = new Map();
  const calls = [];
  const jobs = [];
  const operations = [];
  const turnDb = options.idempotency ? new (await import("node:sqlite")).DatabaseSync(":memory:") : null;
  if (turnDb) {
    for (const file of ["001_schema.sql", "002_ai_conversations.sql", "006_ai_chat_turn.sql", "007_seeker_profile_revision.sql"]) {
      turnDb.exec(readFileSync(new URL("../migrations/" + file, import.meta.url), "utf8"));
    }
    for (const id of rooms.keys()) turnDb.prepare("INSERT INTO conversation (id) VALUES (?)").run(id);
  }
  const mirrorTurnMessage = (query, args, result) => {
    if (!query.includes("INSERT INTO message") || !result.changes) return;
    history.push({ id: args[0], conversation_id: args[1], sender_id: args[2], content: args[3],
      type: args[4], created_at: args[5] });
  };
  const model = options.model ?? fixtureModel;
  const binding = options.binding ?? (async (_model, _opts, index) => {
    const wire = options.wires?.[index] ?? frame(mockReply) + end;
    return new Response(wire).body;
  });
  const env = {
    ENVIRONMENT: options.environment ?? "development",
    AI_PROVIDER_MODE: options.providerMode,
    AI_MOCK_SCENARIO: options.mockScenario,
    AI_CHART_INTERPRETATION_MODE: options.chartSecurity?.mode,
    AI_CHART_INTERPRETATION_POLICY: options.chartSecurity?.policy,
    AI_CHART_INTERPRETATION_APPROVED_MODEL: options.chartSecurity?.model,
    AI_TRAINING_MODE: options.training?.mode,
    AI_TRAINING_BUNDLE_JSON: options.training?.json,
    AI_TRAINING_BUNDLE_PIN: options.training?.pin,
    SUPABASE_URL: project,
    SUPABASE_JWT_SECRET: secret,
    CF_AI_MODEL: model,
    AI_CHAT_COMMUNICATION_VERSION: options.communicationVersion,
    AI_CHAT_DOMAIN_VERSION: options.domainVersion,
    AI_CHAT_MEMORY_VERSION: options.memoryVersion,
    AI_CHAT_PRIVATE_KUNDALI: options.privateKundali && "priya-v1",
    AI_CHAT_SHARED_PROFILE: options.sharedProfile && "v1",
    AI_CHAT_GEOCODER: options.geocoder ?? "offline",
    SUPABASE_SERVICE_ROLE_KEY: options.serviceMirror ? "synthetic-mirror-role" : undefined,
    // `pilot: true` is the six-pilot "9d1-v1"; a version string ("9j-v1") selects that persona version.
    AI_CHAT_PERSONA_PILOT_VERSION: options.pilot === true ? "9d1-v1" : typeof options.pilot === "string" ? options.pilot : options.pilotVersion,
    AI_CHAT_APPROVED_PROVIDERS: options.approval ?? "cfBinding:" + model,
    // Production-equivalent runs spread the real wrangler.toml [vars] over the defaults.
    ...(options.vars ?? {}),
    AI: {
      async run(requestedModel, params) {
        assert.equal(requestedModel, model);
        calls.push({ model: requestedModel, ...params });
        return binding(requestedModel, params, calls.length - 1);
      },
    },
    CHAT_ROOM: {
      idFromName: (id) => id,
      get: (id) => ({
        fetch: async (request) => {
          const path = new URL(request.url).pathname;
          // A synthetic room outage for the consent state (BUG-001): the room answers 503.
          if (path === "/chart-consent" && options.consentFailure?.()) return new Response("Room unavailable", { status: 503 });
          // Room consent decisions: the actual room class when the fixture has it, otherwise the same contract in memory.
          if (path === "/chart-consent" && !options.roomClass) {
            const { user, action, expectedVersion, confirm } = await request.json();
            const key = id + ":chart-consent:" + user;
            const { next, result } = (options.nextChartConsent ?? bundledConsentRules)(intakeStorage.get(key), action, Date.now(), expectedVersion, confirm === true);
            if (next) intakeStorage.set(key, next);
            return Response.json(result);
          }
          if (path === "/kundali-intake" || path === "/chart-consent") {
            const ChatRoom = options.roomClass;
            assert.ok(ChatRoom, "Private intake requires the actual room class");
            let room = roomObjects.get(id);
            if (!room) {
              let alarm = null;
              const storage = {
                get: async (key) => intakeStorage.get(id + ":" + key),
                put: async (key, value) => intakeStorage.set(id + ":" + key, value),
                delete: async (key) => intakeStorage.delete(id + ":" + key),
                getAlarm: async () => alarm,
                setAlarm: async (time) => { alarm = time; },
              };
              let queue = Promise.resolve();
              room = new ChatRoom({ storage, blockConcurrencyWhile(callback) {
                const result = queue.then(callback);
                queue = result.catch(() => {});
                return result;
              } }, env);
              roomObjects.set(id, room);
            }
            return room.fetch(request);
          }
          published.push({ id, event: await request.json() });
          return new Response("OK");
        },
      }),
    },
    DB: {
      async batch(statements) {
        assert.ok(turnDb, "Unexpected fixture batch");
        turnDb.exec("BEGIN");
        try {
          const result = await Promise.all(statements.map((statement) => statement.run()));
          turnDb.exec("COMMIT");
          return result;
        } catch (error) {
          turnDb.exec("ROLLBACK");
          throw error;
        }
      },
      // A contract double that recognizes the worker's existing queries by shape.
      prepare(query) {
        if (turnDb && (/ai_chat_turn|ON CONFLICT\(id\) DO NOTHING|FROM message WHERE id =/.test(query))) {
          const statement = turnDb.prepare(query);
          return { bind: (...args) => ({
            async first() { return statement.get(...args) ?? null; },
            async run() {
              if (/AND (?:NOT )?EXISTS \(SELECT 1 FROM seeker_profile/.test(query)) {
                options.beforeChartCommit?.(options);
                if (!options.profile) turnDb.prepare("DELETE FROM seeker_profile WHERE user_id = ?").run(owner);
                if (options.profile) turnDb.prepare(`INSERT INTO seeker_profile(user_id, revision) VALUES (?, ?)
                  ON CONFLICT(user_id) DO UPDATE SET revision = excluded.revision`).run(owner, options.profile.revision ?? 0);
              }
              const result = statement.run(...args);
              mirrorTurnMessage(query, args, result);
              return { meta: { changes: Number(result.changes) } };
            },
          }) };
        }
        return { bind: (...args) => ({
          async first() {
            if (query.includes("INSERT INTO seeker_profile")) {
              assert.equal(args[0], owner);
              operations.push("profile-save");
              const current = options.profile;
              if ((current?.revision ?? (current ? 0 : -1)) !== args[11]) return null;
              const fields = ["user_id", "name", "dob", "tob", "pob", "latitude", "longitude", "timezone", "gender", "concern", "consultant_consent"];
              const profile = options.profile ??= { mirrored_revision: -1 };
              if (!current) profile.mirror_reconciled = args[12];
              fields.forEach((field, index) => { profile[field] = args[index]; });
              profile.chart_summary = null;
              profile.chart_key = null;
              profile.revision = current ? args[11] + 1 : 1;
              profile.mirror_retry_at = 0;
              profile.updated_at = new Date().toISOString();
              return { ...profile };
            }
            if (query.includes("FROM conversation_participant")) {
              operations.push("member");
              return rooms.has(args[0]) && args[1] === owner ? { ok: 1 } : null;
            }
            if (query.includes("FROM conversation WHERE")) {
              operations.push("room");
              return rooms.has(args[0]) ? { id: args[0], ai_consultant_id: rooms.get(args[0]), user_id: owner } : null;
            }
            if (query.includes("FROM ai_consultant WHERE")) {
              operations.push("persona");
              return consultants.get(args[0]) ?? null;
            }
            if (query.startsWith("SELECT consultant_consent FROM seeker_profile")) {
              // The consent value alone (readConsultantConsent): no other profile value.
              operations.push("consent-read");
              return args[0] === owner && options.profile ? { consultant_consent: options.profile.consultant_consent ?? null } : null;
            }
            if (query.includes("UPDATE seeker_profile SET consultant_consent")) {
              // The consent alone (writeConsultantConsent): nothing about the profile is returned.
              operations.push("consent-write");
              const profile = options.profile;
              if (args[1] !== owner || !profile) return null;
              profile.consultant_consent = args[0];
              return { changed: 1 };
            }
            if (query.includes("UPDATE seeker_profile SET mirror_reconciled")) {
              const profile = options.profile;
              if (!profile || profile.revision !== args[2] || (profile.mirror_reconciled ?? 1) !== 0) return null;
              profile.mirror_reconciled = 1;
              profile.mirrored_revision = args[0] ?? profile.mirrored_revision;
              return { ...profile };
            }
            if (query.startsWith("SELECT revision FROM seeker_profile")) {
              operations.push("profile-revision");
              return args[0] === owner && options.profile ? { revision: options.profile.revision ?? 0 } : null;
            }
            if (query.includes("FROM seeker_profile")) {
              operations.push("profile");
              if (args[0] !== owner) return null;
              options.onProfileRead?.(options);
              return options.profile ? { user_id: args[0], mirror_reconciled: 1, ...options.profile } : null;
            }
            assert.fail("Unknown fixture read");
          },
          async all() {
            if (query.includes("geo_place_name")) {
              // No geoDb behaves like a database where migration 013 was never applied.
              if (!options.geoDb) throw new Error("D1_ERROR: no such table: geo_place_name");
              operations.push("geonames");
              return { results: options.geoDb.prepare(query).all(...args) };
            }
            if (query.includes("consultant_graph_active")) {
              return { results: options.graphDb ? options.graphDb.prepare(query).all({ 1: args[0], 2: args[1], 3: args[2] }) : [] };
            }
            if (query.includes("SELECT id FROM conversation WHERE user_id")) {
              return { results: args[0] === owner ? [...rooms.keys()].map(id => ({ id })) : [] };
            }
            if (query.includes("SELECT user_id FROM seeker_profile WHERE mirror_reconciled")) {
              const current = options.profile;
              return { results: current && (current.mirror_reconciled ?? 1) === 1 && (current.mirrored_revision ?? -1) < (current.revision ?? 0)
                && (current.mirror_retry_at ?? 0) <= args[0] ? [{ user_id: owner }] : [] };
            }
            assert.match(query, /FROM message/);
            operations.push("history");
            if (options.historyFailure) throw new Error("Synthetic history failure");
            return { results: history.filter(({ conversation_id }) => conversation_id === args[0])
              .slice().reverse().slice(0, args[1]) };
          },
          async run() {
            if (query.includes("UPDATE seeker_profile SET mirror_retry_at")) {
              const profile = options.profile;
              if (!profile || (profile.mirror_reconciled ?? 1) !== 1 || (profile.revision ?? 0) !== args[2] || (profile.mirror_retry_at ?? 0) > args[3]
                || (profile.mirrored_revision ?? -1) >= args[2]) return { meta: { changes: 0 } };
              profile.mirror_retry_at = args[0];
              return { meta: { changes: 1 } };
            } else if (query.includes("UPDATE seeker_profile SET mirrored_revision")) {
              const profile = options.profile;
              if ((profile?.revision ?? 0) !== args[2]) return { meta: { changes: 0 } };
              profile.mirrored_revision = args[0];
              return { meta: { changes: 1 } };
            } else if (query.includes("UPDATE seeker_profile SET chart_summary = ?")) {
              options.beforeChartCache?.(options);
              const row = options.profile;
              if (!row || (row.revision ?? 0) !== args[9]) return { meta: { changes: 0 } };
              assert.deepEqual(args.slice(2), [owner, row.dob, row.tob, row.pob, row.latitude, row.longitude, row.timezone, row.revision ?? 0]);
              row.chart_summary = args[0];
              row.chart_key = args[1];
              return { meta: { changes: 1 } };
            } else if (query.includes("INSERT INTO message")) {
              operations.push("store");
              history.push({ id: args[0], conversation_id: args[1], sender_id: args[2], content: args[3],
                type: args[4], created_at: args[5] });
            } else if (query.includes("DELETE FROM message WHERE")) {
              for (let i = history.length - 1; i >= 0; i--) {
                if (history[i].conversation_id === args[0]) history.splice(i, 1);
              }
            } else if (query.includes("DELETE FROM conversation_participant")) {
              return;
            } else if (query.includes("DELETE FROM conversation WHERE")) {
              return { meta: { changes: Number(rooms.delete(args[0])) } };
            } else {
              assert.match(query, /UPDATE conversation/);
              previews.push(args[0]);
            }
          },
        }) };
      },
    },
  };
  const auth = {
    owner: await fixedSigner(owner),
    outsider: await fixedSigner(outsider),
    invalid: await fixedSigner(owner, false),
  };
  const context = { waitUntil: (job) => jobs.push(job) };
  const roomFor = (id) => "ai-phase9c-" + id;
  async function request(path, body, who, method = body === undefined ? "GET" : "POST") {
    const headers = { "Content-Type": "application/json" };
    if (auth[who]) headers.Authorization = "Bearer " + auth[who];
    return worker.fetch(new Request("https://phase9c-worker.invalid" + path, {
      method, headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    }), env, context);
  }

  return {
    calls, history, published, operations, roomFor, env,
    profile: () => options.profile,
    previews,
    getBirthProfile: (who = "owner") => request("/api/profile/birth", undefined, who),
    getMessages: (id, who = "owner") => request("/api/conversations/" + roomFor(id) + "/messages", undefined, who),
    retryMirror: () => worker.scheduled({}, env, context),
    refreshAuth: async () => { auth.owner = await fixedSigner(owner); },
    setTrainingBundle(json, pin) {
      env.AI_TRAINING_BUNDLE_JSON = json;
      env.AI_TRAINING_BUNDLE_PIN = pin;
    },
    requestChat(id, content, { who = "owner", room = roomFor(id), opener = false, turnId, consentVersion } = {}) {
      return request("/api/chat/ai/" + id, { conversationId: room, content, opener, turnId, consentVersion }, who);
    },
    chartConsent: (id, who = "owner") => request("/api/conversations/" + roomFor(id) + "/chart-consent", undefined, who),
    drain: () => Promise.all(jobs.splice(0)),
    async chat(id, content, options = {}) {
      const { opener = false } = options;
      const response = await this.requestChat(id, content, options);
      const text = await response.text();
      await Promise.all(jobs.splice(0));
      if (response.status !== 200) return { status: response.status, body: JSON.parse(text) };
      const events = text.split("\n").filter((line) => line.startsWith("data: "))
        .map((line) => JSON.parse(line.slice(6)));
      const done = events.at(-1);
      const delta = events.filter((event) => event.delta).map((event) => event.delta).join("");
      assert.match(response.headers.get("Content-Type"), /^text\/event-stream/);
      assert.match(response.headers.get("Cache-Control"), /private, no-store/);
      assert.equal(events.filter(({ done }) => done).length, 1);
      assert.equal(events.filter(({ userMessageId }) => userMessageId).length, opener ? 0 : 1);
      assert.equal(done.done, true);
      assert.ok(delta);
      assert.equal(done.fullText, delta);
      assert.equal(done.message.content, delta);
      const committed = history.find(({ id }) => id === done.message.id);
      if (committed?.type === "private_profile_reply") {
        const transcript = await this.getMessages(id);
        assert.equal(transcript.status, 200);
        const stored = (await transcript.json()).messages.find(({ id }) => id === done.message.id);
        assert.equal(stored?.content.replace(/^<!--tarot:.*?-->\n/, ""), delta);
        const { recall } = JSON.parse(committed.content);
        if (recall && recall.revision !== (this.profile()?.revision ?? -1)) {
          assert.notEqual(published.find(({ event }) => event.message?.id === done.message.id)?.event.message.content, delta);
        } else {
          assert.equal(published.find(({ event }) => event.message?.id === done.message.id)?.event.message.content, delta);
        }
      } else {
        assert.equal(committed?.content.replace(/^<!--tarot:.*?-->\n/, ""), delta);
        assert.equal(published.find(({ event }) => event.message?.id === done.message.id)?.event.message.content, delta);
      }
      return { status: 200, text: delta, source: done.provider, suggestions: done.suggestions ?? [], events };
    },
    deleteRoom: (id, who = "owner") => request("/api/conversations/" + roomFor(id), undefined, who, "DELETE"),
    privateChart: (id, who = "owner", query = "") => request("/api/conversations/" + roomFor(id) + "/kundali" + query, undefined, who),
    editPrivateChart: (id, patch, who = "owner") => request("/api/conversations/" + roomFor(id) + "/kundali", patch, who, "PUT"),
    restartRoom: (id) => { roomObjects.delete(roomFor(id)); },
    putBirthProfile: (patch) => request("/api/profile/birth", patch, "owner", "PUT"),
    ticket: (id, who) => request("/api/conversations/" + roomFor(id) + "/ws-ticket", undefined, who),
  };
}

export const mockWire = {
  reply: (text) => frame(text) + end,
  safe: frame(mockReply) + end,
  blocked: frame("I am a real ") + frame("human.") + end,
  malformed: "data: !invalid\n\n",
  incomplete: frame("Partial candidate must stay private."),
  empty: end,
};
