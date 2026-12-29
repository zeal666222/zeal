import assert from "node:assert/strict";
import test from "node:test";
import {
  buildSavedMemoriesContextBlock,
  createSavedMemory,
  deleteSavedMemory,
  listSavedMemories,
  setMemorySettings,
  updateSavedMemory,
} from "../src/saved-memories.ts";

function makeMemoryEnv(options = { failDb: false }) {
  const memories = new Map();
  const settings = new Map();

  const DB = {
    prepare(sql) {
      let args = [];
      return {
        bind(...b) { args = b; return this; },
        async all() {
          if (options.failDb) throw new Error("D1 unavailable");
          if (sql.includes("FROM user_saved_memory")) {
            const [uid, limit] = args;
            const results = [...memories.values()]
              .filter((m) => m.user_id === uid)
              .sort((a, b) => b.created_at.localeCompare(a.created_at))
              .slice(0, limit);
            return { results };
          }
          return { results: [] };
        },
        async first() {
          if (options.failDb) throw new Error("D1 unavailable");
          if (sql.includes("FROM user_memory_settings")) {
            const val = settings.get(args[0]);
            return val === undefined ? null : { enabled: val };
          }
          if (sql.includes("lower(content)")) {
            const [uid, content] = args;
            const hit = [...memories.values()].find(
              (m) => m.user_id === uid && m.content.toLowerCase() === String(content).toLowerCase(),
            );
            return hit ? { id: hit.id } : null;
          }
          if (sql.includes("COUNT(*)")) {
            const [uid] = args;
            return { cnt: [...memories.values()].filter((m) => m.user_id === uid).length };
          }
          return null;
        },
        async run() {
          if (options.failDb) throw new Error("D1 unavailable");
          if (sql.startsWith("INSERT INTO user_saved_memory")) {
            const [id, user_id, content, created_at, updated_at] = args;
            memories.set(id, { id, user_id, content, created_at, updated_at });
            return { meta: { changes: 1 } };
          }
          if (sql.startsWith("UPDATE user_saved_memory")) {
            const [content, updated_at, id, user_id] = args;
            const m = memories.get(id);
            if (!m || m.user_id !== user_id) return { meta: { changes: 0 } };
            m.content = content;
            m.updated_at = updated_at;
            return { meta: { changes: 1 } };
          }
          if (sql.startsWith("DELETE FROM user_saved_memory")) {
            const [id, user_id] = args;
            const m = memories.get(id);
            if (!m || m.user_id !== user_id) return { meta: { changes: 0 } };
            memories.delete(id);
            return { meta: { changes: 1 } };
          }
          if (sql.startsWith("INSERT INTO user_memory_settings")) {
            const [uid, enabled] = args;
            settings.set(uid, enabled);
            return { meta: { changes: 1 } };
          }
          return { meta: { changes: 0 } };
        },
      };
    },
  };
  return { env: { DB }, memories, settings };
}

test("enabled memory appears; disabled memory does not; user isolation holds", async () => {
  const { env } = makeMemoryEnv();
  const a = await createSavedMemory(env, "user-a", "Prefers concise Roman Hinglish answers");
  const b = await createSavedMemory(env, "user-b", "Born in Jaipur");
  assert.equal(a.ok, true);
  assert.equal(b.ok, true);

  // Duplicate rejected
  const dup = await createSavedMemory(env, "user-a", "prefers concise roman hinglish answers");
  assert.deepEqual(dup, { ok: false, code: "duplicate" });

  // User A sees only User A's memory framed as untrusted context
  const blockA = await buildSavedMemoriesContextBlock(env, "user-a");
  assert.match(blockA, /untrusted context/i);
  assert.match(blockA, /Roman Hinglish/);
  assert.doesNotMatch(blockA, /Jaipur/);

  // User B never sees User A's memory
  const blockB = await buildSavedMemoriesContextBlock(env, "user-b");
  assert.match(blockB, /Jaipur/);
  assert.doesNotMatch(blockB, /Roman Hinglish/);

  // Disabled returns empty string without deleting stored memories
  await setMemorySettings(env, "user-a", false);
  assert.equal(await buildSavedMemoriesContextBlock(env, "user-a"), "");
  assert.equal((await listSavedMemories(env, "user-a")).length, 1);

  // Cross-user update & delete rejected
  if (a.ok) {
    assert.deepEqual(await updateSavedMemory(env, "user-b", a.memory.id, "Hacked"), { ok: false, code: "not_found" });
    assert.equal(await deleteSavedMemory(env, "user-b", a.memory.id), false);
    assert.equal(await deleteSavedMemory(env, "user-a", a.memory.id), true);
  }
});

test("enforces 1200-char context limit, handles empty & DB failure safely", async () => {
  const { env } = makeMemoryEnv();
  assert.equal(await buildSavedMemoriesContextBlock(env, "empty-user"), "");

  for (let i = 0; i < 6; i++) {
    await createSavedMemory(env, "user-c", `Note ${i}: ` + "x".repeat(300));
  }
  const block = await buildSavedMemoriesContextBlock(env, "user-c", 1200);
  const bodyLines = block.split("\n").slice(1).join("\n");
  assert.ok(bodyLines.length <= 1200);

  const failing = makeMemoryEnv({ failDb: true });
  assert.equal(await buildSavedMemoriesContextBlock(failing.env, "user-a"), "");
});
