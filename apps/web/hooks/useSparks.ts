"use client";

// ═══════════════════════════════════════════════════════════════════════════════
// useSparks — Real-time spark counter (aggregate social proof)
// Subscribes to consultant:{uid}:sparks via @zeal/realtime
// ═══════════════════════════════════════════════════════════════════════════════

import {useEffect, useRef, useState} from "react";
import {useChannel, channels, type BroadcastChange} from "@zeal/realtime";

interface SparksRow {
  sparkScore?: number;
  sparks?: number;
}

export function useSparks(userId: string | null, initialSparks = 0) {
  const [sparks, setSparks] = useState(initialSparks);
  const [delta, setDelta] = useState<{ from: number; to: number } | null>(null);
  const [seed, setSeed] = useState({ userId, initialSparks });
  const deltaTimerRef = useRef<number | null>(null);

  if (seed.userId !== userId || seed.initialSparks !== initialSparks) {
    setSeed({ userId, initialSparks });
    setSparks(initialSparks);
    setDelta(null);
  }

  useChannel<BroadcastChange<SparksRow>>({
    channel: userId ? channels.consultantSparks(userId) : null,
    event: "*",
    onMessage: (payload) => {
      const row = payload?.record;
      const next = row?.sparkScore ?? row?.sparks;
      if (typeof next !== "number" || next === sparks) return;
      setDelta({ from: sparks, to: next });
      setSparks(next);
      if (deltaTimerRef.current) window.clearTimeout(deltaTimerRef.current);
      deltaTimerRef.current = window.setTimeout(() => setDelta(null), 4000);
    },
  });

  useEffect(() => () => {
    if (deltaTimerRef.current) window.clearTimeout(deltaTimerRef.current);
  }, []);

  return { sparks, lastDelta: delta ? delta.to - delta.from : null, setSparks };
}
