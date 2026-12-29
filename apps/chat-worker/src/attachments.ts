// ═══════════════════════════════════════════════════════════════════════════════
// Phase 4D: Secure AI Chat File Attachments
// Metadata stored in D1 (`ai_chat_attachment`); binary objects in R2 (`env.BUCKET`).
// ═══════════════════════════════════════════════════════════════════════════════

import type { Env } from "./env";

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_ATTACHMENT_MIMES = new Map<string, string[]>([
  ["application/pdf", ["pdf"]],
  ["text/plain", ["txt"]],
  ["text/csv", ["csv"]],
  [
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ["docx"],
  ],
  [
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ["xlsx"],
  ],
  ["image/png", ["png"]],
  ["image/jpeg", ["jpg", "jpeg"]],
  ["image/webp", ["webp"]],
]);

export interface AttachmentRecord {
  id: string;
  conversation_id: string;
  user_id: string;
  original_filename: string;
  storage_key: string;
  mime_type: string;
  size_bytes: number;
  status: "pending" | "ready" | "deleting";
  created_at: string;
}

export interface PublicAttachment {
  id: string;
  conversationId: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  status: string;
  createdAt: string;
}

export function sanitizeFilename(raw: string): string {
  const base = raw.split(/[\\/]/).pop() ?? "file";
  const cleaned = base.replace(/[\r\n\0<>:"|?*]/g, "_").trim();
  if (!cleaned || cleaned === "." || cleaned === "..") return "file";
  return cleaned.slice(0, 180);
}

export function getFileExtension(filename: string): string {
  const idx = filename.lastIndexOf(".");
  if (idx < 0 || idx === filename.length - 1) return "";
  return filename.slice(idx + 1).toLowerCase();
}

export function validateAttachmentFile(
  filename: string,
  mimeType: string,
  sizeBytes: number,
): { ok: true; safeName: string; ext: string; normalizedMime: string } | { ok: false; error: string } {
  const normalizedMime = mimeType.split(";")[0]!.trim().toLowerCase();
  const allowedExts = ALLOWED_ATTACHMENT_MIMES.get(normalizedMime);
  if (!allowedExts) {
    return { ok: false, error: `Unsupported file type: ${normalizedMime || "unknown"}` };
  }
  const safeName = sanitizeFilename(filename);
  const ext = getFileExtension(safeName);
  if (!ext || !allowedExts.includes(ext)) {
    return {
      ok: false,
      error: `File extension ".${ext || "none"}" does not match type ${normalizedMime}`,
    };
  }
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return { ok: false, error: "File is empty" };
  }
  if (sizeBytes > MAX_ATTACHMENT_BYTES) {
    return {
      ok: false,
      error: `File too large (max ${MAX_ATTACHMENT_BYTES / (1024 * 1024)} MB)`,
    };
  }
  return { ok: true, safeName, ext, normalizedMime };
}

export function buildStorageKey(
  userId: string,
  conversationId: string,
  attachmentId: string,
  ext: string,
): string {
  const safeUser = userId.replace(/[^a-zA-Z0-9_-]/g, "_");
  const safeConv = conversationId.replace(/[^a-zA-Z0-9_-]/g, "_");
  const safeId = attachmentId.replace(/[^a-zA-Z0-9_-]/g, "_");
  const safeExt = ext.replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
  return `ai-attachments/${safeUser}/${safeConv}/${safeId}.${safeExt}`;
}

export function toPublicAttachment(row: AttachmentRecord): PublicAttachment {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    originalFilename: row.original_filename,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    status: row.status,
    createdAt: row.created_at,
  };
}

export async function assertConversationOwner(
  env: Env,
  conversationId: string,
  userId: string,
): Promise<boolean> {
  const row = await env.DB.prepare(
    "SELECT user_id FROM conversation WHERE id = ?",
  )
    .bind(conversationId)
    .first<{ user_id: string }>();
  return !!row && row.user_id === userId;
}

export async function createAttachment(
  env: Env,
  params: {
    conversationId: string;
    userId: string;
    filename: string;
    mimeType: string;
    body: ArrayBuffer;
  },
): Promise<{ ok: true; attachment: PublicAttachment } | { ok: false; status: number; error: string }> {
  const owned = await assertConversationOwner(env, params.conversationId, params.userId);
  if (!owned) {
    return { ok: false, status: 404, error: "Conversation not found" };
  }

  const check = validateAttachmentFile(
    params.filename,
    params.mimeType,
    params.body.byteLength,
  );
  if (!check.ok) {
    return { ok: false, status: 400, error: check.error };
  }

  const id = crypto.randomUUID();
  const storageKey = buildStorageKey(
    params.userId,
    params.conversationId,
    id,
    check.ext,
  );

  await env.BUCKET.put(storageKey, params.body, {
    httpMetadata: { contentType: check.normalizedMime },
    customMetadata: {
      uploadedBy: params.userId,
      conversationId: params.conversationId,
      attachmentId: id,
    },
  });

  const now = new Date().toISOString();
  try {
    await env.DB.prepare(
      `INSERT INTO ai_chat_attachment
         (id, conversation_id, user_id, original_filename, storage_key, mime_type, size_bytes, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'ready', ?)`,
    )
      .bind(
        id,
        params.conversationId,
        params.userId,
        check.safeName,
        storageKey,
        check.normalizedMime,
        params.body.byteLength,
        now,
      )
      .run();
  } catch {
    try {
      await env.BUCKET.delete(storageKey);
    } catch {
      // Best-effort orphan cleanup when D1 metadata write fails.
    }
    return { ok: false, status: 500, error: "Failed to save attachment metadata" };
  }

  return {
    ok: true,
    attachment: {
      id,
      conversationId: params.conversationId,
      originalFilename: check.safeName,
      mimeType: check.normalizedMime,
      sizeBytes: params.body.byteLength,
      status: "ready",
      createdAt: now,
    },
  };
}

export async function listAttachments(
  env: Env,
  conversationId: string,
  userId: string,
): Promise<{ ok: true; attachments: PublicAttachment[] } | { ok: false; status: number; error: string }> {
  const owned = await assertConversationOwner(env, conversationId, userId);
  if (!owned) {
    return { ok: false, status: 404, error: "Conversation not found" };
  }
  const { results } = await env.DB.prepare(
    `SELECT * FROM ai_chat_attachment
     WHERE conversation_id = ? AND user_id = ? AND status = 'ready'
     ORDER BY created_at DESC
     LIMIT 100`,
  )
    .bind(conversationId, userId)
    .all<AttachmentRecord>();

  return {
    ok: true,
    attachments: (results ?? []).map(toPublicAttachment),
  };
}

export async function getAttachmentForUser(
  env: Env,
  attachmentId: string,
  userId: string,
): Promise<AttachmentRecord | null> {
  const row = await env.DB.prepare(
    `SELECT * FROM ai_chat_attachment
     WHERE id = ? AND user_id = ? AND status = 'ready'`,
  )
    .bind(attachmentId, userId)
    .first<AttachmentRecord>();
  return row ?? null;
}

export async function deleteAttachment(
  env: Env,
  attachmentId: string,
  userId: string,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const row = await getAttachmentForUser(env, attachmentId, userId);
  if (!row) {
    return { ok: false, status: 404, error: "Attachment not found" };
  }

  try {
    await env.BUCKET.delete(row.storage_key);
  } catch {
    return { ok: false, status: 502, error: "Failed to delete file from storage" };
  }

  await env.DB.prepare(
    `DELETE FROM ai_chat_attachment WHERE id = ? AND user_id = ?`,
  )
    .bind(attachmentId, userId)
    .run();

  return { ok: true };
}
