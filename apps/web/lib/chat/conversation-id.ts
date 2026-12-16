// apps/web/lib/chat/conversation-id.ts
// The one rule that says which backend owns a room, with no import side effects
// so both the browser and route handlers can use it.
//
// The zeal-chat worker mints every AI room id as `ai-<uuid>`; human rooms keep
// plain uuids and stay on Supabase.

export const AI_CONVERSATION_PREFIX = "ai-";

export function isAiConversationId(id: string | null | undefined): boolean {
  return typeof id === "string" && id.startsWith(AI_CONVERSATION_PREFIX);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isHumanConversationId(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

/** The human-room RPC has returned both a UUID and a JSON envelope. */
export function readHumanConversationId(value: unknown): string | null {
  if (isHumanConversationId(value)) return value;
  if (typeof value !== "object" || value === null || !("conversationId" in value)) {
    return null;
  }
  if ("success" in value && value.success !== true) return null;
  return isHumanConversationId(value.conversationId) ? value.conversationId : null;
}

type RoomRpc = PromiseLike<{ data: unknown; error: { code?: string } | null }>;

export async function openHumanConversation(
  client: { rpc: (name: string, args: Record<string, string>) => RoomRpc },
  actorId: string,
  partnerId: string,
) {
  const result = await client.rpc("get_or_create_conversation", { p_user_a: actorId, p_user_b: partnerId });
  if (result.error?.code !== "PGRST202") return result;
  return client.rpc("open_human_conversation", { actor: actorId, partner: partnerId });
}
