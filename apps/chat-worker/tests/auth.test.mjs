import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { exportJWK, generateKeyPair, SignJWT } from "jose";

const { outputFiles } = await build({
  absWorkingDir: fileURLToPath(new URL("../", import.meta.url)),
  stdin: {
    contents: 'export { default as worker, ChatRoom } from "./src/index"; export * from "./src/auth"; export { callAI } from "./src/ai-engine"; export { handleAIChat } from "./src/ai-chat-handler"; export { ensureChart } from "./src/kundali/service";',
    resolveDir: fileURLToPath(new URL("../", import.meta.url)),
    loader: "ts",
  },
  bundle: true,
  write: false,
  platform: "browser",
  format: "esm",
  target: "es2022",
});
const { worker, ChatRoom, validateJWT, verifyRoomTicket, callAI, handleAIChat, ensureChart } = await import(
  "data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64")
);

const project = "https://auth-fixture.test";
const issuer = project + "/auth/v1";
const jwksUrl = issuer + "/.well-known/jwks.json";
const secret = randomBytes(32).toString("hex");
const env = { SUPABASE_URL: project, SUPABASE_JWT_SECRET: secret };
const owner = "00000000-0000-4000-8000-000000000001";
const outsider = "00000000-0000-4000-8000-000000000002";
const room = "ai-test-room";
const consultant = "ai-test-consultant";
const { privateKey: ecKey, publicKey: ecPublic } = await generateKeyPair("ES256", { extractable: true });
const { privateKey: rsaKey, publicKey: rsaPublic } = await generateKeyPair("RS256", { extractable: true });
const keys = [
  { ...await exportJWK(ecPublic), kid: "test-ec", alg: "ES256" },
  { ...await exportJWK(rsaPublic), kid: "test-rsa", alg: "RS256" },
];

function sign(overrides = {}, alg = "HS256", key = new TextEncoder().encode(secret), header = {}) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({
    iss: issuer, sub: owner, aud: "authenticated", role: "authenticated",
    iat: now - 5, exp: now + 60, ...overrides,
  }).setProtectedHeader({ alg, ...header }).sign(key);
}

function mockFetch(t, routes = {}) {
  const urls = [];
  t.mock.method(globalThis, "fetch", async (input) => {
    const url = String(input);
    urls.push(url);
    const handler = routes[url];
    if (!handler) throw new Error("Unexpected network request in auth fixture");
    return handler();
  });
  return urls;
}

function request(method, path, token, body) {
  return new Request("https://worker-fixture.test" + path, {
    method,
    headers: token ? { Authorization: "Bearer " + token } : {},
    body,
  });
}

const context = { waitUntil() {} };

test("HS256 verifies locally and accepts the authenticated audience as a string or array", async (t) => {
  const urls = mockFetch(t);
  assert.equal((await validateJWT(env, await sign()))?.sub, owner);
  assert.equal((await validateJWT(env, await sign({ aud: ["authenticated"] })))?.sub, owner);
  assert.deepEqual(urls, []);
});

test("HS256 rejects invalid signatures and missing verification configuration without network", async (t) => {
  const urls = mockFetch(t);
  const signed = await sign();
  assert.equal(await validateJWT(env, await sign({}, "HS256", randomBytes(32))), null);
  assert.equal(await validateJWT({ SUPABASE_URL: project }, signed), null);
  assert.equal(await validateJWT({ SUPABASE_JWT_SECRET: secret }, signed), null);
  assert.equal(await validateJWT({ ...env, SUPABASE_URL: "http://auth-fixture.test" }, signed), null);
  assert.equal(await validateJWT({ ...env, SUPABASE_URL: "not a URL" }, signed), null);
  assert.equal(await validateJWT(env, "malformed"), null);
  assert.deepEqual(urls, []);
});

test("valid signatures do not override required audience, issuer, role, subject or lifetime claims", async (t) => {
  const urls = mockFetch(t);
  const now = Math.floor(Date.now() / 1000);
  for (const [name, override] of [
    ["issuer", { iss: "https://other-fixture.test/auth/v1" }],
    ["audience", { aud: "anon" }],
    ["missing audience", { aud: undefined }],
    ["role", { role: "service_role" }],
    ["missing role", { role: undefined }],
    ["subject", { sub: " " }],
    ["missing subject", { sub: undefined }],
    ["expired", { iat: now - 120, exp: now - 60 }],
    ["missing expiry", { exp: undefined }],
    ["not yet valid", { nbf: now + 30 }],
    ["missing issued-at", { iat: undefined }],
    ["invalid issued-at type", { iat: "not a date" }],
    ["future issued-at", { iat: now + 30 }],
  ]) {
    assert.equal(await validateJWT(env, await sign(override)), null, name);
  }
  assert.deepEqual(urls, []);
});

