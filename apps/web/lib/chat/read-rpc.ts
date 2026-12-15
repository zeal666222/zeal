import { ATTACHMENT_LIMIT } from "./attachment-types";

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

export function isChatRoomUuid(id: string): boolean {
  return UUID.test(id);
}

export function parseChatHistoryLimit(value: string | null): number | null {
  if (value === null) return 50;
  if (!/^[+-]?\d+$/.test(value)) return null;
  return Math.min(Math.max(Number(value), 1), 200);
}

export function isChatHistoryCursor(value: string): boolean {
  if (!TIMESTAMP.test(value) || !Number.isFinite(Date.parse(value))) return false;
  const date = value.slice(0, 10);
  return new Date(date).toISOString().slice(0, 10) === date && !date.startsWith("0000-");
}

export interface ChatInboxRoom {
  id: string;
  metadata: { aiConsultantId?: string } | null;
  lastMessageAt: string | null;
  lastMessageText: string | null;
  partners: { userId: string }[];
  isGroup: boolean | null;
  title: string | null;
  createdAt: string;
  updatedAt: string;
}

interface ChatHistoryRow {
  id: string;
  conversationId: string;
  senderId: string | null;
  content: string;
  type: string | null;
  createdAt: string;
  editedAt: string | null;
  deletedAt: string | null;
}

export interface HumanInboxSummary {
  id: string;
  lastMessageId: string | null;
  lastMessageAt: string | null;
  lastMessageText: string | null;
  lastMessageSenderId: string | null;
  unreadCount: number | string;
}

export function readChatHistoryPage(data: unknown) {
  if (!data || typeof data !== "object") return null;
  const { isParticipant, messages, hasMore } = data as Partial<{
    isParticipant: boolean;
    messages: ChatHistoryRow[];
    hasMore: boolean;
  }>;
  if (typeof isParticipant !== "boolean" || !Array.isArray(messages)) return null;
  if (!isParticipant) return { isParticipant, messages: [] };
  return {
    isParticipant,
    hasMore,
    messages: messages.slice().reverse().map(({
      id, conversationId, senderId, content, type, createdAt, editedAt, deletedAt,
    }) => ({
      id, conversationId, senderId, content: deletedAt == null ? content : "[Message deleted]",
      type, createdAt, editedAt, deletedAt,
    })),
  };
}

export function readHumanMessageInput(body: unknown) {
  if (!body || typeof body !== "object") return null;
  const { content, messageId, attachmentIds = [] } = body as Record<string, unknown>;
  if (typeof content !== "string" || (messageId !== undefined &&
    (typeof messageId !== "string" || !isChatRoomUuid(messageId)))) return null;
  const trimmed = content.trim();
  if (!Array.isArray(attachmentIds) || attachmentIds.length > ATTACHMENT_LIMIT || attachmentIds.some(
    (id) => typeof id !== "string" || !isChatRoomUuid(id),
  )) return null;
  const ids = attachmentIds.map((id: string) => id.toLowerCase());
  if ((!trimmed && !ids.length) || trimmed.length > 4000 || new Set(ids).size !== ids.length) return null;
  return { content: trimmed, messageId: typeof messageId === "string" ? messageId.toLowerCase() : undefined, attachmentIds: ids };
}
