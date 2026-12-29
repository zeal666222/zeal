import test from "node:test";
import assert from "node:assert/strict";
import {
  sanitizeFilename,
  validateAttachmentFile,
  buildStorageKey,
  createAttachment,
  listAttachments,
  getAttachmentForUser,
  deleteAttachment,
  MAX_ATTACHMENT_BYTES,
} from "../src/attachments.ts";

function createMockEnv({ failInsert = false, failDelete = false } = {}) {
  const conversations = new Map([
    ["ai_conv1", "user-a"],
    ["ai_conv2", "user-b"],
  ]);
  const rows = new Map();
  const bucket = new Map();

  const env = {
    BUCKET: {
      async put(key, body, meta) {
        bucket.set(key, { body, meta });
      },
      async get(key) {
        return bucket.get(key) ?? null;
      },
      async delete(key) {
        if (failDelete) throw new Error("R2 delete failed");
        bucket.delete(key);
      },
    },
    DB: {
      prepare(sql) {
        return {
          bind(...args) {
            return {
              async first() {
                if (sql.includes("FROM conversation")) {
                  const uid = conversations.get(args[0]);
                  return uid ? { user_id: uid } : null;
                }
                if (sql.includes("FROM ai_chat_attachment")) {
                  const row = rows.get(args[0]);
                  if (row && row.user_id === args[1] && row.status === "ready") return row;
                  return null;
                }
                return null;
              },
              async all() {
                const [convId, userId] = args;
                const results = [...rows.values()].filter(
                  (r) => r.conversation_id === convId && r.user_id === userId && r.status === "ready",
                );
                return { results };
              },
              async run() {
                if (sql.includes("INSERT INTO ai_chat_attachment")) {
                  if (failInsert) throw new Error("D1 insert failed");
                  const [id, convId, userId, filename, storageKey, mimeType, sizeBytes, createdAt] = args;
                  rows.set(id, {
                    id,
                    conversation_id: convId,
                    user_id: userId,
                    original_filename: filename,
                    storage_key: storageKey,
                    mime_type: mimeType,
                    size_bytes: sizeBytes,
                    status: "ready",
                    created_at: createdAt,
                  });
                } else if (sql.includes("DELETE FROM ai_chat_attachment")) {
                  const [id, userId] = args;
                  const row = rows.get(id);
                  if (row && row.user_id === userId) rows.delete(id);
                }
                return { success: true };
              },
            };
          },
        };
      },
    },
  };
  return { env, rows, bucket };
}

test("sanitizeFilename strips path traversal and control characters", () => {
  assert.equal(sanitizeFilename("../../etc/passwd.txt"), "passwd.txt");
  assert.equal(sanitizeFilename("C:\\temp\\report\r\n.pdf"), "report__.pdf");
  assert.equal(sanitizeFilename(".."), "file");
});

test("validateAttachmentFile accepts supported MIME and extension pairs", () => {
  assert.equal(validateAttachmentFile("notes.txt", "text/plain", 120).ok, true);
  assert.equal(validateAttachmentFile("chart.pdf", "application/pdf", 5000).ok, true);
  assert.equal(validateAttachmentFile("photo.jpeg", "image/jpeg", 2048).ok, true);
  assert.equal(validateAttachmentFile("sheet.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", 4096).ok, true);
});

test("validateAttachmentFile rejects mismatched extension, unsupported MIME, empty, and oversized files", () => {
  assert.equal(validateAttachmentFile("notes.exe", "text/plain", 120).ok, false);
  assert.equal(validateAttachmentFile("script.sh", "application/x-sh", 120).ok, false);
  assert.equal(validateAttachmentFile("empty.pdf", "application/pdf", 0).ok, false);
  assert.equal(validateAttachmentFile("huge.pdf", "application/pdf", MAX_ATTACHMENT_BYTES + 1).ok, false);
});

test("buildStorageKey produces server-controlled scoped R2 key", () => {
  const key = buildStorageKey("user-1", "ai_abc", "att-9", "pdf");
  assert.equal(key, "ai-attachments/user-1/ai_abc/att-9.pdf");
});

test("mocked R2+D1: upload, owner list/get, cross-user isolation, and delete", async () => {
  const { env, bucket, rows } = createMockEnv();
  const body = new TextEncoder().encode("hello attachment").buffer;

  const created = await createAttachment(env, {
    conversationId: "ai_conv1",
    userId: "user-a",
    filename: "../../hello.txt",
    mimeType: "text/plain",
    body,
  });
  assert.equal(created.ok, true);
  assert.equal(created.attachment.originalFilename, "hello.txt");
  assert.equal("storage_key" in created.attachment, false);
  assert.equal(bucket.size, 1);
  assert.equal(rows.size, 1);

  // Cross-user isolation
  assert.equal((await listAttachments(env, "ai_conv1", "user-b")).ok, false);
  assert.equal(await getAttachmentForUser(env, created.attachment.id, "user-b"), null);
  assert.equal((await deleteAttachment(env, created.attachment.id, "user-b")).ok, false);

  // Owner delete + repeated delete
  assert.equal((await deleteAttachment(env, created.attachment.id, "user-a")).ok, true);
  assert.equal(bucket.size, 0);
  assert.equal(rows.size, 0);
  assert.equal((await deleteAttachment(env, created.attachment.id, "user-a")).ok, false);
});

test("mocked R2+D1: D1 insert failure cleans up orphaned R2 object", async () => {
  const { env, bucket, rows } = createMockEnv({ failInsert: true });
  const body = new TextEncoder().encode("orphan test").buffer;

  const res = await createAttachment(env, {
    conversationId: "ai_conv1",
    userId: "user-a",
    filename: "note.txt",
    mimeType: "text/plain",
    body,
  });
  assert.equal(res.ok, false);
  assert.equal(res.status, 500);
  assert.equal(bucket.size, 0);
  assert.equal(rows.size, 0);
});

test("mocked R2+D1: R2 delete failure returns 502 and preserves metadata", async () => {
  const { env: setupEnv, rows, bucket } = createMockEnv();
  const body = new TextEncoder().encode("keep me").buffer;
  const created = await createAttachment(setupEnv, {
    conversationId: "ai_conv1",
    userId: "user-a",
    filename: "keep.txt",
    mimeType: "text/plain",
    body,
  });
  assert.equal(created.ok, true);

  const failingEnv = {
    ...setupEnv,
    BUCKET: {
      ...setupEnv.BUCKET,
      async delete() {
        throw new Error("R2 unavailable");
      },
    },
  };
  const del = await deleteAttachment(failingEnv, created.attachment.id, "user-a");
  assert.equal(del.ok, false);
  assert.equal(del.status, 502);
  assert.equal(rows.size, 1);
  assert.equal(bucket.size, 1);
});
