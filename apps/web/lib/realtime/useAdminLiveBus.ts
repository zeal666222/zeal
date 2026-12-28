"use client";

// useAdminLiveBus — browser client for the Cloudflare admin-realtime bus.
//
// Opens ONE authenticated WebSocket to zeal-admin-realtime and keeps it alive
// with reconnect + backoff. Supabase Realtime remains the app's other realtime
// path; this socket adds sub-minute live cadence + operator presence for the
// dashboards. When NEXT_PUBLIC_ADMIN_BUS_URL is unset (env not provisioned yet)
// the socket is simply never opened and status stays "disabled" — no throw, no
// noise, dashboards keep working off Supabase.

import { useEffect, useState } from "react";
import { getRealtimeClient } from "@zeal/realtime";

export type LiveBusStatus = "disabled" | "connecting" | "live" | "reconnecting" | "offline" | "unauthorized";

export interface LiveBusEvent {
  kind: string;
  label: string;
  actor: string | null;
  amount: number | null;
  ts: number;
}

export interface LiveBusRates {
  last60s: { bookings: number; payments: number; withdrawals: number; chats: number };
  eventsPerMin: number;
}

const EMPTY_RATES: LiveBusRates = {
  last60s: { bookings: 0, payments: 0, withdrawals: 0, chats: 0 },
  eventsPerMin: 0,
};

function wsUrl(base: string, token: string): string | null {
  try {
    const u = new URL(base);
    u.protocol = u.protocol === "http:" ? "ws:" : "wss:";
    u.pathname = "/ws/admin";
    u.search = `?token=${encodeURIComponent(token)}`;
    return u.toString();
  } catch {
    return null;
  }
}

export function useAdminLiveBus(enabled = true) {
  const base = process.env.NEXT_PUBLIC_ADMIN_BUS_URL ?? "";
  const [status, setStatus] = useState<LiveBusStatus>("connecting");
  const [operators, setOperators] = useState(0);
  const [rates, setRates] = useState<LiveBusRates>(EMPTY_RATES);
  const [feed, setFeed] = useState<LiveBusEvent[]>([]);

  useEffect(() => {
    if (!enabled || !base) return;
    let active = true;
    let attempts = 0;
    let socket: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let heartbeat: ReturnType<typeof setInterval> | null = null;

    function stopHeartbeat() {
      if (heartbeat !== null) clearInterval(heartbeat);
      heartbeat = null;
    }

    function denyAccess() {
      setOperators(0);
      setRates(EMPTY_RATES);
      setFeed([]);
      setStatus("unauthorized");
    }

    function scheduleReconnect() {
      if (!active || reconnectTimer !== null) return;
      const delay = Math.min(500 * 2 ** attempts++, 15_000);
      setStatus(!navigator.onLine || delay === 15_000 ? "offline" : "reconnecting");
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        void connect();
      }, delay);
    }

    async function connect() {
      if (!navigator.onLine) {
        scheduleReconnect();
        return;
      }
      const client = getRealtimeClient();
      let token: string | null = null;
      try {
        const session = await client?.auth.getSession();
        token = session?.data.session?.access_token ?? null;
      } catch {
        // Missing or expired credentials are handled below.
      }
      if (!active) return;
      if (!client) { scheduleReconnect(); return; }
      if (!token) { denyAccess(); return; }
      const url = wsUrl(base, token);
      if (!url) { setStatus("disabled"); return; }

      if (attempts === 0) setStatus("connecting");
      try {
        socket = new WebSocket(url);
      } catch {
        scheduleReconnect();
        return;
      }

      const current = socket;
      let awaitingPong = false;

      function disconnect(code: number) {
        if (!active || socket !== current) return;
        socket = null;
        stopHeartbeat();
        setOperators(0);
        if (code === 4001 || code === 1008) denyAccess();
        else scheduleReconnect();
      }

      current.onopen = () => {
        if (!active || socket !== current) return;
        attempts = 0;
        setStatus("live");
        heartbeat = setInterval(() => {
          if (awaitingPong) {
            disconnect(4000);
            current.close(4000, "Heartbeat timeout");
            return;
          }
          awaitingPong = true;
          current.send("ping");
        }, 25_000);
      };
      current.onmessage = (event) => {
        if (!active || socket !== current) return;
        try {
          const message = JSON.parse(event.data as string);
          if (message.type === "pong") {
            awaitingPong = false;
          } else if (message.type === "hello" || message.type === "tick") {
            if (typeof message.operators === "number") setOperators(message.operators);
            if (message.rates) {
              setRates({
                last60s: message.rates.last60s ?? EMPTY_RATES.last60s,
                eventsPerMin: message.rates.eventsPerMin ?? 0,
              });
            }
            if (Array.isArray(message.feed)) setFeed(message.feed.slice(0, 30));
          } else if (message.type === "event" && message.event) {
            setFeed((previous) => [message.event as LiveBusEvent, ...previous].slice(0, 30));
          }
        } catch {
          // Ignore malformed frames.
        }
      };
      current.onclose = ({ code }) => disconnect(code);
    }

    void connect();
    return () => {
      active = false;
      stopHeartbeat();
      if (reconnectTimer !== null) clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, [enabled, base]);

  return { status: enabled && base ? status : "disabled", operators, rates, feed };
}
