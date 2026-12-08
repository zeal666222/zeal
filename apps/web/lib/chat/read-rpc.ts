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

export function readChatHistoryPage(data: unknown) {
  if (!data || typeof data !== "object") return null;
  const { isParticipant, messages } = data as Partial<{
    isParticipant: boolean;
    messages: ChatHistoryRow[];
  }>;
  if (typeof isParticipant !== "boolean" || !Array.isArray(messages)) return null;
  if (!isParticipant) return { isParticipant, messages: [] };
  return {
    isParticipant,
    messages: messages.slice().reverse().map(({
      id, conversationId, senderId, content, type, createdAt, editedAt, deletedAt,
    }) => ({
      id, conversationId, senderId, content: deletedAt == null ? content : "[Message deleted]",
      type, createdAt, editedAt, deletedAt,
    })),
  };
}
