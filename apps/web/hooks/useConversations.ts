"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useChannel, useConnection, channels } from "@zeal/realtime";
import { messageTime, readMessageBroadcast } from "@/lib/chat/human-messages";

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
  isArchived?: boolean;
  title?: string | null;
  lastMessageId?: string;
}

const FAST_POLL_MS = 5_000;
const SLOW_POLL_MS = 30_000;
const FAST_POLL_DURATION_MS = 15_000;

export function useConversations(
  userId: string,
  initial: ConversationItem[] = [],
  endpoint = "/api/chat/conversations",
) {
  const [conversations, setConversations] = useState<ConversationItem[]>(initial);
  const [owner, setOwner] = useState(userId);
  const [isLoading, setIsLoading] = useState(initial.length === 0);
  const [error, setError] = useState<string | null>(null);
  const [archiveUnavailable, setArchiveUnavailable] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const eventRefresh = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedAtRef = useRef(0);

  const inFlight = useRef<{ userId: string; controller: AbortController; request: Promise<void> } | null>(null);

  if (owner !== userId) {
    setOwner(userId);
    setConversations([]);
    setIsLoading(Boolean(userId));
    setError(null);
    setArchiveUnavailable(false);
  }

  const refresh = useCallback((options?: { supersede?: boolean }): Promise<void> => {
    if (!userId) return Promise.resolve();
    const active = inFlight.current;
    if (!options?.supersede && active?.userId === userId && !active.controller.signal.aborted) return active.request;

    active?.controller.abort();
    const controller = new AbortController();
    const { signal } = controller;
    const request = Promise.resolve().then(async () => {
      if (signal.aborted) return;
      try {
        const res = await fetch(endpoint, { cache: "no-store", signal });
        if (signal.aborted) return;
        if (!res.ok) throw new Error(`Inbox request failed (${res.status})`);
        const data = await res.json();
        if (!Array.isArray(data.items)) throw new Error("Invalid inbox response");
        if (!signal.aborted) {
          setConversations((prev) => mergeConversations(prev, data.items));
          setArchiveUnavailable(data.archiveUnavailable === true);
          setError(data.inboxIncomplete === true ? "Some conversations could not be loaded." : null);
        }
      } catch (err) {
        if (!signal.aborted) {
          setError("Could not load conversations.");
        }
      } finally {
        if (inFlight.current?.controller === controller) inFlight.current = null;
        if (!signal.aborted) setIsLoading(false);
      }
    });
    inFlight.current = { userId, controller, request };
    return request;
  }, [endpoint, userId]);

  // Fetch on mount, then poll every 5 seconds for 15 seconds and every 30 seconds after that.
  useEffect(() => {
    if (!userId) return;
    mountedAtRef.current = Date.now();
    void refresh();

    const refreshVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    timerRef.current = setInterval(() => {
      const elapsed = Date.now() - mountedAtRef.current;
      const interval = elapsed < FAST_POLL_DURATION_MS ? FAST_POLL_MS : SLOW_POLL_MS;
      // Re-schedule at the adaptive rate by clearing and re-setting the timer
      // only when the interval changes (fast→slow transition).
      if (elapsed >= FAST_POLL_DURATION_MS && interval === SLOW_POLL_MS) {
        if (timerRef.current) clearInterval(timerRef.current);
        timerRef.current = setInterval(refreshVisible, SLOW_POLL_MS);
      }
      refreshVisible();
    }, FAST_POLL_MS);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (eventRefresh.current) clearTimeout(eventRefresh.current);
      eventRefresh.current = null;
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
    window.addEventListener("online", handler);
    return () => {
      document.removeEventListener("visibilitychange", handler);
      window.removeEventListener("online", handler);
    };
  }, [refresh]);

  const connection = useConnection();
  useEffect(() => {
    if (connection === "connected" && document.visibilityState === "visible") void refresh();
  }, [connection, refresh]);

  // Supabase realtime — covers human conversation message updates.
  useChannel({
    channel: userId ? channels.userInbox(userId) : null,
    event: "INSERT",
    onMessage: (payload) => {
      const record = readMessageBroadcast(payload);
      if (!record) return;
      if (!eventRefresh.current) {
        eventRefresh.current = setTimeout(() => {
          eventRefresh.current = null;
          void refresh();
        }, 150);
      }
      if (!conversations.some((item) => item.sessionId === record.conversationId)) {
        return;
      }
      setConversations((prev) => prev.map((item) => {
        if (item.sessionId !== record.conversationId) return item;
        const order = item.lastMessageTime ? messageTime(record.createdAt) - messageTime(item.lastMessageTime) : 1;
        if (order < 0 || (order === 0 && item.lastMessageId && record.id <= item.lastMessageId)) return item;
        return {
          ...item, lastMessage: record.content.slice(0, 120), lastMessageTime: record.createdAt,
          lastMessageSenderId: record.senderId, lastMessageId: record.id,
        };
      }).sort(compareConversations));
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

  return { conversations, setConversations, refresh, markRead, isLoading, error, archiveUnavailable };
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
      const newerPreview = prev.lastMessageTime && prev.lastMessageId && (!c.lastMessageTime ||
        messageTime(prev.lastMessageTime) > messageTime(c.lastMessageTime) ||
        (messageTime(prev.lastMessageTime) === messageTime(c.lastMessageTime) && prev.lastMessageId > (c.lastMessageId ?? "")));
      return {
        ...c,
        ...(newerPreview ? { lastMessage: prev.lastMessage, lastMessageTime: prev.lastMessageTime,
          lastMessageSenderId: prev.lastMessageSenderId, lastMessageId: prev.lastMessageId } : {}),
        unreadCount: c.unreadCount ?? prev.unreadCount,
        isPinned: c.isPinned ?? prev.isPinned ?? false,
        isTyping: prev.isTyping ?? false,
      };
    }
    return c;
  });
  return merged.sort(compareConversations);
}

function compareConversations(a: ConversationItem, b: ConversationItem) {
  return Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) ||
    (b.lastMessageTime ? messageTime(b.lastMessageTime) : 0) - (a.lastMessageTime ? messageTime(a.lastMessageTime) : 0);
}
