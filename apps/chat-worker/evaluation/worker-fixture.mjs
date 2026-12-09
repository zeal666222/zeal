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

export async function bundleWorker() {
  const { outputFiles } = await build({
    absWorkingDir: root,
    stdin: {
      contents: `
        export { default as worker } from "./src/index";
        export { calculateLocalAstrology, resolveLocalBirthTime } from "./src/domain/astrology";
        export { calculateNumerology } from "./src/domain/numerology";
        export { COMMUNICATION_VERSION, resolveCommunication, inferConversationLanguage } from "./src/support/multilingual";
        export { resolveChatPreferences } from "./src/support/language";
        export { matchesTerminology, normalizeTerms } from "./src/support/domain-terms";
        export { selectCommunicationExample, PersonaEngine } from "./src/persona-engine";
        export { fingerprint, selectManagedExample } from "./src/training/config";
        export { managedConfiguration, verifyLocalBundle } from "./src/training/release";
        export { minimizeChatText } from "./src/chat-privacy";
        export { requestBoundary, screenReply } from "./src/moderation";
        export { classifyTarotIntent } from "./src/tarot/tarot-deck";
        export { retrieveDomainKnowledge } from "./src/knowledge/retrieve";
        export { buildConversationMemory } from "./src/conversation-memory";
        export { approvedChatProviders } from "./src/ai-engine";
        export { drawCards, FULL_DECK } from "./src/tarot/tarot-deck";
        export { parseBirthDateTime } from "../../packages/astrology/src/vedic/rashi";
      `,
      resolveDir: root, loader: "ts",
    },
    bundle: true, write: false, platform: "browser", format: "esm", target: "es2022",
  });
  const bytes = outputFiles[0].contents;
  return { ...await import("data:text/javascript;base64," + Buffer.from(bytes).toString("base64") + "#" + ++bundleInstance),
    workerFingerprint: hashBytes(bytes) };
}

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
  const calls = [];
  const jobs = [];
  const operations = [];
  const turnDb = options.idempotency ? new (await import("node:sqlite")).DatabaseSync(":memory:") : null;
  if (turnDb) {
    for (const file of ["001_schema.sql", "006_ai_chat_turn.sql"]) {
      turnDb.exec(readFileSync(new URL("../migrations/" + file, import.meta.url), "utf8"));
    }
    for (const id of rooms.keys()) turnDb.prepare("INSERT INTO conversation (id) VALUES (?)").run(id);
  }
  const mirrorTurnMessage = (query, args, result) => {
    if (!query.includes("INSERT INTO message") || !result.changes) return;
    const assistant = query.includes("SELECT");
    history.push({ id: args[0], conversation_id: args[1], sender_id: args[2], content: args[3],
      type: assistant ? args[4] : "text", created_at: args[assistant ? 5 : 4] });
  };
  const model = options.model ?? fixtureModel;
  const binding = options.binding ?? (async (_model, _opts, index) => {
    const wire = options.wires?.[index] ?? frame(mockReply) + end;
    return new Response(wire).body;
  });
  const env = {
    ENVIRONMENT: options.environment ?? "development",
    AI_TRAINING_MODE: options.training?.mode,
    AI_TRAINING_BUNDLE_JSON: options.training?.json,
    AI_TRAINING_BUNDLE_PIN: options.training?.pin,
    SUPABASE_URL: project,
    SUPABASE_JWT_SECRET: secret,
    CF_AI_MODEL: model,
    AI_CHAT_COMMUNICATION_VERSION: options.communicationVersion,
    AI_CHAT_DOMAIN_VERSION: options.domainVersion,
    AI_CHAT_MEMORY_VERSION: options.memoryVersion,
    AI_CHAT_PERSONA_PILOT_VERSION: options.pilot === true ? "9d1-v1" : options.pilotVersion,
    AI_CHAT_APPROVED_PROVIDERS: options.approval ?? "cfBinding:" + model,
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
              const result = statement.run(...args);
              mirrorTurnMessage(query, args, result);
              return { meta: { changes: Number(result.changes) } };
            },
          }) };
        }
        return { bind: (...args) => ({
          async first() {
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
            if (query.includes("FROM seeker_profile")) {
              operations.push("profile");
              assert.equal(args[0], owner);
              return options.profile ?? null;
            }
            assert.fail("Unknown fixture read");
          },
          async all() {
            assert.match(query, /FROM message/);
            operations.push("history");
            if (options.historyFailure) throw new Error("Synthetic history failure");
            return { results: history.filter(({ conversation_id }) => conversation_id === args[0])
              .slice().reverse().slice(0, args[1]) };
          },
          async run() {
            if (query.includes("INSERT INTO seeker_profile")) {
              assert.equal(args[0], owner);
              operations.push("profile-save");
              const fields = ["user_id", "name", "dob", "tob", "pob", "latitude", "longitude", "timezone", "gender", "concern"];
              const profile = options.profile ??= { chart_summary: null, chart_key: null };
              fields.forEach((field, index) => { profile[field] = args[index] ?? profile[field] ?? null; });
              profile.updated_at = new Date().toISOString();
              return { meta: { changes: 1 } };
            } else if (query.includes("UPDATE seeker_profile SET chart_summary = NULL")) {
              assert.deepEqual(args, [owner, options.profile?.chart_key]);
              options.profile.chart_key = null;
              options.profile.chart_summary = null;
              return { meta: { changes: 1 } };
            } else if (query.includes("UPDATE seeker_profile SET chart_summary = ?")) {
              const row = options.profile;
              assert.deepEqual(args.slice(2), [owner, row.dob, row.tob, row.pob, row.latitude, row.longitude, row.timezone]);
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
    calls, history, published, operations, roomFor,
    setTrainingBundle(json, pin) {
      env.AI_TRAINING_BUNDLE_JSON = json;
      env.AI_TRAINING_BUNDLE_PIN = pin;
    },
    requestChat(id, content, { who = "owner", room = roomFor(id), opener = false, turnId } = {}) {
      return request("/api/chat/ai/" + id, { conversationId: room, content, opener, turnId }, who);
    },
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
      assert.equal(committed?.content.replace(/^<!--tarot:.*?-->\n/, ""), delta);
      assert.equal(published.find(({ event }) => event.message?.id === done.message.id)?.event.message.content, delta);
      return { status: 200, text: delta, source: done.provider, suggestions: done.suggestions ?? [], events };
    },
    deleteRoom: (id, who = "owner") => request("/api/conversations/" + roomFor(id), undefined, who, "DELETE"),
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
