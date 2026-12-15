"use client";

// ═══════════════════════════════════════════════════════════════════════════════
// useTyping — Presence-based typing indicator
// ═══════════════════════════════════════════════════════════════════════════════

import {useCallback, useEffect, useRef, useState} from "react";
import {usePresence, channels} from "@zeal/realtime";

interface TypingState extends Record<string, unknown> {
  typing?: boolean;
  online_at?: string;
}

export function useTyping(conversationId: string | null, currentUserId: string, privateRoom = false) {
  const [presence, setPresence] = useState<{ topic: string | null; userId: string; typing: Set<string>; online: Set<string> } | null>(null);
  const timeoutRef = useRef<number | null>(null);

  const topic = conversationId ? (privateRoom ? `chat-presence:${conversationId.toLowerCase()}` : channels.roomTyping(conversationId)) : null;

  const { track } = usePresence<TypingState>(
    topic,
    currentUserId,
    (state) => {
      const typing = new Set<string>();
      const online = new Set<string>();
      for (const [key, entries] of Object.entries(state)) {
        if (key === currentUserId) continue;
        if (entries.length) online.add(key);
        if (entries.some((e) => e.typing)) typing.add(key);
      }
      setPresence({ topic, userId: currentUserId, typing, online });
    },
    privateRoom,
  );

  const setTyping = useCallback(
    (isTyping: boolean) => {
      if (!topic) return;
      if (isTyping) {
        track({ typing: true });
      } else {
        track({ typing: false });
      }
      if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
      if (isTyping) {
        timeoutRef.current = window.setTimeout(() => {
          track({ typing: false });
        }, 2500);
      }
    },
    [topic, track],
  );

  useEffect(() => () => {
    if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
  }, [topic, currentUserId]);

  useEffect(() => {
    if (!privateRoom || !topic) return;
    const stopWhenHidden = () => { if (document.visibilityState === "hidden") setTyping(false); };
    document.addEventListener("visibilitychange", stopWhenHidden);
    return () => document.removeEventListener("visibilitychange", stopWhenHidden);
  }, [privateRoom, setTyping, topic]);

  const current = presence?.topic === topic && presence?.userId === currentUserId ? presence : null;
  return { typingUsers: current?.typing ?? new Set<string>(), onlineUsers: current?.online ?? new Set<string>(), setTyping };
}
