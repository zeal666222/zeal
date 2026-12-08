import { createServerClientFromCookies, createAdminClient } from "@zeal/database/server";
import type { ConversationItem } from "@/hooks/useConversations";

import type { ChatInboxRoom } from "./read-rpc";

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

export async function fetchUserConversations(_userId: string): Promise<ConversationItem[]> {
  const supabase = await createServerClientFromCookies();
  const { data: convRaw, error: convErr } = await supabase.rpc("chat_read_inbox");
  if (convErr || !Array.isArray(convRaw)) {
    throw new Error("Chat inbox RPC failed", { cause: convErr });
  }
  if (convRaw.length === 0) return [];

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

  return conversations.map(({ room, aiConsultantId, partnerId }): ConversationItem => {
    const partner = partners.get(partnerId);
    const ai = aiConsultantId ? aiConsultants.get(aiConsultantId) : undefined;
    return {
      sessionId: room.id,
      partnerId: aiConsultantId ?? partnerId,
      partnerName: aiConsultantId
        ? ai?.name ?? "AI Consultant"
        : partner?.name ?? partner?.full_name ?? partner?.username ?? "Zeal Member",
      partnerAvatar: aiConsultantId ? ai?.avatar ?? null : partner?.avatar ?? partner?.avatar_url ?? null,
      isOnline: Boolean(aiConsultantId || partner?.is_online),
      isAI: Boolean(aiConsultantId),
      lastMessage: room.lastMessageText ?? null,
      lastMessageTime: iso(room.lastMessageAt),
      lastMessageSenderId: null,
    };
  });
}
