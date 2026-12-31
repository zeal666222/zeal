import { createServerClientFromCookies, createAdminClient } from "@zeal/database/server";
import type { ConversationItem } from "@/hooks/useConversations";

import type { ChatInboxRoom, HumanInboxSummary } from "./read-rpc";

interface Partner {
  id: string;
  name: string | null;
  full_name: string | null;
  username: string | null;
  avatar: string | null;
  avatar_url: string | null;
  is_online: boolean | null;
}

interface AIConsultant {
  id: string;
  name: string | null;
  avatar: string | null;
}

// Keep the profile filter URLs short even when the inbox contains many rooms.
const PROFILE_BATCH_SIZE = 100;
const INBOX_PAGE_SIZE = 500;

async function readInboxPages<T>(
  readPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  failure: string,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += INBOX_PAGE_SIZE) {
    const { data, error } = await readPage(from, from + INBOX_PAGE_SIZE - 1);
    if (error || !Array.isArray(data)) throw new Error(failure, { cause: error });
    rows.push(...data);
    if (data.length < INBOX_PAGE_SIZE) return rows;
  }
}

async function loadProfiles<T extends { id: string }>(
  ids: Iterable<string>,
  read: (batch: string[]) => PromiseLike<{ data: T[] | null }>,
): Promise<Map<string, T>> {
  const unique = [...new Set(ids)];
  const profiles = new Map<string, T>();
  for (let start = 0; start < unique.length; start += PROFILE_BATCH_SIZE) {
    const { data } = await read(unique.slice(start, start + PROFILE_BATCH_SIZE));
    for (const profile of data ?? []) profiles.set(profile.id, profile);
  }
  return profiles;
}

function iso(v: unknown): string | null {
  if (!v) return null;
  if (v instanceof Date) return v.toISOString();
  return String(v);
}

export async function fetchUserConversations(userId: string): Promise<ConversationItem[]> {
  return (await loadUserInbox(userId)).items;
}

let archiveWarned = false;

export async function loadUserInbox(userId: string, includeArchived = false) {
  const supabase = await createServerClientFromCookies();
  const [inbox, { data: summaries, error: summaryError }, archivedRows] = await Promise.all([
    includeArchived
      ? readInboxPages<ChatInboxRoom>((from, to) => supabase.rpc("chat_read_inbox").range(from, to), "Chat inbox RPC failed")
          .then((data) => ({ data, error: null }))
      : supabase.rpc("chat_read_inbox"),
    supabase.rpc("human_chat_inbox_summary"),
    includeArchived
      ? readInboxPages<{ conversationId: string }>((from, to) => supabase.from("ConversationArchive")
          .select("conversationId").eq("userId", userId).order("conversationId").range(from, to), "Archive lookup failed")
          .catch(() => {
            if (!archiveWarned) {
              archiveWarned = true;
              console.warn("[chat/conversations] expert archive status unavailable");
            }
            return null;
          })
      : [],
  ]);
  const { data: convRaw, error: convErr } = inbox;
  if (convErr || !Array.isArray(convRaw)) {
    throw new Error("Chat inbox RPC failed", { cause: convErr });
  }
  if (convRaw.length === 0) return { items: [], archiveUnavailable: false };
  const archived = archivedRows && new Set(archivedRows.map((row) => row.conversationId));
  // A summary outage must not hide the existing inbox, including Worker rooms.
  const human = new Map((!summaryError && Array.isArray(summaries) ? summaries as HumanInboxSummary[] : [])
    .map((summary) => [summary.id, summary]));

  const conversations = (convRaw as ChatInboxRoom[]).map((room) => {
    const aiId = room.metadata?.aiConsultantId;
    const aiConsultantId = typeof aiId === "string" && aiId ? aiId : null;
    return { room, aiConsultantId, partnerId: room.partners[0]?.userId ?? "" };
  });

  // Only IDs from session-authorized RPC rows reach these profile reads.
  const partnerIds = conversations.flatMap(({ aiConsultantId, partnerId }) =>
    !aiConsultantId && partnerId ? [partnerId] : [],
  );
  const aiIds = conversations.flatMap(({ aiConsultantId }) =>
    aiConsultantId ? [aiConsultantId] : [],
  );
  const admin = createAdminClient();
  const [partners, aiConsultants] = await Promise.all([
    loadProfiles<Partner>(partnerIds, (batch) =>
      admin.from("User")
        .select("id, name, full_name, username, avatar, avatar_url, is_online")
        .in("id", batch),
    ),
    loadProfiles<AIConsultant>(aiIds, (batch) =>
      admin.from("AIConsultant").select("id, name, avatar").in("id", batch),
    ),
  ]);

  const items = conversations.map(({ room, aiConsultantId, partnerId }): ConversationItem => {
    const partner = partners.get(partnerId);
    const ai = aiConsultantId ? aiConsultants.get(aiConsultantId) : undefined;
    const summary = human.get(room.id);
    return {
      sessionId: room.id,
      partnerId: aiConsultantId ?? partnerId,
      partnerName: aiConsultantId
        ? ai?.name ?? "AI Consultant"
        : partner?.name ?? partner?.full_name ?? partner?.username ?? "Zeal Member",
      partnerAvatar: aiConsultantId ? ai?.avatar ?? null : partner?.avatar ?? partner?.avatar_url ?? null,
      isOnline: Boolean(aiConsultantId || partner?.is_online),
      isAI: Boolean(aiConsultantId),
      isArchived: archived?.has(room.id),
      lastMessage: summary ? summary.lastMessageText : room.lastMessageText ?? null,
      lastMessageTime: iso(summary ? summary.lastMessageAt : room.lastMessageAt),
      lastMessageSenderId: summary?.lastMessageSenderId ?? null,
      ...(summary ? { unreadCount: Number(summary.unreadCount), lastMessageId: summary.lastMessageId ?? undefined } : {}),
    };
  });
  return { items, archiveUnavailable: archived === null };
}