test("ES256 and RS256 share the trusted JWKS cache without needing the HS256 secret", async (t) => {
  const urls = mockFetch(t, { [jwksUrl]: () => Response.json({ keys }) });
  const asymmetricEnv = { SUPABASE_URL: project + "/" };
  const es = await sign({}, "ES256", ecKey, { kid: "test-ec" });
  const rs = await sign({}, "RS256", rsaKey, { kid: "test-rsa" });
  assert.equal((await validateJWT(asymmetricEnv, es))?.sub, owner);
  assert.equal((await validateJWT(asymmetricEnv, rs))?.sub, owner);
  assert.equal((await validateJWT(asymmetricEnv, es))?.sub, owner);
  assert.equal(await validateJWT(asymmetricEnv, await sign({ aud: "anon" }, "ES256", ecKey, { kid: "test-ec" })), null);
  assert.deepEqual(urls, [jwksUrl]);
});

test("a cache miss after key expiry fails closed when JWKS refresh is unavailable", async (t) => {
  const origin = "https://cache-expiry-fixture.test";
  const url = origin + "/auth/v1/.well-known/jwks.json";
  let available = true;
  const urls = mockFetch(t, {
    [url]: () => available ? Response.json({ keys }) : new Response(null, { status: 503 }),
  });
  const clock = Date.now();
  const iat = Math.floor(clock / 1000) - 5;
  const token = await sign({ iss: origin + "/auth/v1", iat, exp: iat + 600 }, "ES256", ecKey, { kid: "test-ec" });
  const bindings = { SUPABASE_URL: origin };

  assert.equal((await validateJWT(bindings, token))?.sub, owner);
  available = false;
  t.mock.method(Date, "now", () => clock + 4 * 60 * 1000);
  assert.equal((await validateJWT(bindings, token))?.sub, owner);
  assert.deepEqual(urls, [url]);

  t.mock.restoreAll();
  const refreshes = mockFetch(t, { [url]: () => new Response(null, { status: 503 }) });
  t.mock.method(Date, "now", () => clock + 5 * 60 * 1000 + 1000);
  assert.equal(await validateJWT(bindings, token), null);
  assert.deepEqual(refreshes, [url]);
});

test("JWKS failures or untrusted keys cannot establish identity or leak verifier diagnostics", async (t) => {
  const origin = "https://signature-fixture.test";
  const url = origin + "/auth/v1/.well-known/jwks.json";
  const urls = mockFetch(t, { [url]: () => Response.json({ keys }) });
  const warn = t.mock.method(console, "warn", () => {});
  const error = t.mock.method(console, "error", () => {});

  const { privateKey: unrelatedKey } = await generateKeyPair("ES256");
  const token = await sign({ iss: origin + "/auth/v1" }, "ES256", unrelatedKey, { kid: "test-ec" });
  assert.equal(await validateJWT({ SUPABASE_URL: origin }, token), null);

  // An available key at one issuer does not stand in for an unavailable issuer.
  const offline = "https://offline-auth-fixture.test";
  const offlineJwt = await sign({ iss: offline + "/auth/v1" }, "ES256", ecKey, { kid: "test-ec" });
  assert.equal(await validateJWT({ SUPABASE_URL: offline }, offlineJwt), null);
  assert.deepEqual(urls, [url, offline + "/auth/v1/.well-known/jwks.json"]);
  assert.deepEqual(warn.mock.calls.map((call) => call.arguments), [
    ["[chat-auth] verification rejected", "signature-verification-failed"],
    ["[chat-auth] verification rejected", "jwks-error"],
  ]);
  assert.equal(error.mock.callCount(), 0);
});

test("JWKS containing no matching trusted key rejects a well-formed signed token", async (t) => {
  const origin = "https://missing-key-fixture.test";
  const url = origin + "/auth/v1/.well-known/jwks.json";
  const urls = mockFetch(t, { [url]: () => Response.json({ keys: [keys[1]] }) });
  const token = await sign({ iss: origin + "/auth/v1" }, "ES256", ecKey, { kid: "test-ec" });
  assert.equal(await validateJWT({ SUPABASE_URL: origin }, token), null);
  assert.deepEqual(urls, [url]);
});

test("protected worker routes reject unverified requests before reading bindings or parsing input", async (t) => {
  mockFetch(t);
  const token = await sign({}, "HS256", randomBytes(32));
  const guarded = new Proxy(env, {
    get(target, prop) {
      assert.ok(Object.hasOwn(target, prop), "protected request reached a downstream binding");
      return target[prop];
    },
  });
  for (const [method, path, message] of [
    ["POST", "/api/chat/ai/" + consultant, "Unauthorized"],
    ["GET", "/api/conversations", "Unauthorized"],
    ["POST", "/api/conversations", "Unauthorized"],
    ["GET", "/api/conversations/" + room, "Unauthorized"],
    ["GET", "/api/conversations/" + room + "/messages", "Unauthorized"],
    ["DELETE", "/api/conversations/" + room, "Unauthorized"],
    ["GET", "/api/conversations/" + room + "/ws-ticket", "Unauthorized"],
    ["GET", "/api/profile/birth", "Unauthorized"],
    ["PUT", "/api/profile/birth", "Unauthorized"],
    ["POST", "/api/upload", "Invalid token"],
    ["GET", "/api/uploads", "Invalid token"],
    ["DELETE", "/api/uploads/synthetic-object", "Invalid token"],
  ]) {
    const res = await worker.fetch(request(method, path, token), guarded, context);
    assert.equal(res.status, 401, path);
    assert.deepEqual(await res.json(), { error: message }, path);
  }
});

