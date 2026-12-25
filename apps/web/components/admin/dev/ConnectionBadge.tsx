"use client";

import { useEffect, useState } from "react";
import {useConnection, type ConnectionState} from "@zeal/realtime";

const COLOR: Record<ConnectionState, string> = {
  connected: "bg-green-500",
  connecting: "bg-yellow-400",
  reconnecting: "bg-orange-500",
  disconnected: "bg-red-500",
};

const LABEL: Record<ConnectionState, string> = {
  connected: "Live",
  connecting: "Connecting",
  reconnecting: "Reconnecting",
  disconnected: "Offline",
};

export function ConnectionBadge() {
  const liveState = useConnection();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const state: ConnectionState = mounted ? liveState : "disconnected";
  return (
    <span
      className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"
      title={`Realtime: ${state}`}
    >
      <span
        className={
          "inline-block w-2 h-2 rounded-full " +
          COLOR[state] +
          (state === "connected" ? " animate-pulse" : "")
        }
      />
      {LABEL[state]}
    </span>
  );
}
