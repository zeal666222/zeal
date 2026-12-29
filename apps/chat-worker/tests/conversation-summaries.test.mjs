import assert from "node:assert/strict";
import test from "node:test";
import {
  generateConversationSummary,
  getConversationSummary,
} from "../src/conversation-summaries.ts";

function makeEnv() {
  const conversations = new Map([
    ["ai-11111111-1111-1111-1111-111111111111", { id: "ai-11111111-1111-1111-1111-111111111111", user_id: "user-a" }],
    ["ai-22222222-2222-2222-2222-222222222222", { id: "ai-22222222-2222-2222-2222-222222222222", user_id: "user-b" }],
  ]);
  const messages = [
    { conversation_id: "ai-11111111-1111-1111-1111-111111111111", sender_id: "user-a", content: "Career change question", created_at: "2026-01-01T00:00:01Z", deleted_at: null },
    { conversation_id: "ai-11111111-1111-1111-1111-111111111111", sender_id: "ai-ananya", content: "Saturn supports steady growth.", created_at: "2026-01-01T00:00:02Z", deleted_at: null },
    { conversation_id: "ai-11111111-1111-1111-1111-111111111111", sender_id: "user-a", content: "Deleted secret", created_at: "2026-01-01T00:00:03Z", deleted_at: "2026-01-01T00:00:04Z" },
  ];
  const summaries = new Map();

  const DB = {
    prepare(sql) {
      let args = [];
      return {
        bind(...b) { args = b; return this; },
        async first() {
          if (sql.includes("FROM conversation WHERE id = ?")) return conversations.get(args[0]) ?? null;
          if (sql.includes("FROM conversation_summary")) {
            const s = summaries.get(args[0]);
            return s && s.user_id === args[1] ? s : null;
          }
          return null;
        },
        async all() {
          if (sql.includes("FROM message")) {
            const cid = args[0];
            return { results: messages.filter((m) => m.conversation_id === cid && m.deleted_at === null) };
          }
          return { results: [] };
        },
        async run() {
          if (sql.startsWith("INSERT INTO conversation_summary")) {
            const [conversation_id, user_id, summary, message_count, version, created_at, updated_at] = args;
            summaries.set(conversation_id, { conversation_id, user_id, summary, message_count, version, created_at, updated_at });
            return { meta: { changes: 1 } };
          }
          return { meta: { changes: 0 } };
        },
      };
    },
  };
  return { env: { DB } };
}

test("conversation summary creation, regeneration, isolation, and deleted-message exclusion", async () => {
  const { env } = makeEnv();
  const cidA = "ai-11111111-1111-1111-1111-111111111111";
  const cidB = "ai-22222222-2222-2222-2222-222222222222";

  // Cross-user rejected
  assert.deepEqual(await generateConversationSummary(env, cidA, "user-b"), { ok: false, code: "not_found" });
  // Insufficient messages rejected
  assert.deepEqual(await generateConversationSummary(env, cidB, "user-b"), { ok: false, code: "insufficient_messages" });

  // Generate v1 for User A
  const v1 = await generateConversationSummary(env, cidA, "user-a");
  assert.equal(v1.ok, true);
  if (v1.ok) {
    assert.equal(v1.summary.version, 1);
    assert.match(v1.summary.summary, /Career change question/);
    assert.doesNotMatch(v1.summary.summary, /Deleted secret/);
  }

  // Regenerate increments version
  const v2 = await generateConversationSummary(env, cidA, "user-a");
  assert.equal(v2.ok, true);
  if (v2.ok) assert.equal(v2.summary.version, 2);

  // User B cannot retrieve User A's summary
  assert.equal(await getConversationSummary(env, cidA, "user-b"), null);
  assert.equal((await getConversationSummary(env, cidA, "user-a"))?.version, 2);
});