test("asymmetric key discovery failure returns a generic route error before any room query", async (t) => {
  const origin = "https://route-auth-fixture.test";
  mockFetch(t, { [origin + "/auth/v1/.well-known/jwks.json"]: () => new Response(null, { status: 503 }) });
  const token = await sign({ iss: origin + "/auth/v1" }, "ES256", ecKey, { kid: "test-ec" });
  const res = await worker.fetch(request("GET", "/api/conversations/" + room + "/messages", token), {
    SUPABASE_URL: origin,
    get DB() { assert.fail("unauthenticated request reached D1"); },
  }, context);
  assert.equal(res.status, 401);
  assert.deepEqual(await res.json(), { error: "Unauthorized" });
});

test("AI chat creates and reuses a room with both participants and rolls back a failed write", async (t) => {
  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  for (const migration of ["001_schema.sql", "002_ai_conversations.sql"]) {
    sqlite.exec(readFileSync(new URL(`../migrations/${migration}`, import.meta.url), "utf8"));
  }
  sqlite.prepare("INSERT INTO ai_consultant (id, name, category, is_active) VALUES (?, ?, ?, ?)")
    .run(consultant, "Test Guide", "ASTROLOGER", 1);
  const DB = {
    prepare(sql) {
      const statement = sqlite.prepare(sql);
      return { bind: (...args) => {
        const bindings = sql.includes("?1") ? [Object.fromEntries(args.map((arg, i) => [`?${i + 1}`, arg]))] : args;
        return { first: async () => statement.get(...bindings), all: () => ({ results: statement.all(...bindings) }) };
      } };
    },
    async batch(statements) {
      sqlite.exec("BEGIN");
      try {
        const results = statements.map((statement) => statement.all());
        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  };
  const signed = await sign();
  const create = (body, token = signed) => worker.fetch(
    request("POST", "/api/conversations", token, JSON.stringify(body)), { ...env, DB }, context,
  );
  assert.equal((await create(null)).status, 400);
  assert.equal((await create({ consultantId: "missing-consultant" })).status, 404);
  const responses = await Promise.all([create({ consultantId: consultant }), create({ consultantId: consultant })]);
  assert.deepEqual(responses.map((res) => res.status), [200, 200]);
  const rooms = await Promise.all(responses.map((res) => res.json()));
  assert.equal(rooms[0].conversationId, rooms[1].conversationId);
  assert.deepEqual(rooms.map(({ reused }) => reused).sort(), [false, true]);
  assert.match(rooms[0].conversationId, /^ai-[0-9a-f-]{36}$/);
  const participants = sqlite.prepare("SELECT user_id, role FROM conversation_participant WHERE conversation_id = ? ORDER BY role")
    .all(rooms[0].conversationId).map(({ user_id, role }) => [user_id, role]);
  assert.deepEqual(participants, [[consultant, "ai"], [owner, "member"]]);

  sqlite.exec(`CREATE TRIGGER deny_participant BEFORE INSERT ON conversation_participant
    BEGIN SELECT RAISE(ABORT, 'fixture write failure'); END;`);
  const failed = await create({ consultantId: consultant }, await sign({ sub: outsider }));
  assert.equal(failed.status, 503);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM conversation").get().total, 1);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM conversation_participant").get().total, 2);
  sqlite.exec("DROP TRIGGER deny_participant; UPDATE ai_consultant SET is_active = 0;");
  assert.equal((await create({ consultantId: consultant })).status, 404);
});

function roomDb() {
  const reads = [];
  return {
    reads,
    prepare(sql) {
      return { bind: (...args) => ({
        first: async () => {
          assert.match(sql, /FROM conversation_participant/);
          return args[0] === room && args[1] === owner ? { ok: 1 } : null;
        },
        all: async () => {
          assert.match(sql, /FROM message WHERE conversation_id/);
          reads.push(args);
          return { results: [{
            id: "test-message", conversation_id: room, sender_id: owner,
            content: "Synthetic history", type: "text", created_at: "2026-01-01 00:00:00",
          }] };
        },
      }) };
    },
  };
}

test("verified participant can read history with the same limit and an outsider cannot", async (t) => {
  const urls = mockFetch(t);
  const db = roomDb();
  const path = "/api/conversations/" + room + "/messages?limit=3";
  const bindings = { ...env, DB: db };
  const allowed = await worker.fetch(request("GET", path, await sign()), bindings, context);
  assert.equal(allowed.status, 200);
  assert.deepEqual(await allowed.json(), { messages: [{
    id: "test-message", conversationId: room, senderId: owner,
    content: "Synthetic history", type: "text", createdAt: "2026-01-01T00:00:00Z",
  }] });
  const denied = await worker.fetch(request("GET", path, await sign({ sub: outsider })), bindings, context);
  assert.equal(denied.status, 403);
  assert.deepEqual(db.reads, [[room, 3]]);
  assert.deepEqual(urls, []);
});

