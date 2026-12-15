"use client";

import { useConversations as useChatConversations, type ConversationItem } from "@/hooks/useConversations";

export type { ConversationItem };

export function useConversations(userId: string, initial: ConversationItem[] = []) {
  return useChatConversations(userId, initial, "/api/consultant-portal/chat/conversations");
}
