"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useChannel, channels, type BroadcastChange } from "@zeal/realtime";

export interface ConversationItem {
  sessionId: string;
  partnerId: string;
  partnerName: string;
  partnerAvatar: string | null;
  isOnline: boolean;
  isAI: boolean;
  lastMessage: string | null;
  lastMessageTime: string | null;
  lastMessageSenderId: string | null;
  unreadCount?: number;
  isTyping?: boolean;
  isPinned?: boolean;
}

interface MessageRow {
  id?: string;
  conversationId?: string;
  senderId?: string | null;
  content?: string;
  createdAt?: string;
}

const FAST_POLL_MS = 5_000;
const SLOW_POLL_MS = 30_000;
const FAST_POLL_DURATION_MS = 15_000;

export function useConversations(
  userId: string,
  initial: ConversationItem[] = [],
) {
  const [conversations, setConversations] = useState<ConversationItem[]>(initial);
  const [owner, setOwner] = useState(userId);
  const [isLoading, setIsLoading] = useState(initial.length === 0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const mountedAtRef = useRef(Date.now());

  const inFlight = useRef<{ userId: string; controller: AbortController; request: Promise<void> } | null>(null);

  if (owner !== userId) {
    setOwner(userId);
    setConversations([]);
    setIsLoading(Boolean(userId));
  }

  const refresh = useCallback((): Promise<void> => {
    if (!userId) return Promise.resolve();
    const active = inFlight.current;
    if (active?.userId === userId && !active.controller.signal.aborted) return active.request;

    active?.controller.abort();
    const controller = new AbortController();
    const { signal } = controller;
    const request = Promise.resolve().then(async () => {
      if (signal.aborted) return;
      try {
        const res = await fetch("/api/chat/conversations", { cache: "no-store", signal });
        if (!res.ok || signal.aborted) return;
        const data = await res.json();
        if (!signal.aborted && Array.isArray(data.items)) {
          setConversations((prev) => mergeConversations(prev, data.items));
        }
      } catch (err) {
        if (!signal.aborted) {
          console.warn("[useConversations] refresh:", err instanceof Error ? err.message : err);
        }
      } finally {
        if (inFlight.current?.controller === controller) inFlight.current = null;
        if (!signal.aborted) setIsLoading(false);
      }
    });
    inFlight.current = { userId, controller, request };
    return request;
  }, [userId]);

  // Fetch on mount, then poll every 5 seconds for 15 seconds and every 30 seconds after that.
  useEffect(() => {
    if (!userId) return;
    mountedAtRef.current = Date.now();
    void refresh();

    timerRef.current = setInterval(() => {
      const elapsed = Date.now() - mountedAtRef.current;
      const interval = elapsed < FAST_POLL_DURATION_MS ? FAST_POLL_MS : SLOW_POLL_MS;
      // Re-schedule at the adaptive rate by clearing and re-setting the timer
      // only when the interval changes (fast→slow transition).
      if (elapsed >= FAST_POLL_DURATION_MS && interval === SLOW_POLL_MS) {
        if (timerRef.current) clearInterval(timerRef.current);
        timerRef.current = setInterval(() => { void refresh(); }, SLOW_POLL_MS);
      }
      void refresh();
    }, FAST_POLL_MS);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (inFlight.current?.userId === userId) {
        inFlight.current.controller.abort();
        inFlight.current = null;
      }
    };
  }, [userId, refresh]);

  // Refresh when the tab becomes visible again.
  useEffect(() => {
    const handler = () => {
      if (document.visibilityState === "visible") {
        mountedAtRef.current = Date.now();
        void refresh();
      }
    };
    document.addEventListener("visibilitychange", handler);
    return () => document.removeEventListener("visibilitychange", handler);
  }, [refresh]);

  // Supabase realtime — covers human conversation message updates.
  useChannel<BroadcastChange<MessageRow>>({
    channel: userId ? channels.userInbox(userId) : null,
    event: "*",
    onMessage: (payload) => {
      const record = payload?.record;
      if (!record?.conversationId || !record.content) return;

      setConversations((prev) => {
        const exists = prev.some((c) => c.sessionId === record.conversationId);
        if (!exists) {
          void refresh();
          return prev;
        }
        return prev.map((c) =>
          c.sessionId === record.conversationId
            ? {
                ...c,
                lastMessage: record.content ?? c.lastMessage,
                lastMessageTime: record.createdAt ?? c.lastMessageTime,
                lastMessageSenderId: record.senderId ?? c.lastMessageSenderId,
              }
            : c,
        );
      });
    },
  });

  // Listen for deletion events dispatched from ChatInterface
  useEffect(() => {
    const deleteHandler = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (detail) {
        setConversations((prev) => prev.filter((c) => c.sessionId !== detail));
      }
    };
    const refreshHandler = () => {
      void refresh();
    };
    window.addEventListener("zeal:conversation-deleted", deleteHandler);
    window.addEventListener("zeal:refresh-conversations", refreshHandler);
    return () => {
      window.removeEventListener("zeal:conversation-deleted", deleteHandler);
      window.removeEventListener("zeal:refresh-conversations", refreshHandler);
    };
  }, [refresh]);

  const markRead = useCallback((sessionId: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.sessionId === sessionId ? { ...c, unreadCount: 0 } : c)),
    );
  }, []);

  return { conversations, setConversations, refresh, markRead, isLoading };
}

function mergeConversations(
  existing: ConversationItem[],
  incoming: ConversationItem[],
): ConversationItem[] {
  const incomingIds = new Set(incoming.map((c) => c.sessionId));
  const preserved = new Map<string, ConversationItem>();
  for (const c of existing) {
    if (incomingIds.has(c.sessionId)) {
      preserved.set(c.sessionId, c);
    }
  }
  const merged = incoming.map((c) => {
    const prev = preserved.get(c.sessionId);
    if (prev) {
      return {
        ...c,
        unreadCount: prev.unreadCount ?? c.unreadCount ?? 0,
        isPinned: prev.isPinned ?? c.isPinned ?? false,
        isTyping: prev.isTyping ?? false,
      };
    }
    return c;
  });
  return merged.sort((a, b) => {
    if (a.isPinned && !b.isPinned) return -1;
    if (!a.isPinned && b.isPinned) return 1;
    const ta = a.lastMessageTime ? new Date(a.lastMessageTime).getTime() : 0;
    const tb = b.lastMessageTime ? new Date(b.lastMessageTime).getTime() : 0;
    return tb - ta;
  });
}