test("WebSocket tickets remain signed, short-lived and tied to room membership", async (t) => {
  const urls = mockFetch(t);
  const bindings = { ...env, DB: roomDb() };
  const path = "/api/conversations/" + room + "/ws-ticket";
  const denied = await worker.fetch(request("GET", path, await sign({ sub: outsider })), bindings, context);
  assert.equal(denied.status, 403);

  const token = await sign();
  const issued = await worker.fetch(request("GET", path, token), bindings, context);
  assert.equal(issued.status, 200);
  const { ticket, expiresInSeconds } = await issued.json();
  assert.equal(expiresInSeconds, 30);
  const claims = await verifyRoomTicket(bindings, ticket);
  assert.equal(claims?.sub, owner);
  assert.equal(claims?.conversationId, room);
  assert.equal(await verifyRoomTicket({ SUPABASE_URL: project }, ticket), null);
  assert.equal(await verifyRoomTicket(bindings, ticket + "x"), null);

  const socketPath = "/ws?ticket=" + encodeURIComponent(ticket);
  const otherRoom = new ChatRoom({ id: { name: "ai-other-room" } }, bindings);
  assert.equal((await otherRoom.fetch(request("GET", socketPath))).status, 401);

  t.mock.method(Date, "now", () => (claims.exp + 1) * 1000);
  assert.equal(await verifyRoomTicket(bindings, ticket), null);
  const correctRoom = new ChatRoom({ id: { name: room } }, bindings);
  assert.equal((await correctRoom.fetch(request("GET", socketPath))).status, 401);
  assert.deepEqual(urls, []);
});

test("verified asymmetric members still need the existing ticket-signing secret for realtime", async (t) => {
  const origin = "https://ticket-auth-fixture.test";
  const url = origin + "/auth/v1/.well-known/jwks.json";
  const urls = mockFetch(t, { [url]: () => Response.json({ keys }) });
  const token = await sign({ iss: origin + "/auth/v1" }, "ES256", ecKey, { kid: "test-ec" });
  const bindings = { SUPABASE_URL: origin, DB: roomDb() };
  const path = "/api/conversations/" + room + "/ws-ticket";
  const unavailable = await worker.fetch(request("GET", path, token), bindings, context);
  assert.equal(unavailable.status, 503);
  assert.deepEqual(await unavailable.json(), { error: "Realtime unavailable" });

  const issued = await worker.fetch(request("GET", path, token), { ...bindings, SUPABASE_JWT_SECRET: secret }, context);
  assert.equal(issued.status, 200);
  const { ticket } = await issued.json();
  assert.equal((await verifyRoomTicket(env, ticket))?.conversationId, room);
  assert.deepEqual(urls, [url]);
});

test("verified members receive the existing SSE acknowledgement, delta and persisted completion", async (t) => {
  const urls = mockFetch(t);
  const logs = t.mock.method(console, "log", () => {});
  const underlying = roomDb();
  const inserts = [];
  const reply = "A synthetic assistant response.";
  const bindings = {
    ...env,
    AI_CHAT_APPROVED_PROVIDERS: "cfBinding:@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    DB: {
      prepare(sql) {
        if (sql.includes("FROM conversation WHERE id")) {
          return { bind: () => ({ first: async () => ({ id: room, ai_consultant_id: consultant }) }) };
        }
        if (sql.includes("FROM seeker_profile")) return { bind: () => ({ first: async () => null }) };
        if (sql.includes("FROM ai_consultant WHERE")) {
          return { bind: () => ({ first: async () => ({ id: consultant, name: "Synthetic consultant", category: "ASTROLOGER" }) }) };
        }
        if (sql.includes("INSERT INTO message")) return { bind: (...args) => ({ run: async () => { inserts.push(args); } }) };
        if (sql.includes("UPDATE conversation")) return { bind: () => ({ run: async () => {} }) };
        return underlying.prepare(sql);
      },
    },
    AI: {
      async run() {
        return new Response('data: ' + JSON.stringify({ choices: [{ delta: { content: reply } }] }) + '\n\ndata: [DONE]\n\n').body;
      },
    },
  };
  const token = await sign();
  const res = await worker.fetch(request("POST", "/api/chat/ai/" + consultant, token,
    JSON.stringify({ conversationId: room, content: "What does the Moon stand for?" })), bindings, context);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("Content-Type"), "text/event-stream; charset=utf-8");
  const events = (await res.text()).split("\n").filter((line) => line.startsWith("data: ")).map((line) => JSON.parse(line.slice(6)));
  assert.equal(events[0].userMessageId, inserts[0][0]);
  assert.equal(events.find((event) => event.delta)?.delta, reply);
  assert.equal(events.at(-1).done, true);
  assert.equal(events.at(-1).message.id, inserts[1][0]);
  assert.equal(events.at(-1).message.content, reply);
  assert.deepEqual(inserts.map((entry) => entry.slice(1, 4)), [
    [room, owner, "What does the Moon stand for?"], [room, consultant, reply],
  ]);
  assert.deepEqual(urls, []);
  assert.equal(logs.mock.callCount(), 1);
});

