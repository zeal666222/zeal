"use client";
// ═══════════════════════════════════════════════════════════════════════════════
// useRealtimeStatus — exposes connection state + reconnect metadata
// ═══════════════════════════════════════════════════════════════════════════════

import { useEffect, useState } from "react";
import { getConnectionState, onConnectionStateChange, type ConnectionState } from "@zeal/realtime";

interface RealtimeStatus {
  state: ConnectionState;
  isConnected: boolean;
  lastChangeAt: number;
  offlineSince: number | null;
  reconnectCount: number;
}

export function useRealtimeStatus(): RealtimeStatus {
  const [status, setStatus] = useState<RealtimeStatus>(() => {
    const state = getConnectionState();
    return { state, isConnected: state === "connected", lastChangeAt: Date.now(), offlineSince: null, reconnectCount: 0 };
  });

  useEffect(() => onConnectionStateChange((state) => {
    const now = Date.now();
    setStatus((previous) => {
      if (state === previous.state) return previous;
      const isConnected = state === "connected";
      const isOffline = state === "disconnected" || state === "reconnecting";
      return {
        state,
        isConnected,
        lastChangeAt: now,
        offlineSince: isConnected ? null : previous.offlineSince ?? (isOffline ? now : null),
        reconnectCount: previous.reconnectCount + (isConnected && previous.offlineSince !== null ? 1 : 0),
      };
    });
  }), []);

  return status;
}
