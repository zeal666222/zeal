import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { listConversations, searchConversations, updateConversationMeta } from "../src/conversation-store.ts";

test("AI archive persists in D1 SQL, includes empty rooms, and is owner scoped", async (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(`
    CREATE TABLE conversation (id TEXT PRIMARY KEY, user_id TEXT, ai_consultant_id TEXT,
      created_at TEXT, last_message_at TEXT, last_message_text TEXT);
    CREATE TABLE message (conversation_id TEXT, content TEXT, deleted_at TEXT);
    CREATE TABLE ai_consultant (id TEXT PRIMARY KEY, name TEXT, avatar TEXT, category TEXT);
    INSERT INTO conversation VALUES ('ai-empty', 'owner', 'bot', '2026-12-01', NULL, NULL),
      ('ai-messages', 'owner', 'bot', '2026-12-01', '2026-12-02', 'Preview'),
      ('ai-foreign', 'other', 'bot', '2026-12-01', NULL, NULL);
    INSERT INTO message VALUES ('ai-messages', 'Earlier phrase', NULL),
      ('ai-messages', 'Earlier phrase twice', NULL), ('ai-messages', 'Deleted phrase', '2026-12-02');
  `);
  db.exec(readFileSync(new URL("../migrations/016_conversation_management.sql", import.meta.url), "utf8"));
  const connect = () => ({ DB: { prepare(sql) {
    const statement = db.prepare(sql);
    return { bind(...args) {
      return {
        first: async () => statement.get(...args),
        all: async () => ({ results: statement.all(...args) }),
        run: async () => ({ meta: statement.run(...args) }),
      };
    } };
  } } });

  assert.deepEqual(await updateConversationMeta(connect(), "ai-empty", "other", { isArchived: true }),
    { found: false, updated: false });
  for (const id of ["ai-empty", "ai-messages"]) {
    assert.deepEqual(await updateConversationMeta(connect(), id, "owner", { isArchived: true }),
      { found: true, updated: true });
  }
  const rows = await listConversations(connect(), "owner");
  assert.deepEqual(rows.map(({ id, is_archived }) => [id, is_archived]), [["ai-messages", 1], ["ai-empty", 1]]);
  const archived = (q, pagination = {}) => searchConversations(connect(), "owner", { archived: true, q, ...pagination });
  assert.deepEqual((await archived("")).map(({ id }) => id), ["ai-messages", "ai-empty"]);
  assert.deepEqual((await archived("", { limit: 1, offset: 1 })).map(({ id }) => id), ["ai-empty"]);
  assert.deepEqual((await archived("Earlier phrase")).map(({ id }) => id), ["ai-messages"]);
  assert.equal((await archived("Deleted phrase")).length, 0);
  await updateConversationMeta(connect(), "ai-empty", "owner", { isArchived: false });
  assert.deepEqual((await archived("")).map(({ id }) => id), ["ai-messages"]);
  assert.equal((await listConversations(connect(), "owner")).find(({ id }) => id === "ai-empty").is_archived, 0);
  assert.equal(db.prepare("SELECT count(*) AS n FROM message").get().n, 3);
});
