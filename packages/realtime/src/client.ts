"use client";

// ═══════════════════════════════════════════════════════════════════════════════
// @zeal/realtime — Shared Supabase Realtime Client
// ─────────────────────────────────────────────────────────────────────────────
// Supabase Realtime compares the `event` filter with strict string equality.
// It has no "*" wildcard on the client-side `.on("broadcast", { event })`.
//
// Zeal's `useChannel` hook (in ./hooks.ts) defaults `event` to "*" and every
// call site relies on that default. To make wildcard subscriptions work:
//
//   1. We register ONE `.on("broadcast", { event: <known> }, dispatch)` per
//      known event name (from KNOWN_EVENTS below).
//   2. On receipt, `dispatch` fans out to listeners registered under the exact
//      event name AND to listeners registered under "*".
//   3. Each active topic owns one SDK channel and lets the SDK manage rejoins.
//
// Nothing here is React-specific — this module can be imported from any
// "use client" boundary.
// ═══════════════════════════════════════════════════════════════════════════════

import { createClient, type SupabaseClient, type RealtimeChannel } from "@supabase/supabase-js";

// ─── Public types ─────────────────────────────────────────────────────────────

export type ConnectionState =
  | "connecting"
  | "connected"
  | "reconnecting"
  | "disconnected";

export type ConnectionQuality = "excellent" | "good" | "poor" | "offline";

export interface ConnectionQualityStats {
  quality: ConnectionQuality;
  latencyMs: number;
  activeChannels: number;
  totalListeners: number;
  eventsReceived: number;
  eventsSent: number;
  eventsDropped: number;
  reconnectCount: number;
  uptimeMs: number;
  lastEventAt: number | null;
}

export interface BroadcastChange<T = unknown> {
  type?: "INSERT" | "UPDATE" | "DELETE";
  table?: string;
  schema?: string;
  record?: T;
  old_record?: T | null;
}

// ─── Internal types ───────────────────────────────────────────────────────────

type AnyHandler = (payload: unknown) => void;

interface Listener {
  readonly id: string;
  readonly handler: AnyHandler;
}

interface ChannelEntry {
  channel?: RealtimeChannel;
  readonly listeners: Map<string, Map<string, Listener>>;
  status: "pending" | "subscribed" | "error" | "closed";
}

interface QueuedEvent {
  readonly topic: string;
  readonly event: string;
  readonly payload: unknown;
  readonly addedAt: number;
  readonly retries: number;
}

// ─── Known events emitted by DB triggers + serverPublish() ───────────────────

const PUBLIC_CHANNELS = new Set<string>([
  "consultants:live",
  "consultant:ai:updates",
  "system:health",
  // Public post feed — same data as the public /api/posts/feed endpoint.
  "feed:posts",
  // Category guide counts. Logged-out visitors render the service grid, and the
  // payload is `{at}` — a refetch signal carrying no identity.
  "directory:counts",
]);

// Prefixes the database publishes with `private => false`
// (public.safe_broadcast, section 3a of 20261020200000). A topic in this list is
// joined without the RLS handshake; keeping these two files in step with the
// realtime_public_channels policy is what decides whether a logged-out visitor
// receives the message at all.
const PUBLIC_PREFIXES = ["slots:", "presence:"];

function isPublicChannel(topic: string): boolean {
  return PUBLIC_CHANNELS.has(topic) || PUBLIC_PREFIXES.some((p) => topic.startsWith(p));
}

const KNOWN_EVENTS = [
  "INSERT",
  "UPDATE",
  "DELETE",
  "incoming_request",
  "booking_created",
  "booking_updated",
  "sparks:updated",
  "rating:updated",
  "notification",
  "status_updated",
  "status_changed",
  "ai:response_chunk",
  "ai:response_complete",
  "ai:typing",
  "session:started",
  "session:ended",
  "session:billing_tick",
  "system:health_tick",
  "system:alert",
  "settings:updated",
  "reconciliation:updated",
] as const;

type KnownEvent = (typeof KNOWN_EVENTS)[number];

// ─── Module state ─────────────────────────────────────────────────────────────

let client: SupabaseClient | null = null;
const channels = new Map<string, ChannelEntry>();
const retiringChannels = new Map<string, Promise<void>>();
const stateListeners = new Set<(s: ConnectionState) => void>();
const qualityListeners = new Set<(s: ConnectionQualityStats) => void>();
const clientSeen = new Map<string, number>();
const DUP_WINDOW_MS = 750;

