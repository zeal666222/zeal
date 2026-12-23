"use client";

// ═══════════════════════════════════════════════════════════════════════════════
// useWorkerRoom — live transcript for an AI room, over the Cloudflare
// Durable Object socket.
//
// One socket per room, ticket minted through /api/chat/[id]/ws-ticket on every
// (re)connect because the ticket is short-lived by design. The room only ever
// broadcasts turns the worker already persisted, so this is a delivery channel,
// not a second source of truth — reconnecting costs nothing and duplicate
// events are deduped by message id upstream.
// ═══════════════════════════════════════════════════════════════════════════════

import { useEffect, useLayoutEffect, useRef, useState } from "react";

export interface RoomEvent {
  type: string;
  message?: unknown;
  conversationId?: string;
  revision?: number;
  refused?: boolean;
  version?: number;
}

interface UseWorkerRoomOptions {
  conversationId: string | null;
  enabled: boolean;
  onMessage: (message: unknown) => void;
  onProfileInvalidated?: (revision: number) => void;
  /** The seeker refused (true) or granted (false) this room's chart consent, in this or another tab. */
  onChartConsent?: (refused: boolean, version?: number) => void;
}

const PING_MS = 25_000;
const MAX_BACKOFF_MS = 15_000;

export function useWorkerRoom({ conversationId, enabled, onMessage, onProfileInvalidated, onChartConsent }: UseWorkerRoomOptions) {
  const [connectedRoom, setConnectedRoom] = useState<string | null>(null);
  const latest = useRef({ conversationId, enabled, onMessage, onProfileInvalidated, onChartConsent });
  useLayoutEffect(() => {
    latest.current = { conversationId, enabled, onMessage, onProfileInvalidated, onChartConsent };
  }, [conversationId, enabled, onMessage, onProfileInvalidated, onChartConsent]);

  useEffect(() => {
    if (!enabled || !conversationId) return;

    const lifetime = new AbortController();
    let socket: WebSocket | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    function currentRoom() {
      return !lifetime.signal.aborted && latest.current.enabled
        && latest.current.conversationId === conversationId;
    }

    function clearPing() {
      if (pingTimer !== null) clearInterval(pingTimer);
      pingTimer = null;
    }

    function scheduleReconnect() {
      if (!currentRoom() || retryTimer !== null) return;
      setConnectedRoom(null);
      const delay = Math.min(500 * 2 ** attempt++, MAX_BACKOFF_MS);
      retryTimer = setTimeout(() => {
        retryTimer = null;
        void open();
      }, delay);
    }

    async function open() {
      if (!currentRoom()) return;
      let next: WebSocket;
      try {
        const res = await fetch(`/api/chat/${conversationId}/ws-ticket`, {
          cache: "no-store",
          signal: lifetime.signal,
        });
        if (!res.ok) throw new Error(`ticket HTTP ${res.status}`);
        const ticket = (await res.json()) as { url?: string } | null;
        if (!currentRoom()) return;
        if (!ticket?.url) throw new Error("Missing WebSocket URL");
        next = new WebSocket(ticket.url);
      } catch {
        scheduleReconnect();
        return;
      }
      socket = next;
      next.onopen = () => {
        if (!currentRoom() || socket !== next) return;
        attempt = 0;
        setConnectedRoom(conversationId);
        clearPing();
        pingTimer = setInterval(() => {
          if (next.readyState === WebSocket.OPEN) next.send(JSON.stringify({ ping: 1 }));
        }, PING_MS);
      };
      next.onmessage = (event) => {
        if (!currentRoom() || socket !== next || typeof event.data !== "string") return;
        try {
          const parsed = JSON.parse(event.data) as RoomEvent;
          if (parsed.type === "message" && parsed.message) latest.current.onMessage(parsed.message);
          if (parsed.type === "profile-invalidated" && typeof parsed.revision === "number"
            && Number.isSafeInteger(parsed.revision) && parsed.revision >= 0) {
            latest.current.onProfileInvalidated?.(parsed.revision);
          }
          if (parsed.type === "chart-consent" && typeof parsed.refused === "boolean") {
            latest.current.onChartConsent?.(parsed.refused, typeof parsed.version === "number" ? parsed.version : undefined);
          }
        } catch { /* keepalive or malformed frame */ }
      };
      next.onclose = () => {
        if (socket !== next) return;
        socket = null;
        clearPing();
        scheduleReconnect();
      };
      next.onerror = () => {
        try { next.close(); } catch { /* already gone */ }
      };
    }

    void open();

    return () => {
      lifetime.abort();
      clearPing();
      if (retryTimer !== null) clearTimeout(retryTimer);
      if (socket) {
        socket.onopen = null;
        socket.onclose = null;
        socket.onerror = null;
        socket.onmessage = null;
        try { socket.close(); } catch { /* already closed */ }
      }
      setConnectedRoom(null);
    };
  }, [conversationId, enabled]);

  return { connected: Boolean(enabled && conversationId && connectedRoom === conversationId) };
}