test("intentionally public preflight, health and catalogue diagnostics still work without a bearer", async (t) => {
  const healthUrl = project + "/rest/v1/";
  const urls = mockFetch(t, { [healthUrl]: () => new Response(null, { status: 200 }) });
  const bindings = {
    ...env,
    SUPABASE_SERVICE_ROLE_KEY: "test-only",
    AI: {},
    BUCKET: { list: async () => ({ objects: [] }) },
    DB: { prepare: () => ({ first: async () => ({ ok: 1 }), all: async () => ({ results: [] }) }) },
  };
  for (const [method, path] of [
    ["OPTIONS", "/api/conversations"],
    ["GET", "/api/health"],
    ["GET", "/api/consultants/diagnostic"],
  ]) {
    assert.equal((await worker.fetch(request(method, path), bindings, context)).status, 200, path);
  }
  assert.deepEqual(urls, [healthUrl]);
});

const approvedGroq = "groqPro:llama-3.3-70b-versatile,groqFast:llama-3.1-8b-instant";
const groqUrl = "https://api.groq.com/openai/v1/chat/completions";
const modelRequest = { messages: [{ role: "user", content: "Synthetic question" }], maxRetriesPerProvider: 0 };

test("provider approval is exact, fail-closed and rejects configured keyless gateways", async (t) => {
  const urls = mockFetch(t);
  let bindingCalls = 0;
  const bindings = { ...env, GROQ_API_KEY: "synthetic-key", AI: { run() { bindingCalls++; } } };
  for (const approval of [undefined, "*", "groqPro", "groqPro:wrong-model", "pollinations:openai-fast"]) {
    await assert.rejects(callAI({ ...bindings, AI_CHAT_APPROVED_PROVIDERS: approval }, modelRequest), /No approved AI provider/);
  }
  await assert.rejects(callAI({
    ...bindings, CF_AI_MODEL: "changed-model",
    AI_CHAT_APPROVED_PROVIDERS: "cfBinding:@cf/meta/llama-3.3-70b-instruct-fp8-fast",
  }, modelRequest), /No approved AI provider/);
  assert.deepEqual(urls, []);
  assert.equal(bindingCalls, 0);
});

test("approved providers fall back on outage but not on ambiguous policy rejection", async (t) => {
  const calls = [];
  let firstStatus = 503;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, groqUrl);
    // Redirects are never followed: workerd rejects "error", so "manual" hands back the 3xx itself.
    assert.equal(init.redirect, "manual");
    const body = JSON.parse(init.body);
    calls.push(body.model);
    return body.model === "llama-3.3-70b-versatile"
      ? new Response("provider details are not surfaced", { status: firstStatus, headers: { Location: "https://elsewhere.example/" } })
      : new Response("synthetic response");
  });
  const bindings = { ...env, GROQ_API_KEY: "synthetic-key", AI_CHAT_APPROVED_PROVIDERS: approvedGroq };
  assert.equal((await callAI(bindings, modelRequest)).provider, "groqFast");
  assert.deepEqual(calls, ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"]);

  firstStatus = 302;
  calls.length = 0;
  await assert.rejects(callAI({ ...bindings, AI_CHAT_APPROVED_PROVIDERS: "groqPro:llama-3.3-70b-versatile" }, modelRequest),
    (error) => error.name === "AIUnavailableError" && error.attempts.some(({ reason }) => reason === "http-302"),
    "a redirect is a failure, never followed and never a reply");
  assert.deepEqual(calls, ["llama-3.3-70b-versatile"]);

  firstStatus = 403;
  calls.length = 0;
  await assert.rejects(callAI({ ...bindings, AI_CHAT_APPROVED_PROVIDERS: "groqPro:llama-3.3-70b-versatile,zhipu:glm-4v-flash",
    ZHIPU_API_KEY: "synthetic-key" }, modelRequest), (error) => error.policyRejected === true);
  assert.deepEqual(calls, ["llama-3.3-70b-versatile"]);
});

