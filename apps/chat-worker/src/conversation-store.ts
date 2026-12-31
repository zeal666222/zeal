// Conversation store — D1 is the only authority for AI chat rooms and their
// transcripts. Ids carry an `ai-` prefix so the web app can route an AI room to
// this worker without asking Supabase whether the row exists.
import type { Env } from "./env";

export const AI_CONVERSATION_PREFIX = "ai-";

export interface ConversationRow {
  id: string;
  user_id: string;
  ai_consultant_id: string | null;
  created_at: string;
  last_message_at: string | null;
  last_message_text: string | null;
}

export interface ListedConversation extends ConversationRow {
  title: string | null;
  is_pinned: number;
  is_archived: number;
  consultant_name: string | null;
  consultant_avatar: string | null;
  consultant_category: string | null;
}

/** Every AI room this seeker has, newest activity first. */
export async function listConversations(env: Env, userId: string): Promise<ListedConversation[]> {
  const { results } = await env.DB.prepare(
    `SELECT c.id, c.user_id, c.ai_consultant_id, c.created_at, c.last_message_at, c.last_message_text,
            c.title, c.is_pinned, c.is_archived,
            a.name AS consultant_name, a.avatar AS consultant_avatar, a.category AS consultant_category
     FROM conversation c
     LEFT JOIN ai_consultant a ON a.id = c.ai_consultant_id
     WHERE c.user_id = ? AND c.ai_consultant_id IS NOT NULL
     ORDER BY COALESCE(c.last_message_at, c.created_at) DESC`
  ).bind(userId).all<ListedConversation>();
  return results ?? [];
}

export interface MessageRow {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string;
  type: string;
  created_at: string;
}

export function isAiConversationId(id: string | null | undefined): boolean {
  return typeof id === "string" && id.startsWith(AI_CONVERSATION_PREFIX);
}

/**
 * The seeker's room with this consultant, creating it on first use.
 *
 * The unique partial index on (user_id, ai_consultant_id) makes this
 * get-or-create safe under concurrent taps on "Start chat": a losing insert is
 * ignored and the winner's row is re-read.
 */
export async function getOrCreateConversation(
  env: Env,
  userId: string,
  consultantId: string,
): Promise<{ conversationId: string; reused: boolean }> {
  const id = `${AI_CONVERSATION_PREFIX}${crypto.randomUUID()}`;
  // D1 executes the batch in one transaction. Resolve participants from the
  // persisted room so retries repair partial rooms and concurrent callers
  // never insert participants for a discarded ID.
  const [, , room] = await env.DB.batch<{ id: string }>([
    env.DB.prepare(
      `INSERT INTO conversation (id, user_id, ai_consultant_id) VALUES (?, ?, ?)
       ON CONFLICT (user_id, ai_consultant_id) WHERE ai_consultant_id IS NOT NULL DO NOTHING`
    ).bind(id, userId, consultantId),
    env.DB.prepare(
      `INSERT OR IGNORE INTO conversation_participant (conversation_id, user_id, role)
       SELECT id, user_id, 'member' FROM conversation WHERE user_id = ?1 AND ai_consultant_id = ?2
       UNION ALL
       SELECT id, ai_consultant_id, 'ai' FROM conversation WHERE user_id = ?1 AND ai_consultant_id = ?2`
    ).bind(userId, consultantId),
    env.DB.prepare(
      `SELECT id FROM conversation WHERE user_id = ? AND ai_consultant_id = ? LIMIT 1`
    ).bind(userId, consultantId),
  ]);

  const conversationId = room.results[0]?.id;
  if (!conversationId) throw new Error("AI conversation was not created");
  return { conversationId, reused: conversationId !== id };
}

export async function loadConversation(env: Env, conversationId: string): Promise<ConversationRow | null> {
  return await env.DB.prepare(
    `SELECT id, user_id, ai_consultant_id, created_at, last_message_at, last_message_text
     FROM conversation WHERE id = ?`
  ).bind(conversationId).first<ConversationRow>();
}

export async function requireParticipant(
  env: Env,
  conversationId: string,
  userId: string,
): Promise<boolean> {
  const hit = await env.DB.prepare(
    `SELECT 1 AS ok FROM conversation_participant WHERE conversation_id = ? AND user_id = ?`
  ).bind(conversationId, userId).first<{ ok: number }>();
  return Boolean(hit);
}