function isDuplicateEvent(key: string): boolean {
  const now = Date.now();
  const prev = clientSeen.get(key);
  if (prev !== undefined && now - prev < DUP_WINDOW_MS) return true;
  clientSeen.set(key, now);
  if (clientSeen.size > MAX_SEEN) {
    for (const k of Array.from(clientSeen.keys()).slice(0, MAX_SEEN - TRIM_TO)) {
      clientSeen.delete(k);
    }
  }
  return false;
}

const MAX_SEEN = 500;
const TRIM_TO = 250;

let currentState: ConnectionState = "disconnected";
let listenerCounter = 0;
const nextListenerId = (): string =>
  `l-${++listenerCounter}-${Date.now().toString(36)}`;

// ─── Connection quality tracking ──────────────────────────────────────────────

let connectedAt: number | null = null;
let lastLatencyMs = 0;
let eventsReceivedCount = 0;
let eventsSentCount = 0;
let eventsDroppedCount = 0;
let totalReconnects = 0;
let lastEventTimestamp: number | null = null;

const LATENCY_SAMPLES: number[] = [];
const MAX_LATENCY_SAMPLES = 20;

function recordLatency(ms: number): void {
  LATENCY_SAMPLES.push(ms);
  if (LATENCY_SAMPLES.length > MAX_LATENCY_SAMPLES) LATENCY_SAMPLES.shift();
  lastLatencyMs = Math.round(
    LATENCY_SAMPLES.reduce((a, b) => a + b, 0) / LATENCY_SAMPLES.length,
  );
}

function computeQuality(): ConnectionQuality {
  if (currentState === "disconnected") return "offline";
  if (currentState === "reconnecting") return "poor";
  if (lastLatencyMs < 200) return "excellent";
  if (lastLatencyMs < 1000) return "good";
  return "poor";
}

function countListeners(): number {
  let total = 0;
  for (const entry of channels.values()) {
    for (const map of entry.listeners.values()) {
      total += map.size;
    }
  }
  return total;
}

export function getConnectionQuality(): ConnectionQualityStats {
  return {
    quality: computeQuality(),
    latencyMs: lastLatencyMs,
    activeChannels: channels.size,
    totalListeners: countListeners(),
    eventsReceived: eventsReceivedCount,
    eventsSent: eventsSentCount,
    eventsDropped: eventsDroppedCount,
    reconnectCount: totalReconnects,
    uptimeMs: connectedAt ? Date.now() - connectedAt : 0,
    lastEventAt: lastEventTimestamp,
  };
}

export function onConnectionQualityChange(
  fn: (s: ConnectionQualityStats) => void,
): () => void {
  qualityListeners.add(fn);
  fn(getConnectionQuality());
  return () => {
    qualityListeners.delete(fn);
  };
}

function broadcastQuality(): void {
  if (qualityListeners.size === 0) return;
  const stats = getConnectionQuality();
  for (const fn of qualityListeners) {
    try {
      fn(stats);
    } catch (err) {
      console.warn("[realtime] quality listener threw:", err);
    }
  }
}

// ─── Offline event queue ──────────────────────────────────────────────────────

const offlineQueue: QueuedEvent[] = [];
const MAX_OFFLINE = 50;
const MAX_QUEUE_RETRIES = 3;
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function enqueueOffline(topic: string, event: string, payload: unknown): void {
  if (offlineQueue.length >= MAX_OFFLINE) {
    offlineQueue.shift();
    eventsDroppedCount++;
  }
  offlineQueue.push({ topic, event, payload, addedAt: Date.now(), retries: 0 });
}

async function flushOfflineQueue(): Promise<void> {
  if (offlineQueue.length === 0 || currentState !== "connected") return;
  if (flushTimer) return;
  flushTimer = setTimeout(() => { flushTimer = null; }, 500);

  const batch = offlineQueue.splice(0);
  for (const item of batch) {
    const ok = await publishRaw(item.topic, item.event, item.payload);
    if (!ok && item.retries < MAX_QUEUE_RETRIES) {
      offlineQueue.push({ ...item, retries: item.retries + 1 });
    } else if (!ok) {
      eventsDroppedCount++;
    }
  }
}

// ─── Connection state ─────────────────────────────────────────────────────────

