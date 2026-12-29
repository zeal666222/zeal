import assert from "node:assert/strict";
import test from "node:test";
import {
  deleteConversationMessage,
  editConversationMessage,
  restoreConversationMessage,
} from "../src/conversation-store.ts";

function makeFakeEnv() {
  const conversations = new Map([
    ["ai-11111111-1111-1111-1111-111111111111", { id: "ai-11111111-1111-1111-1111-111111111111", user_id: "user-a" }],
  ]);
  const messages = new Map([
    ["m-1", { id: "m-1", conversation_id: "ai-11111111-1111-1111-1111-111111111111", sender_id: "user-a", content: "Hello", deleted_at: null }],
    ["m-ai", { id: "m-ai", conversation_id: "ai-11111111-1111-1111-1111-111111111111", sender_id: "ai-ananya", content: "Hi", deleted_at: null }],
  ]);

  const DB = {
    prepare(sql) {
      let args = [];
      return {
        bind(...b) { args = b; return this; },
        async first() {
          if (sql.includes("FROM conversation WHERE id = ?")) return conversations.get(args[0]) ?? null;
          if (sql.includes("SELECT deleted_at FROM message WHERE id = ?")) {
            const m = messages.get(args[0]);
            return m && m.conversation_id === args[1] ? { deleted_at: m.deleted_at } : null;
          }
          return null;
        },
        async run() {
          if (sql.startsWith("UPDATE message SET deleted_at = ?")) {
            const [deletedAt, id, cid] = args;
            const m = messages.get(id);
            if (!m || m.conversation_id !== cid || m.deleted_at !== null) return { meta: { changes: 0 } };
            m.deleted_at = deletedAt;
            return { meta: { changes: 1 } };
          }
          if (sql.startsWith("UPDATE message SET deleted_at = NULL")) {
            const [id, cid] = args;
            const m = messages.get(id);
            if (!m || m.conversation_id !== cid || m.deleted_at === null) return { meta: { changes: 0 } };
            m.deleted_at = null;
            return { meta: { changes: 1 } };
          }
          if (sql.startsWith("UPDATE message SET content = ?")) {
            const [content, id, cid, senderId] = args;
            const m = messages.get(id);
            if (!m || m.conversation_id !== cid || m.sender_id !== senderId || m.deleted_at !== null) {
              return { meta: { changes: 0 } };
            }
            m.content = content;
            return { meta: { changes: 1 } };
          }
          return { meta: { changes: 0 } };
        },
      };
    },
  };
  return { env: { DB }, messages };
}

const CID = "ai-11111111-1111-1111-1111-111111111111";

test("editConversationMessage enforces ownership, sender, and length", async () => {
  const { env, messages } = makeFakeEnv();
  assert.deepEqual(await editConversationMessage(env, CID, "m-1", "user-b", "Hacked"), { found: false, updated: false });
  assert.deepEqual(await editConversationMessage(env, CID, "m-ai", "user-a", "Hacked AI"), { found: true, updated: false });
  assert.deepEqual(await editConversationMessage(env, CID, "m-1", "user-a", "   "), { found: true, updated: false });
  assert.deepEqual(await editConversationMessage(env, CID, "m-1", "user-a", "Updated"), { found: true, updated: true });
  assert.equal(messages.get("m-1").content, "Updated");
});

test("deleted message cannot be edited; ordinary restore enforces 30s; regeneration bypasses 30s", async () => {
  const { env, messages } = makeFakeEnv();
  assert.equal((await deleteConversationMessage(env, CID, "m-1", "user-b")).found, false);
  const del = await deleteConversationMessage(env, CID, "m-1", "user-a");
  assert.equal(del.deleted, true);

  assert.deepEqual(await editConversationMessage(env, CID, "m-1", "user-a", "Edit deleted"), { found: true, updated: false });

  // Simulate 60 seconds elapsed
  messages.get("m-1").deleted_at = new Date(Date.now() - 60_000).toISOString();
  assert.deepEqual(await restoreConversationMessage(env, CID, "m-1", "user-a", 30_000), { found: true, restored: false, expired: true });
  assert.deepEqual(await restoreConversationMessage(env, CID, "m-1", "user-b", Infinity), { found: false, restored: false });
  assert.deepEqual(await restoreConversationMessage(env, CID, "m-1", "user-a", Infinity), { found: true, restored: true });
  // Duplicate restore is safely rejected as no-op
  assert.deepEqual(await restoreConversationMessage(env, CID, "m-1", "user-a", Infinity), { found: true, restored: false });
});