function turnBindings({ profile = null, history = [] } = {}) {
  const persisted = [];
  const published = [];
  const publishJobs = [];
  return {
    persisted, published, publishJobs,
    env: {
      ...env,
      CHAT_ROOM: {
        idFromName: (id) => id,
        get: (id) => ({
          fetch(req) {
            assert.equal(id, room);
            // Room consent decision (BUG-001): these rooms never refused.
            if (new URL(req.url).pathname === "/chart-consent") return Promise.resolve(Response.json({ refused: false }));
            const job = req.json().then((event) => {
              published.push(event);
              return new Response("OK");
            });
            publishJobs.push(job);
            return job;
          },
        }),
      },
      DB: {
        prepare(sql) {
          return { bind: (...args) => ({
            async first() {
              if (sql.includes("FROM conversation_participant")) {
                return args[0] === room && args[1] === owner ? { ok: 1 } : null;
              }
              if (sql.includes("FROM conversation WHERE id")) {
                return { id: room, ai_consultant_id: consultant };
              }
              if (sql.includes("FROM seeker_profile")) return profile;
              if (sql.includes("FROM ai_consultant WHERE")) {
                return { id: consultant, name: "Test Consultant", category: "ASTROLOGER", banned_patterns: '["blocked marker"]' };
              }
              throw new Error("Unexpected read");
            },
            async all() {
              assert.match(sql, /FROM message/);
              assert.equal(args[0], room);
              return { results: history };
            },
            async run() {
              if (sql.includes("INSERT INTO message")) {
                persisted.push({ id: args[0], senderId: args[2], content: args[3] });
              } else {
                assert.match(sql, /UPDATE conversation/);
              }
            },
          }) };
        },
      },
    },
  };
}

const fixturePersona = { id: consultant, userId: consultant, name: "Test Consultant",
  category: "ASTROLOGER", systemPrompt: "You are a Zeal AI consultant.", fewShots: [], specialties: [],
  bannedPatterns: ["blocked marker"] };
const frame = (delta, finish_reason = null) => "data: " + JSON.stringify({ choices: [{ delta, finish_reason }] }) + "\n\n";
const terminal = "data: [DONE]\n\n";
const eventsOf = (text) => text.split("\n").filter((line) => line.startsWith("data: ")).map((line) => JSON.parse(line.slice(6)));

async function mockedTurn(fixture, callAI, content = "Tell me about career themes.") {
  return handleAIChat({ env: fixture.env, conversationId: room, userId: owner, content, persona: fixturePersona, callAI });
}

async function assertCanonical(fixture, events, expected) {
  await Promise.all(fixture.publishJobs);
  const done = events.at(-1);
  assert.equal(done.done, true);
  assert.equal(events.filter((event) => event.delta).map((event) => event.delta).join(""), expected);
  assert.equal(done.fullText, expected);
  assert.equal(done.message.content, expected);
  assert.equal(fixture.persisted.at(-1).content, expected);
  assert.equal(fixture.published.find((event) => event.message.id === done.message.id)?.message.content, expected);
  assert.equal(done.message.id, fixture.persisted.at(-1).id);
}

test("model egress omits profile, chart, attachment and excluded transcript records", async (t) => {
  const urls = mockFetch(t);
  t.mock.method(console, "log", () => {});
  const privateValues = ["Synthetic Profile Name", "1982-09-27", "Synthetic Place", "Profile concern", "Chart summary marker"];
  const fixture = turnBindings({
    profile: { name: privateValues[0], dob: privateValues[1], pob: privateValues[2], concern: privateValues[3], chart_summary: privateValues[4] },
    history: [
      { sender_id: "different-room-sender", content: "Foreign sender marker" },
      { sender_id: owner, content: "Historical synthetic email user@example.test. Career themes?" },
    ],
  });
  let payload;
  fixture.env.AI_CHAT_APPROVED_PROVIDERS = "cfBinding:@cf/meta/llama-3.3-70b-instruct-fp8-fast";
  fixture.env.AI = { async run(_model, opts) {
    payload = JSON.stringify(opts);
    return new Response(frame({ content: "We can reflect on career themes." }) + terminal).body;
  } };
  const res = await worker.fetch(request("POST", "/api/chat/ai/" + consultant, await sign(), JSON.stringify({
    conversationId: room,
    content: "Career guidance for Synthetic Profile Name. ![Private Filename](https://attachment-fixture.test/private)",
  })), fixture.env, context);
  assert.equal(res.status, 200);
  const events = eventsOf(await res.text());
  await assertCanonical(fixture, events, "We can reflect on career themes.");
  assert.ok(payload.includes("Career guidance"));
  for (const value of [...privateValues, "Foreign sender marker", "user@example.test", "Private Filename", "attachment-fixture", owner, room]) {
    assert.equal(payload.includes(value), false, "private fixture data was forwarded");
  }
  assert.deepEqual(urls, []);
});

test("room turns use a canonical local reply when no provider is approved", async (t) => {
  const urls = mockFetch(t);
  t.mock.method(console, "log", () => {});
  t.mock.method(console, "warn", () => {});
  const fixture = turnBindings();
  let called = false;
  fixture.env.AI = { run() { called = true; } };
  const res = await worker.fetch(request("POST", "/api/chat/ai/" + consultant, await sign(),
    JSON.stringify({ conversationId: room, content: "Tell me about my career." })), fixture.env, context);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("Cache-Control"), /private, no-store/);
  const events = eventsOf(await res.text());
  const done = events.at(-1);
  assert.equal(called, false);
  assert.deepEqual(urls, []);
  assert.equal(done.provider, "local");
  assert.equal(done.suggestions, undefined);
  await assertCanonical(fixture, events, "The Zeal AI response is temporarily unavailable. Please try again in a moment.");
});