function setState(next: ConnectionState): void {
  if (next === currentState) return;
  currentState = next;
  if (next === "connected") {
    connectedAt = Date.now();
  } else if (next === "disconnected") {
    connectedAt = null;
  }
  for (const fn of stateListeners) {
    try {
      fn(next);
    } catch (err) {
      console.warn("[realtime] state listener threw:", err);
    }
  }
  broadcastQuality();
}

export function onConnectionStateChange(
  fn: (s: ConnectionState) => void,
): () => void {
  stateListeners.add(fn);
  fn(currentState);
  return () => {
    stateListeners.delete(fn);
  };
}

export function getConnectionState(): ConnectionState {
  return currentState;
}

// ─── Client factory ───────────────────────────────────────────────────────────

export function getRealtimeClient(): SupabaseClient | null {
  if (client) return client;

  // Reuse the shared browser client created by @zeal/database if present.
  if (typeof window !== "undefined") {
    const shared = (
      globalThis as { __ZEAL_SUPABASE_BROWSER__?: SupabaseClient }
    ).__ZEAL_SUPABASE_BROWSER__;
    if (shared) {
      client = shared;
      setState("connecting");
      return client;
    }
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    if (process.env.NODE_ENV !== "production") {
      console.warn(
        "[realtime] NEXT_PUBLIC_SUPABASE_URL / _ANON_KEY missing — realtime disabled",
      );
    }
    return null;
  }

  client = createClient(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
    realtime: {
      params: { eventsPerSecond: 20 },
      timeout: 20_000,
    },
  });

  if (typeof window !== "undefined") {
    (
      globalThis as { __ZEAL_SUPABASE_BROWSER__?: SupabaseClient }
    ).__ZEAL_SUPABASE_BROWSER__ = client;
  }

  setState("connecting");
  return client;
}

// The SDK owns socket reconnects and failed-channel rejoins. Repeating
// subscribe() on an already joined SDK channel does not restart its join.
function updateBroadcastState(): void {
  const entries = [...channels.values()];
  if (entries.length === 0 || entries.some((entry) => entry.status === "closed")) {
    setState("disconnected");
  } else if (entries.some((entry) => entry.status === "error")) {
    setState("reconnecting");
  } else if (entries.some((entry) => entry.status === "pending")) {
    setState("connecting");
  } else {
    setState("connected");
  }
}

function retireChannel(topic: string, channel: RealtimeChannel): void {
  const sb = client;
  if (!sb) return;
  const retiring = sb.removeChannel(channel).then(() => {}, (err: unknown) => {
    console.warn("[realtime] channel removal failed:", err);
  });
  retiringChannels.set(topic, retiring);
  void retiring.then(() => {
    if (retiringChannels.get(topic) === retiring) retiringChannels.delete(topic);
  });
}

function afterChannelRetires(topic: string, start: () => void): void {
  const retiring = retiringChannels.get(topic);
  if (retiring) void retiring.then(start);
  else start();
}

function startBroadcastChannel(topic: string, entry: ChannelEntry, sb: SupabaseClient): void {
  afterChannelRetires(topic, () => {
    if (channels.get(topic) !== entry) return;
    const channel = sb.channel(topic, {
      config: {
        broadcast: { self: false, ack: false },
        presence: { key: "" },
        private: !isPublicChannel(topic),
      },
    });
    entry.channel = channel;
    for (const name of KNOWN_EVENTS) {
      channel.on("broadcast", { event: name }, makeDispatcher(entry, topic, name));
    }

    const subscribeStart = Date.now();
    try {
      channel.subscribe((status, err) => {
        if (channels.get(topic) !== entry) return;
        const prevStatus = entry.status;
        if (status === "SUBSCRIBED") {
          if (entry.status === "error") totalReconnects++;
          if (entry.status === "pending") recordLatency(Date.now() - subscribeStart);
          entry.status = "subscribed";
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          entry.status = "error";
          console.warn("[realtime] channel error", {
            topic,
            prevStatus,
            status,
            isPrivate: !isPublicChannel(topic),
            reason: err instanceof Error ? err.message : undefined,
          });
        } else if (status === "CLOSED") {
          entry.status = "closed";
        }
        updateBroadcastState();
        if (currentState === "connected") void flushOfflineQueue();
      });
    } catch (err) {
      entry.status = "closed";
      updateBroadcastState();
      console.warn("[realtime] channel subscription failed:", err);
    }
  });
}

