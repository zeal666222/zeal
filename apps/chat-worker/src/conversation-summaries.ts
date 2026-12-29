import type { Env } from "./env";

export interface ConversationSummaryRow {
  conversation_id: string;
  user_id: string;
  summary: string;
  message_count: number;
  version: number;
  created_at: string;
  updated_at: string;
}

const MAX_SUMMARY_LEN = 1200;

export async function getConversationSummary(
  env: Env,
  conversationId: string,
  userId: string,
): Promise<ConversationSummaryRow | null> {
  return env.DB
    .prepare(
      `SELECT conversation_id, user_id, summary, message_count, version, created_at, updated_at
       FROM conversation_summary
       WHERE conversation_id = ? AND user_id = ?`,
    )
    .bind(conversationId, userId)
    .first<ConversationSummaryRow>();
}

/**
 * Generates and persists a concise, grounded extractive summary from actual
 * non-deleted messages in a conversation owned by userId. Never fabricates facts
 * or mixes content from other conversations.
 */
export async function generateConversationSummary(
  env: Env,
  conversationId: string,
  userId: string,
): Promise<
  | { ok: true; summary: ConversationSummaryRow }
  | { ok: false; code: "not_found" | "insufficient_messages" }
> {
  const conv = await env.DB
    .prepare(`SELECT user_id FROM conversation WHERE id = ?`)
    .bind(conversationId)
    .first<{ user_id: string }>();
  if (!conv || conv.user_id !== userId) {
    return { ok: false, code: "not_found" };
  }

  const msgs = await env.DB
    .prepare(
      `SELECT sender_id, content, created_at
       FROM message
       WHERE conversation_id = ? AND deleted_at IS NULL
       ORDER BY created_at ASC
       LIMIT 100`,
    )
    .bind(conversationId)
    .all<{ sender_id: string; content: string; created_at: string }>();

  const rows = msgs.results ?? [];
  if (rows.length < 2) {
    return { ok: false, code: "insufficient_messages" };
  }

  const userMsgs = rows.filter((r) => r.sender_id === userId);
  const firstTopic = (userMsgs[0]?.content ?? rows[0]?.content ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, 180);
  const latestUser = (userMsgs[userMsgs.length - 1]?.content ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, 180);
  const latestReply = (rows[rows.length - 1]?.content ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, 280);

  const lines = [
    `Messages covered: ${rows.length}`,
    firstTopic ? `Initial topic: ${firstTopic}` : "",
    latestUser && latestUser !== firstTopic ? `Latest question: ${latestUser}` : "",
    latestReply ? `Latest update: ${latestReply}` : "",
  ].filter(Boolean);

  const summaryText = lines.join("\n").slice(0, MAX_SUMMARY_LEN);
  const existing = await getConversationSummary(env, conversationId, userId);
  const version = existing ? existing.version + 1 : 1;
  const now = new Date().toISOString();

  await env.DB
    .prepare(
      `INSERT INTO conversation_summary (conversation_id, user_id, summary, message_count, version, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(conversation_id) DO UPDATE SET
         summary = excluded.summary,
         message_count = excluded.message_count,
         version = excluded.version,
         updated_at = excluded.updated_at
       WHERE conversation_summary.user_id = excluded.user_id`,
    )
    .bind(conversationId, userId, summaryText, rows.length, version, existing?.created_at ?? now, now)
    .run();

  return {
    ok: true,
    summary: {
      conversation_id: conversationId,
      user_id: userId,
      summary: summaryText,
      message_count: rows.length,
      version,
      created_at: existing?.created_at ?? now,
      updated_at: now,
    },
  };
}