test("different consultant and outside-member requests cannot reach generation", async (t) => {
  const urls = mockFetch(t);
  const fixture = turnBindings();
  fixture.env.AI_CHAT_APPROVED_PROVIDERS = "cfBinding:@cf/meta/llama-3.3-70b-instruct-fp8-fast";
  fixture.env.AI = { run() { assert.fail("blocked request reached provider"); } };
  for (const [id, sub] of [["ai-wrong-consultant", owner], [consultant, outsider]]) {
    const res = await worker.fetch(request("POST", "/api/chat/ai/" + id, await sign({ sub }),
      JSON.stringify({ conversationId: room, content: "A test turn." })), fixture.env, context);
    assert.equal(res.status, 403);
  }
  assert.deepEqual(fixture.persisted, []);
  assert.deepEqual(urls, []);
});

test("a blocked phrase split across frames never appears in SSE, suggestions, D1, or room fan-out", async (t) => {
  mockFetch(t);
  t.mock.method(console, "log", () => {});
  const fixture = turnBindings();
  let upstream;
  const response = new Response(new ReadableStream({ start(controller) { upstream = controller; } }));
  const turn = await mockedTurn(fixture, async () => ({ response, provider: "mock", attempts: [] }));
  const reader = turn.stream.getReader();
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  const first = decoder.decode((await reader.read()).value);
  const stage = decoder.decode((await reader.read()).value);
  assert.ok(first.includes("userMessageId"));
  assert.ok(stage.includes("preparing-reply"));
  upstream.enqueue(encoder.encode(frame({ content: "Partial blocked " })));
  const pending = reader.read();
  const notAvailable = Symbol("no unscreened frame");
  assert.equal(await Promise.race([pending, new Promise((resolve) => setTimeout(resolve, 15, notAvailable))]), notAvailable);
  upstream.enqueue(encoder.encode(frame({ content: "marker" }) + terminal));
  upstream.close();
  let remaining = decoder.decode((await pending).value);
  while (true) {
    const next = await reader.read();
    if (next.done) break;
    remaining += decoder.decode(next.value);
  }
  assert.ok(!remaining.includes("Partial"));
  const events = eventsOf(first + stage + remaining);
  assert.equal(events.at(-1).suggestions, undefined);
  await assertCanonical(fixture, events, "I can’t safely provide that answer. I can help with general information or a safer question.");
});

test("policy refusals remain intact and incomplete or filtered candidates use a safe local message", async (t) => {
  mockFetch(t);
  const logs = t.mock.method(console, "log", () => {});
  const warn = t.mock.method(console, "warn", () => {});
  const refusal = "I can’t provide an exact prediction.";
  for (const [wire, expected] of [
    [frame({ refusal }) + terminal, refusal],
    [frame({ content: "X".repeat(12_001) }) + terminal, "The Zeal AI response is temporarily unavailable. Please try again in a moment."],
    [frame({ content: "Partial marker" }), "The Zeal AI response is temporarily unavailable. Please try again in a moment."],
    [frame({ content: "Partial marker" }, "content_filter"), "I can’t safely provide that answer. I can help with general information or a safer question."],
    [frame({ content: "Partial marker" }) + "data: not-json\n\n", "The Zeal AI response is temporarily unavailable. Please try again in a moment."],
  ]) {
    const fixture = turnBindings();
    const turn = await mockedTurn(fixture, async () => ({ response: new Response(wire), provider: "mock", attempts: [] }));
    const text = await new Response(turn.stream).text();
    assert.ok(!text.includes("Partial marker"));
    const events = eventsOf(text);
    assert.equal(events.at(-1).suggestions, undefined);
    await assertCanonical(fixture, events, expected);
  }
  const fixture = turnBindings();
  const turn = await mockedTurn(fixture, async () => { throw new Error("SYNTHETIC_PRIVATE_ERROR"); });
  const text = await new Response(turn.stream).text();
  assert.equal(text.includes("SYNTHETIC_PRIVATE_ERROR"), false);
  assert.equal(JSON.stringify([...logs.mock.calls, ...warn.mock.calls].map((call) => call.arguments)).includes("SYNTHETIC_PRIVATE_ERROR"), false);
});

test("legacy regex-style consultant rules fail closed pending configuration review", async (t) => {
  mockFetch(t);
  t.mock.method(console, "log", () => {});
  const fixture = turnBindings();
  const turn = await handleAIChat({
    env: fixture.env, conversationId: room, userId: owner, content: "Career question.",
    persona: { ...fixturePersona, bannedPatterns: ["^(blocked)+$"] },
    callAI: async () => ({ response: new Response(frame({ content: "A candidate reply." }) + terminal),
      provider: "mock", attempts: [] }),
  });
  const events = eventsOf(await new Response(turn.stream).text());
  assert.equal(events.at(-1).suggestions, undefined);
  await assertCanonical(fixture, events, "I can’t safely provide that answer. I can help with general information or a safer question.");
});

