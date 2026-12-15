import {createServerClientFromCookies} from "@zeal/database/server";
import type { ConversationItem } from "@/types/chat-admin";

import type { ChatInboxRoom } from "@/lib/chat/read-rpc";

interface Partner { id: string; name: string | null; username: string | null; avatar: string | null; is_online: boolean | null; role: string | null; }

export async function fetchConsultantConversations(_userId: string): Promise<ConversationItem[]> {
  const sb = await createServerClientFromCookies();
  const { data, error } = await sb.rpc("chat_read_inbox");
  if (error) {
    console.error("[consultant-inbox] conversations:", error.message);
    throw new Error("Could not load conversations");
  }
  const convs = (data ?? []) as ChatInboxRoom[];
  const pids = [...new Set(convs.flatMap((room) => room.partners.map(({ userId }) => userId)))];

  let users: Partner[] = [];
  if (pids.length > 0) {
    const { data: uRaw } = await sb.from("User").select("id, name, username, avatar, is_online, role").in("id", pids);
    users = (uRaw ?? []) as Partner[];
  }
  const uMap = new Map<string, Partner>();
  for (const u of users) uMap.set(u.id, u);

  return convs.map((c): ConversationItem => {
    const pid = c.partners[0]?.userId ?? "";
    const p = uMap.get(pid);
    return {
      sessionId: c.id, partnerId: pid,
      partnerName: p?.name || p?.username || "Seeker",
      partnerAvatar: p?.avatar ?? null,
      isOnline: Boolean(p?.is_online),
      isAI: p?.role === "AI",
      lastMessage: c.lastMessageText ?? null,
      lastMessageTime: c.lastMessageAt ?? null,
      lastMessageSenderId: null,
    };
  });
}