function makeDispatcher(
  entry: ChannelEntry,
  topic: string,
  eventName: KnownEvent,
): (message: unknown) => void {
  return (message: unknown) => {
    if (channels.get(topic) !== entry) return;
    const payload = (message as { payload?: unknown } | null)?.payload;
    eventsReceivedCount++;
    lastEventTimestamp = Date.now();

    // Dedup only near-simultaneous double deliveries (network retransmits).
    // Repeated UPDATEs to the same row (cheer toggles, billing ticks) must
    // pass through — so the key is windowed by time, not memorized forever.
    const id =
      typeof payload === "object" && payload !== null
        ? (payload as { record?: { id?: string }; id?: string }).record?.id ??
          (payload as { id?: string }).id
        : undefined;

    if (typeof id === "string") {
      if (isDuplicateEvent(`${topic}:${eventName}:${id}`)) return;
    }

    // Exact-event listeners
    const exact = entry.listeners.get(eventName);
    if (exact) {
      for (const listener of exact.values()) {
        try {
          listener.handler(payload);
        } catch (err) {
          console.error(`[realtime] handler threw ${topic}:${eventName}`, err);
        }
      }
    }

    // Wildcard listeners
    const wildcard = entry.listeners.get("*");
    if (wildcard) {
      for (const listener of wildcard.values()) {
        try {
          listener.handler(payload);
        } catch (err) {
          console.error(`[realtime] handler threw ${topic}:*`, err);
        }
      }
    }
  };
}

// ─── Public: subscribe ────────────────────────────────────────────────────────

export function subscribe<T = unknown>(
  topic: string,
  event: string,
  handler: (payload: T) => void,
): () => void {
  const sb = getRealtimeClient();
  if (!sb) return () => {};
  const existing = channels.get(topic);
  const entry: ChannelEntry = existing ?? { listeners: new Map(), status: "pending" };
  if (!existing) channels.set(topic, entry);

  let eventMap = entry.listeners.get(event);
  if (!eventMap) {
    eventMap = new Map();
    entry.listeners.set(event, eventMap);
  }
  const listener: Listener = {
    id: nextListenerId(),
    handler: handler as AnyHandler,
  };
  eventMap.set(listener.id, listener);

  if (!existing) {
    updateBroadcastState();
    startBroadcastChannel(topic, entry, sb);
  }

  return () => {
    if (channels.get(topic) !== entry) return;
    const map = entry.listeners.get(event);
    if (!map?.delete(listener.id)) return;
    if (map.size === 0) entry.listeners.delete(event);
    if (entry.listeners.size === 0) {
      channels.delete(topic);
      if (entry.channel) retireChannel(topic, entry.channel);
      updateBroadcastState();
    }
  };
}

// ─── Presence ─────────────────────────────────────────────────────────────────

export interface PresenceHandle<T> {
  unsubscribe: () => void;
  track: (state: T) => void;
  untrack: () => void;
}

interface PresenceEntry {
  channel?: RealtimeChannel;
  readonly syncListeners: Map<string, (state: Record<string, unknown[]>) => void>;
  readonly pendingTrack: Set<() => void>;
  subscribed: boolean;
}

const presenceChannels = new Map<string, PresenceEntry>();