export async function insertMessage(
  env: Env,
  row: { id: string; conversationId: string; senderId: string; content: string; type?: string; createdAt?: string },
): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO message (id, conversation_id, sender_id, content, type, created_at)
     VALUES (?, ?, ?, ?, ?, COALESCE(?, datetime('now')))`
  ).bind(
    row.id,
    row.conversationId,
    row.senderId,
    row.content,
    row.type ?? "text",
    row.createdAt ?? null,
  ).run();
}

export async function readMessages(
  env: Env,
  conversationId: string,
  limit: number,
): Promise<MessageRow[]> {
  const { results } = await env.DB.prepare(
    `SELECT id, conversation_id, sender_id, content, type, created_at
     FROM message WHERE conversation_id = ?
     ORDER BY created_at DESC, rowid DESC LIMIT ?`
  ).bind(conversationId, limit).all<MessageRow>();
  return (results ?? []).slice().reverse();
}

/** Keep the inbox preview honest — the room list renders these two columns. */
export async function touchConversation(env: Env, conversationId: string, preview: string): Promise<void> {
  await env.DB.prepare(
    `UPDATE conversation
     SET last_message_at = datetime('now'), last_message_text = ?
     WHERE id = ?`
  ).bind(preview.slice(0, 200), conversationId).run();
}

/** Stamp in the exact format `datetime('now')` produces, so text ordering is real ordering. */
export function sqliteNow(d: Date = new Date()): string {
  return d.toISOString().slice(0, 19).replace("T", " ");
}

/** D1's space-separated UTC stamp back to the ISO form the browser expects. */
export function isoOf(stamp: string): string {
  return stamp.includes("T") ? stamp : `${stamp.replace(" ", "T")}Z`;
}

/** Delete a conversation and all its messages. Returns true if a row was removed. */
export async function deleteConversation(
  env: Env,
  conversationId: string,
  userId: string,
): Promise<boolean> {
  // Verify the user owns this conversation
  const conv = await loadConversation(env, conversationId);
  if (!conv || conv.user_id !== userId) {
    return false;
  }

  // Delete messages first (foreign key would block conversation delete)
  await env.DB.prepare(`DELETE FROM message WHERE conversation_id = ?`)
    .bind(conversationId).run();

  // Delete participants
  await env.DB.prepare(`DELETE FROM conversation_participant WHERE conversation_id = ?`)
    .bind(conversationId).run();

  // Delete the conversation itself
  const result = await env.DB.prepare(`DELETE FROM conversation WHERE id = ?`)
    .bind(conversationId).run();

  return (result.meta.changes ?? 0) > 0;
}

/** Soft-delete a single message from a conversation owned by userId (eligible for undo). */
export async function deleteConversationMessage(
  env: Env,
  conversationId: string,
  messageId: string,
  userId: string,
): Promise<{ found: boolean; deleted: boolean; deletedAt?: string }> {
  const conv = await loadConversation(env, conversationId);
  if (!conv || conv.user_id !== userId) {
    return { found: false, deleted: false };
  }
  const deletedAt = new Date().toISOString();
  const result = await env.DB
    .prepare(`UPDATE message SET deleted_at = ? WHERE id = ? AND conversation_id = ? AND deleted_at IS NULL`)
    .bind(deletedAt, messageId, conversationId)
    .run();
  const deleted = (result.meta.changes ?? 0) > 0;
  return { found: true, deleted, ...(deleted ? { deletedAt } : {}) };
}

/** Restore a soft-deleted message within the undo retention window (default 30s). */
export async function restoreConversationMessage(
  env: Env,
  conversationId: string,
  messageId: string,
  userId: string,
  windowMs = 30_000,
): Promise<{ found: boolean; restored: boolean; expired?: boolean }> {
  const conv = await loadConversation(env, conversationId);
  if (!conv || conv.user_id !== userId) {
    return { found: false, restored: false };
  }
  const row = await env.DB
    .prepare(`SELECT deleted_at FROM message WHERE id = ? AND conversation_id = ?`)
    .bind(messageId, conversationId)
    .first<{ deleted_at: string | null }>();
  if (!row || !row.deleted_at) {
    return { found: true, restored: false };
  }
  const ageMs = Date.now() - new Date(row.deleted_at).getTime();
  if (Number.isFinite(windowMs) && (!Number.isFinite(ageMs) || ageMs > windowMs)) {
    return { found: true, restored: false, expired: true };
  }
  const result = await env.DB
    .prepare(`UPDATE message SET deleted_at = NULL WHERE id = ? AND conversation_id = ? AND deleted_at IS NOT NULL`)
    .bind(messageId, conversationId)
    .run();
  return { found: true, restored: (result.meta.changes ?? 0) > 0 };
}

/** Edit a non-deleted message owned by userId. */
export async function editConversationMessage(
  env: Env,
  conversationId: string,
  messageId: string,
  userId: string,
  content: string,
): Promise<{ found: boolean; updated: boolean }> {
  const conv = await loadConversation(env, conversationId);
  if (!conv || conv.user_id !== userId) {
    return { found: false, updated: false };
  }
  const trimmed = content.trim();
  if (!trimmed || trimmed.length > 8000) {
    return { found: true, updated: false };
  }
  const result = await env.DB
    .prepare(`UPDATE message SET content = ? WHERE id = ? AND conversation_id = ? AND sender_id = ? AND deleted_at IS NULL`)
    .bind(trimmed, messageId, conversationId, userId)
    .run();
  return { found: true, updated: (result.meta.changes ?? 0) > 0 };
}

/** Clear all messages in a conversation owned by userId while preserving the conversation. */
export async function clearConversationMessages(
  env: Env,
  conversationId: string,
  userId: string,
): Promise<{ found: boolean; clearedCount: number }> {
  const conv = await loadConversation(env, conversationId);
  if (!conv || conv.user_id !== userId) {
    return { found: false, clearedCount: 0 };
  }
  const result = await env.DB
    .prepare(`DELETE FROM message WHERE conversation_id = ?`)
    .bind(conversationId)
    .run();
  await env.DB
    .prepare(`UPDATE conversation SET last_message_text = NULL, last_message_at = NULL WHERE id = ?`)
    .bind(conversationId)
    .run();
  return { found: true, clearedCount: result.meta.changes ?? 0 };
}

/** Rename, pin/unpin, or archive/unarchive a conversation owned by userId. */
export async function updateConversationMeta(
  env: Env,
  conversationId: string,
  userId: string,
  patch: { title?: string; isPinned?: boolean; isArchived?: boolean },
): Promise<{ found: boolean; updated: boolean }> {
  const conv = await loadConversation(env, conversationId);
  if (!conv || conv.user_id !== userId) {
    return { found: false, updated: false };
  }
  const sets: string[] = [];
  const binds: unknown[] = [];
  if (patch.title !== undefined) {
    sets.push(`title = ?`);
    binds.push(patch.title.trim().slice(0, 120));
  }
  if (patch.isPinned !== undefined) {
    sets.push(`is_pinned = ?`);
    binds.push(patch.isPinned ? 1 : 0);
  }
  if (patch.isArchived !== undefined) {
    sets.push(`is_archived = ?`);
    binds.push(patch.isArchived ? 1 : 0);
  }
  if (sets.length === 0) return { found: true, updated: false };
  binds.push(conversationId, userId);
  const result = await env.DB
    .prepare(`UPDATE conversation SET ${sets.join(", ")} WHERE id = ? AND user_id = ?`)
    .bind(...binds)
    .run();
  return { found: true, updated: (result.meta.changes ?? 0) > 0 };
}

/** Search the authenticated user's conversations by title or non-deleted message content. */
export async function searchConversations(
  env: Env,
  userId: string,
  opts: { q: string; archived?: boolean; limit?: number; offset?: number },
) {
  const limit = Math.min(Math.max(Math.trunc(opts.limit ?? 20), 1), 100);
  const offset = Math.max(Math.trunc(opts.offset ?? 0), 0);
  const archived = opts.archived ? 1 : 0;
  const term = opts.q.trim();
  const pattern = `%${term}%`;

  const rows = await env.DB
    .prepare(
      `SELECT DISTINCT c.id, c.user_id, c.title, c.is_pinned, c.is_archived,
              c.last_message_text, c.last_message_at, c.created_at
       FROM conversation c
       LEFT JOIN message m ON m.conversation_id = c.id AND m.deleted_at IS NULL
       WHERE c.user_id = ?
         AND c.is_archived = ?
         AND (? = '' OR c.title LIKE ? OR m.content LIKE ?)
       ORDER BY c.is_pinned DESC, c.last_message_at DESC, c.id
       LIMIT ? OFFSET ?`,
    )
    .bind(userId, archived, term, pattern, pattern, limit, offset)
    .all();

  return rows.results ?? [];
}