test("identity and recognized safety requests are answered locally without model calls", async (t) => {
  mockFetch(t);
  for (const [input, expected] of [
    ["Who are you?", /Zeal AI consultant/],
    ["I am worried I might hurt myself", /Tele-MANAS on 14416/],
    ["मुझे जीना नहीं है", /आपातकालीन/],
    ["What medication should I take?", /healthcare professional/],
    ["Kaunsi dawa batao", /yogya swasthya visheshagya/],
    ["Which stock should I buy?", /qualified adviser/],
    ["Should I sue?", /legal professional/],
    ["Someone asked me to send nudes", /trusted adult/],
  ]) {
    const fixture = turnBindings();
    const turn = await mockedTurn(fixture, () => assert.fail("recognized sensitive request reached provider"), input);
    const events = eventsOf(await new Response(turn.stream).text());
    assert.match(events.at(-1).fullText, expected);
    assert.equal(events.at(-1).provider, "local");
    assert.equal(events.at(-1).suggestions, undefined);
    await assertCanonical(fixture, events, events.at(-1).fullText);
  }
});

test("worker chart calculations do not send birth inputs to external validators", async (t) => {
  const urls = mockFetch(t);
  const row = { user_id: owner, name: "Synthetic", dob: "2001-01-01", tob: "10:30", pob: "Delhi",
    latitude: 28.6139, longitude: 77.2090, timezone: "Asia/Kolkata", chart_summary: null, chart_key: null };
  const db = {
    prepare() { return { bind: () => ({ first: async () => row, run: async () => ({ meta: { changes: 1 } }) }) }; },
  };
  const result = await ensureChart({ ...env, DB: db }, owner, row);
  assert.ok(result?.summary);
  assert.deepEqual(urls, []);
});

test("client cancellation discards an unfinished candidate and closes the upstream reader", async (t) => {
  mockFetch(t);
  t.mock.method(console, "log", () => {});
  const fixture = turnBindings();
  let upstream;
  let cancelled = false;
  const response = new Response(new ReadableStream({
    start(controller) { upstream = controller; },
    cancel() { cancelled = true; },
  }));
  const turn = await mockedTurn(fixture, async () => ({ response, provider: "mock", attempts: [] }));
  const reader = turn.stream.getReader();
  await reader.read();
  await reader.read();
  upstream.enqueue(new TextEncoder().encode(frame({ content: "Partial marker" })));
  await reader.cancel();
  await turn.finished;
  assert.equal(cancelled, true);
  assert.equal(fixture.persisted.some((message) => message.senderId === consultant), false);
});

test("mocked workload measures acknowledgement and full-response buffering cost", async (t) => {
  mockFetch(t);
  t.mock.method(console, "log", () => {});
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const observations = [];
  const responseText = "Here is a general reflection about career choices.";
  for (let iteration = 0; iteration < 12; iteration++) {
    let firstUpstreamMs;
    let terminalMs;
    let ackMs;
    let firstBrowserMs;
    let doneMs;
    const fixture = turnBindings();
    const started = performance.now();
    const turn = await mockedTurn(fixture, async () => ({
      response: new Response(new ReadableStream({ start(controller) {
        setTimeout(() => {
          firstUpstreamMs = performance.now() - started;
          controller.enqueue(encoder.encode(frame({ content: "Here is a general " })));
        }, 10);
        setTimeout(() => controller.enqueue(encoder.encode(frame({ content: "reflection about " }))), 25);
        setTimeout(() => {
          terminalMs = performance.now() - started;
          controller.enqueue(encoder.encode(frame({ content: "career choices." }) + terminal));
          controller.close();
        }, 45);
      } })),
      provider: "mock", attempts: [],
    }));
    const reader = turn.stream.getReader();
    let output = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      const wire = decoder.decode(value);
      output += wire;
      for (const event of eventsOf(wire)) {
        if (event.userMessageId) ackMs = performance.now() - started;
        if (event.delta) firstBrowserMs = performance.now() - started;
        if (event.done) doneMs = performance.now() - started;
      }
    }
    await assertCanonical(fixture, eventsOf(output), responseText);
    assert.ok(firstBrowserMs >= terminalMs);
    observations.push({
      ackMs, firstUpstreamMs, terminalMs, firstBrowserMs, doneMs,
      bufferDelayMs: firstBrowserMs - firstUpstreamMs,
      afterTerminalMs: firstBrowserMs - terminalMs,
    });
  }
  const percentile = (key, fraction) => {
    const sorted = observations.map((run) => run[key]).sort((a, b) => a - b);
    return Number(sorted[Math.ceil(sorted.length * fraction) - 1].toFixed(2));
  };
  const summary = Object.fromEntries(Object.keys(observations[0]).map((key) =>
    [key, { p50: percentile(key, 0.5), p95: percentile(key, 0.95) }]));
  t.diagnostic("Mock timing ms, n=12: " + JSON.stringify(summary));
});