export function subscribePresence<T extends Record<string, unknown>>(
  topic: string,
  key: string,
  onSync: (state: Record<string, T[]>) => void,
  privateTopic = false,
): PresenceHandle<T> {
  const sb = getRealtimeClient();
  if (!sb) {
    return { unsubscribe: () => {}, track: () => {}, untrack: () => {} };
  }

  const fullTopic = privateTopic ? topic : `presence:${topic}`;
  const existing = presenceChannels.get(fullTopic);
  const entry: PresenceEntry = existing ?? {
    syncListeners: new Map(), pendingTrack: new Set(), subscribed: false,
  };
  if (!existing) presenceChannels.set(fullTopic, entry);
  const listenerId = `ps-${++listenerCounter}-${Date.now().toString(36)}`;
  entry.syncListeners.set(listenerId, onSync as (state: Record<string, unknown[]>) => void);

  const autoTrack = () => {
    entry.pendingTrack.delete(autoTrack);
    void entry.channel?.track({ online_at: new Date().toISOString() }).catch(() => {});
  };
  if (entry.subscribed) autoTrack();
  else entry.pendingTrack.add(autoTrack);

  if (!existing) {
    afterChannelRetires(fullTopic, () => {
      if (presenceChannels.get(fullTopic) !== entry) return;
      const channel = sb.channel(fullTopic, { config: { presence: { key }, ...(privateTopic ? { private: true } : {}) } });
      entry.channel = channel;
      channel.on("presence", { event: "sync" }, () => {
        if (presenceChannels.get(fullTopic) !== entry) return;
        const state = channel.presenceState() as Record<string, unknown[]>;
        for (const fn of entry.syncListeners.values()) {
          try { fn(state); }
          catch (err) { console.error("[realtime] presence sync threw:", err); }
        }
      });
      channel.subscribe((status) => {
        if (presenceChannels.get(fullTopic) !== entry) return;
        entry.subscribed = status === "SUBSCRIBED";
        if (entry.subscribed) {
          if (privateTopic && entry.pendingTrack.size === 0) autoTrack();
          for (const track of entry.pendingTrack) track();
        } else if (privateTopic && (status === "CLOSED" || status === "CHANNEL_ERROR" || status === "TIMED_OUT")) {
          for (const listener of entry.syncListeners.values()) listener({});
        }
      });
    });
  }

  let queuedState: T | undefined;
  const trackQueued = () => {
    entry.pendingTrack.delete(trackQueued);
    if (queuedState) void entry.channel?.track(queuedState).catch(() => {});
    queuedState = undefined;
  };

  return {
    track: (state: T) => {
      if (!entry.syncListeners.has(listenerId)) return;
      entry.pendingTrack.delete(autoTrack);
      if (entry.subscribed) void entry.channel?.track(state).catch(() => {});
      else {
        queuedState = state;
        entry.pendingTrack.add(trackQueued);
      }
    },
    untrack: () => {
      if (!entry.syncListeners.has(listenerId)) return;
      queuedState = undefined;
      entry.pendingTrack.delete(autoTrack);
      entry.pendingTrack.delete(trackQueued);
      if (entry.subscribed) void entry.channel?.untrack().catch(() => {});
    },
    unsubscribe: () => {
      if (!entry.syncListeners.delete(listenerId)) return;
      entry.pendingTrack.delete(autoTrack);
      entry.pendingTrack.delete(trackQueued);
      queuedState = undefined;
      if (entry.syncListeners.size === 0) {
        presenceChannels.delete(fullTopic);
        if (entry.channel) retireChannel(fullTopic, entry.channel);
      }
    },
  };
}

// ─── One-shot publish ─────────────────────────────────────────────────────────

async function publishRaw<T = unknown>(
  topic: string,
  event: string,
  payload: T,
): Promise<boolean> {
  const sb = getRealtimeClient();
  if (!sb) return false;

  const channel = sb.channel(topic);
  await channel.subscribe();
  try {
    const result = await channel.send({
      type: "broadcast",
      event,
      payload,
    });
    return result === "ok";
  } catch {
    return false;
  } finally {
    try {
      await sb.removeChannel(channel);
    } catch {
      /* ignore */
    }
  }
}

export async function publish<T = unknown>(
  topic: string,
  event: string,
  payload: T,
): Promise<boolean> {
  if (currentState !== "connected") {
    enqueueOffline(topic, event, payload);
    return false;
  }
  const ok = await publishRaw(topic, event, payload);
  if (ok) {
    eventsSentCount++;
    lastEventTimestamp = Date.now();
  }
  return ok;
}

// ─── Teardown ─────────────────────────────────────────────────────────────────

export function disconnectAll(): void {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  const broadcastEntries = [...channels];
  channels.clear();
  for (const [topic, entry] of broadcastEntries) {
    entry.listeners.clear();
    if (entry.channel) retireChannel(topic, entry.channel);
  }
  const presenceEntries = [...presenceChannels];
  presenceChannels.clear();
  for (const [topic, entry] of presenceEntries) {
    entry.syncListeners.clear();
    entry.pendingTrack.clear();
    if (entry.channel) retireChannel(topic, entry.channel);
  }
  clientSeen.clear();
  offlineQueue.length = 0;
  connectedAt = null;
  LATENCY_SAMPLES.length = 0;
  lastLatencyMs = 0;
  setState("disconnected");
}
