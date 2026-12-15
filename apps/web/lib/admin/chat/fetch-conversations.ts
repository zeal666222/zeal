import {createAdminClient, createServerClientFromCookies} from "@zeal/database/server";
import type { ConversationItem } from "@/types/chat-admin";

import type { ChatInboxRoom, HumanInboxSummary } from "@/lib/chat/read-rpc";

interface Partner { id: string; name: string | null; username: string | null; avatar: string | null; is_online: boolean | null; role: string | null; }

export async function fetchConsultantConversations(
  sb: Awaited<ReturnType<typeof createServerClientFromCookies>>,
): Promise<ConversationItem[]> {
  const [{ data, error }, { data: summaries, error: summaryError }] = await Promise.all([
    sb.rpc("chat_read_inbox"), sb.rpc("human_chat_inbox_summary"),
  ]);
  if (error || !Array.isArray(data)) {
    throw new Error("Could not load conversations");
  }
  const human = new Map((!summaryError && Array.isArray(summaries) ? summaries as HumanInboxSummary[] : [])
    .map((summary) => [summary.id, summary]));
  const convs = (data ?? []) as ChatInboxRoom[];
  const pids = [...new Set(convs.flatMap((room) => room.partners.map(({ userId }) => userId)))];

  let users: Partner[] = [];
  const admin = pids.length ? createAdminClient() : null;
  // Only IDs already returned by the session-authorized inbox can be loaded.
  for (let start = 0; admin && start < pids.length; start += 100) {
    const { data: uRaw } = await admin.from("User").select("id, name, username, avatar, is_online, role")
      .in("id", pids.slice(start, start + 100));
    users.push(...((uRaw ?? []) as Partner[]));
  }
  const uMap = new Map<string, Partner>();
  for (const u of users) uMap.set(u.id, u);

  return convs.map((c): ConversationItem => {
    const pid = c.partners[0]?.userId ?? "";
    const p = uMap.get(pid);
    const summary = human.get(c.id);
    return {
      sessionId: c.id, partnerId: pid,
      partnerName: p?.name || p?.username || "Seeker",
      partnerAvatar: p?.avatar ?? null,
      isOnline: Boolean(p?.is_online),
      isAI: p?.role === "AI",
      lastMessage: summary ? summary.lastMessageText : c.lastMessageText ?? null,
      lastMessageTime: summary ? summary.lastMessageAt : c.lastMessageAt ?? null,
      lastMessageSenderId: summary?.lastMessageSenderId ?? null,
      ...(summary ? { unreadCount: Number(summary.unreadCount), lastMessageId: summary.lastMessageId ?? undefined } : {}),
    };
  });
}
