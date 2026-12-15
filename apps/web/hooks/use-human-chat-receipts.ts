"use client";

import { useEffect, useRef, useState } from "react";
import { messageTime, type HumanMessage } from "@/lib/chat/human-messages";

export function useHumanChatReceipts(roomId: string | null, userId: string, messages: HumanMessage[], atLatest: boolean) {
  const [receipt, setReceipt] = useState<{ roomId: string; userId: string; at: string | null } | null>(null);
  const lastWrite = useRef<{ roomId: string; userId: string; at: string } | null>(null);
  let readAt: string | undefined;
  for (let index = messages.length - 1; roomId && atLatest && index >= 0; index--) {
    const message = messages[index];
    if (message && !message._optimistic && message.senderId && message.senderId !== userId) {
      readAt = message.createdAt;
      break;
    }
  }

  useEffect(() => {
    if (!roomId) return;
    const controller = new AbortController();
    const { signal } = controller;
    const url = `/api/chat/${roomId}/read`;
    let pending = false;
    const refresh = async () => {
      if (pending || signal.aborted || document.visibilityState !== "visible") return;
      pending = true;
      try {
        const last = lastWrite.current;
        if (readAt && (!last || last.roomId !== roomId || last.userId !== userId || messageTime(last.at) < messageTime(readAt))) {
          const saved = await fetch(url, {
            method: "POST", signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ readAt }),
          });
          if (!signal.aborted && saved.ok) {
            lastWrite.current = { roomId, userId, at: readAt };
            window.dispatchEvent(new Event("zeal:refresh-conversations"));
          }
        }
        const response = await fetch(url, { cache: "no-store", signal });
        if (!response.ok) return;
        const result = await response.json() as { participants?: Array<{ userId: string; lastReadAt: string | null }> };
        if (!signal.aborted) {
          setReceipt({ roomId, userId, at: result.participants?.find((participant) => participant.userId !== userId)?.lastReadAt ?? null });
        }
      } catch { /* fall back to the last confirmed receipt until the next poll */ }
      finally { pending = false; }
    };
    void refresh();
    const timer = window.setInterval(refresh, 5000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [roomId, readAt, userId]);

  return receipt?.roomId === roomId && receipt.userId === userId ? receipt.at : null;
}
