import type { HumanAttachment } from "./attachment-types";

export interface HumanMessage {
  id: string;
  conversationId: string;
  senderId: string | null;
  content: string;
  type: string;
  createdAt: string;
  deletedAt?: string | null;
  attachments?: HumanAttachment[];
  _optimistic?: boolean;
}

export interface HumanReadCursor {
  lastReadAt: string | null;
  lastReadMessageId: string | null;
}

// Preserve the database's microsecond ordering across ISO offsets.
export function messageTime(value: string): number {
  const fraction = /\.(\d+)(?:Z|[+-]\d\d:\d\d)$/i.exec(value)?.[1] ?? "";
  return Date.parse(value) * 1000 + Number(fraction.padEnd(6, "0").slice(3, 6));
}

export function compareMessages(a: Pick<HumanMessage, "id" | "createdAt">, b: Pick<HumanMessage, "id" | "createdAt">): number {
  return messageTime(a.createdAt) - messageTime(b.createdAt) || (a.id < b.id ? -1 : Number(a.id > b.id));
}

export function hasSeenMessage(cursor: HumanReadCursor | null, message: Pick<HumanMessage, "id" | "createdAt">): boolean {
  if (!cursor?.lastReadAt) return false;
  if (!cursor.lastReadMessageId) return messageTime(message.createdAt) <= messageTime(cursor.lastReadAt);
  return compareMessages(message, { id: cursor.lastReadMessageId, createdAt: cursor.lastReadAt }) <= 0;
}

export function mergeHumanMessages(previous: HumanMessage[], incoming: HumanMessage[]): HumanMessage[] {
  const messages = new Map(previous.map((message) => [message.id, message]));
  let changed = false;
  for (const message of incoming) {
    const current = messages.get(message.id);
    if (current?.deletedAt && !message.deletedAt) continue;
    const attachments = message.deletedAt ? [] : message.attachments ?? current?.attachments;
    if (current && current.content === message.content && current.senderId === message.senderId &&
      current.createdAt === message.createdAt && current.type === message.type &&
      (current.deletedAt ?? null) === (message.deletedAt ?? null) &&
      JSON.stringify(attachments) === JSON.stringify(current.attachments) &&
      Boolean(current._optimistic) === Boolean(message._optimistic)) continue;
    messages.set(message.id, { ...message, attachments });
    changed = true;
  }
  return changed ? [...messages.values()].sort(compareMessages) : previous;
}

export function readMessageBroadcast(payload: unknown): HumanMessage | null {
  if (!payload || typeof payload !== "object") return null;
  const event = payload as { type?: string; operation?: string; eventType?: string; record?: unknown; new?: unknown };
  if ((event.type ?? event.operation ?? event.eventType) !== "INSERT") return null;
  const row = (event.record ?? event.new) as Partial<HumanMessage> | undefined;
  if (!row || typeof row.id !== "string" || typeof row.conversationId !== "string"
    || typeof row.content !== "string" || typeof row.createdAt !== "string"
    || !Number.isFinite(messageTime(row.createdAt))) return null;
  return {
    id: row.id, conversationId: row.conversationId, content: row.content,
    createdAt: row.createdAt, senderId: row.senderId ?? null, type: row.type ?? "text",
  };
}
