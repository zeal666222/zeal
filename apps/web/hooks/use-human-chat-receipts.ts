"use client";

import { useEffect, useRef, useState } from "react";
import { hasSeenMessage, type HumanMessage, type HumanReadCursor } from "@/lib/chat/human-messages";

export function useHumanChatReceipts(roomId: string | null, userId: string, partnerId: string, messages: HumanMessage[], atLatest: boolean) {
  const [receipt, setReceipt] = useState<{ roomId: string; userId: string; cursor: HumanReadCursor | null } | null>(null);
  const lastWrite = useRef<{ roomId: string; userId: string; cursor: HumanReadCursor } | null>(null);
  let messageId: string | undefined;
  let createdAt: string | undefined;
  for (let index = messages.length - 1; roomId && atLatest && index >= 0; index--) {
    const message = messages[index];
    if (message && !message._optimistic && message.senderId && message.senderId !== userId) {
      messageId = message.id;
      createdAt = message.createdAt;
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
        if (messageId && createdAt && (!last || last.roomId !== roomId || last.userId !== userId ||
          !hasSeenMessage(last.cursor, { id: messageId, createdAt }))) {
          const saved = await fetch(url, {
            method: "POST", signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messageId }),
          });
          if (!signal.aborted && saved.ok) {
            lastWrite.current = { roomId, userId, cursor: { lastReadAt: createdAt, lastReadMessageId: messageId } };
            window.dispatchEvent(new Event("zeal:refresh-conversations"));
          }
        }
        const response = await fetch(url, { cache: "no-store", signal });
        if (!response.ok) return;
        const result = await response.json() as { participants?: Array<{ userId: string } & HumanReadCursor> };
        if (!signal.aborted) {
          setReceipt({ roomId, userId, cursor: result.participants?.find((participant) => participant.userId === partnerId) ?? null });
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
  }, [roomId, messageId, createdAt, userId, partnerId]);

  return receipt?.roomId === roomId && receipt.userId === userId ? receipt.cursor : null;
}
