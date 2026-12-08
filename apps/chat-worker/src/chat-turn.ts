import type { Env } from "./env";
import { isoOf, type MessageRow } from "./conversation-store";
import { buildOpenerChartEvent, buildProfileUpdate } from "./kundali/orchestrator";
import { readSeekerProfile } from "./seeker-profile";
import { buildTarotSSEEvent, restoreTarot } from "./tarot/orchestrator";
import type { Suggestion } from "./support/suggestions";

export interface ChatTurn {
  id: string;
  userMessageId: string;
  assistantMessageId: string;
  lease: string;
}

interface Completion {
  provider: string;
  hasChart: boolean;
  hasProfileUpdate: boolean;
  suggestions?: Suggestion[];
}

const LEASE_MS = 120_000; // Longer than the Worker generation deadline.
export const CLIENT_TURN_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
export class ChatTurnConflict extends Error {}

export async function claimChatTurn(env: Env, room: string, owner: string, clientId: string, opener: boolean) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([room, owner, clientId.toLowerCase()])));
  const id = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const turn: ChatTurn = { id, userMessageId: `turn-user-${id}`, assistantMessageId: `turn-ai-${id}`, lease: crypto.randomUUID() };
  const now = Date.now();
  const claimed = await env.DB.prepare(
    `INSERT INTO ai_chat_turn (id, conversation_id, opener, lease_token, expires_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET lease_token = excluded.lease_token, expires_at = excluded.expires_at
     WHERE ai_chat_turn.opener = excluded.opener AND completion IS NULL AND ai_chat_turn.expires_at <= ?`,
  ).bind(id, room, Number(opener), turn.lease, now + LEASE_MS, now).run();
  if (claimed.meta.changes === 1) return { status: "claimed" as const, turn };
  const current = await env.DB.prepare("SELECT opener, completion FROM ai_chat_turn WHERE id = ?")
    .bind(id).first<{ opener: number; completion: string | null }>();
  if (current && current.opener !== Number(opener)) return { status: "conflict" as const };
  if (!current?.completion) return { status: "busy" as const };
  return { status: "complete" as const, turn, completion: JSON.parse(current.completion) as Completion };
}

export async function releaseChatTurn(env: Env, turn: ChatTurn) {
  await env.DB.prepare("UPDATE ai_chat_turn SET expires_at = 0 WHERE id = ? AND lease_token = ? AND completion IS NULL")
    .bind(turn.id, turn.lease).run();
}

export async function insertTurnUser(env: Env, turn: ChatTurn, room: string, owner: string, content: string, stamp: string) {
  const inserted = await env.DB.prepare(
    `INSERT INTO message (id, conversation_id, sender_id, content, type, created_at)
     VALUES (?, ?, ?, ?, 'text', ?) ON CONFLICT(id) DO NOTHING`,
  ).bind(turn.userMessageId, room, owner, content, stamp).run();
  if (inserted.meta.changes === 1) return true;
  const original = await env.DB.prepare("SELECT content FROM message WHERE id = ?")
    .bind(turn.userMessageId).first<{ content: string }>();
  return original?.content === content ? false : null;
}

export async function completeChatTurn(
  env: Env, turn: ChatTurn, room: string, sender: string, content: string, type: string, stamp: string, completion: Completion,
) {
  const [inserted] = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO message (id, conversation_id, sender_id, content, type, created_at)
       SELECT ?, ?, ?, ?, ?, ? WHERE EXISTS (
         SELECT 1 FROM ai_chat_turn WHERE id = ? AND lease_token = ? AND completion IS NULL
       )`,
    ).bind(turn.assistantMessageId, room, sender, content, type, stamp, turn.id, turn.lease),
    env.DB.prepare("UPDATE ai_chat_turn SET completion = ?, expires_at = 0 WHERE id = ? AND lease_token = ? AND completion IS NULL")
      .bind(JSON.stringify(completion), turn.id, turn.lease),
  ]);
  if (inserted?.meta.changes !== 1) throw new Error("Chat turn lease lost");
}

export async function replayChatTurn(env: Env, owner: string, room: string, turn: ChatTurn, completion: Completion, opener: boolean) {
  const row = await env.DB.prepare(
    "SELECT id, conversation_id, sender_id, content, type, created_at FROM message WHERE id = ? AND conversation_id = ?",
  ).bind(turn.assistantMessageId, room).first<MessageRow>();
  if (!row) throw new Error("Completed chat message missing");
  const tarot = row.type === "tarot_spread" ? restoreTarot(row.content) : undefined;
  const content = tarot ? row.content.replace(/^<!--tarot:[^\n]*?-->\n/u, "") : row.content;
  const chart = completion.hasChart ? await buildOpenerChartEvent(env, owner) : null;
  const profile = completion.hasProfileUpdate ? await readSeekerProfile(env, owner) : null;
  const message = { id: row.id, senderId: row.sender_id, content, createdAt: isoOf(row.created_at) };
  const events = [
    ...(opener ? [] : [{ userMessageId: turn.userMessageId }]),
    ...(profile ? [buildProfileUpdate(profile)] : []),
    ...(chart ? [chart] : []),
    ...(tarot ? [buildTarotSSEEvent(tarot)] : []),
    { delta: content },
    { done: true, provider: completion.provider, attempts: [], message, fullText: content, suggestions: completion.suggestions },
  ];
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("")));
      controller.close();
    },
  });
}
