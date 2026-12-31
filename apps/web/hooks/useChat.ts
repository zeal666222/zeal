"use client";

// ═══════════════════════════════════════════════════════════════════════════════
// useChat — Conversation messages with realtime + optimistic sends
// Liveness sources (merged, deduped by message id):
//   1. room:{id}:messages broadcast channel (@zeal/realtime)  — human rooms
//   2. the AI room's Cloudflare Durable Object socket         — AI rooms
//   3. AI SSE stream events (userMessageId / delta / filler / done+message)
//   4. Background poll (guaranteed fallback when neither socket is live)
// ═══════════════════════════════════════════════════════════════════════════════

import {useCallback, useEffect, useRef, useState} from "react";
import {useChannel, useConnection, channels, type BroadcastChange} from "@zeal/realtime";
import {isAiConversationId} from "@/lib/chat/conversation-id";
import {acceptConsentEvent, hideWithdrawnChartReplies} from "@/lib/chat/private-kundali";
import {useWorkerRoom} from "@/hooks/use-worker-room";
import {useHumanChat} from "@/hooks/use-human-chat";
import type { HumanAttachment } from "@/lib/chat/attachment-types";

/** A reply stream that sends nothing for this long is treated as lost: the request is cancelled and retried. */
export const STREAM_IDLE_MS = 30_000;

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string | null;
  content: string;
  type: string;
  createdAt: string;
  attachments?: HumanAttachment[];
  editedAt?: string | null;
  deletedAt?: string | null;
  metadata?: Record<string, unknown> | null;
  _optimistic?: boolean;
  _clientKey?: string;
}

/** Result of auto_start_chat_billing, surfaced by send()/sendToAI(). */
export interface BillingInfo {
  success: boolean;
  sessionId?: string;
  rate?: number;
  isAI?: boolean;
  free?: boolean;
  reused?: boolean;
  error?: string;
  required?: number;
  available?: number;
}

/** Persona-aware "thinking out loud" phase emitted before the first token. */
export interface StageEvent {
  index: number;
  key: string;
  label: string;
  total: number;
}

/** Persona-tuned follow-up chip surfaced on the AI's `done` event. */
export interface Suggestion {
  label: string;
  prompt: string;
  icon?: "sparkle" | "chart" | "heart" | "briefcase" | "moon" | "clock";
}

/** What the worker knows about the seeker after a turn that carried birth data. */
export interface ProfileUpdate {
  revision?: number;
  hasBirthData: boolean;
  chartStale: boolean;
  missing: Array<"name" | "dob" | "pob">;
}

/** Tarot spread drawn by the worker — cards are revealed one by one in the UI. */
export interface TarotSpreadEvent {
  type: "tarot_spread";
  spread: string;
  spreadName: string;
  cards: Array<{
    id: string;
    name: string;
    arcana: "major" | "minor";
    suit?: string;
    symbol: string;
    keywords: string[];
    upright: string;
    reversed: string;
    guidance: string;
    isReversed: boolean;
    position: string;
  }>;
  userMessage: string;
}

interface MessageRow {
  id?: string;
  conversationId?: string;
  senderId?: string | null;
  content?: string;
  type?: string;
  createdAt?: string;
}

interface UseChatOptions {
  conversationId: string | null;
  currentUserId: string;
  pageSize?: number;
  /** Background poll interval in ms. 0 disables polling. */
  pollMs?: number;
  isAI?: boolean;
  privateKundali?: boolean;
}

export function useChat({
  conversationId,
  currentUserId,
  pageSize = 50,
  pollMs = 15_000,
  isAI = false,
  privateKundali = false,
}: UseChatOptions) {
  const humanRoom = !isAI && !isAiConversationId(conversationId);
  const humanChat = useHumanChat(humanRoom ? conversationId : null, currentUserId, pageSize);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoading, setIsLoading] = useState(!!conversationId);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const scope = JSON.stringify([conversationId, currentUserId, pageSize]);
  const [activeScope, setActiveScope] = useState(scope);
  if (activeScope !== scope) {
    setActiveScope(scope);
    setMessages([]);
    setIsLoading(Boolean(conversationId));
    setHasMore(false);
    setIsLoadingOlder(false);
    setError(null);
  }
  const seenIds = useRef<Set<string>>(new Set());
  const olderRequest = useRef<AbortController | null>(null);

  const mergeIncoming = useCallback((incoming: ChatMessage) => {
    if (seenIds.current.has(incoming.id)) return;
    seenIds.current.add(incoming.id);
    setMessages((prev) => {
      const optimistic = prev.find(
        (m) => m._optimistic && m.content === incoming.content && m.senderId === incoming.senderId,
      );
      const confirmed = optimistic ? { ...incoming, _clientKey: optimistic._clientKey ?? optimistic.id } : incoming;
      const cleaned = optimistic ? prev.filter(
        (m) => !(m._optimistic && m.content === incoming.content && m.senderId === incoming.senderId),
      ) : prev;
      const timestamps = new Map<string, number>();
      const timestamp = (value: string) => {
        let time = timestamps.get(value);
        if (time === undefined) {
          time = Date.parse(value);
          timestamps.set(value, time);
        }
        return time;
      };
      return [...cleaned, confirmed].sort((a, b) => timestamp(a.createdAt) - timestamp(b.createdAt));
    });
  }, []);

  // ─── Initial fetch ────────────────────────────────────────────────────────
  useEffect(() => {
    if (!conversationId || humanRoom) return;
    const controller = new AbortController();
    seenIds.current = new Set();

    fetch(`/api/chat/${conversationId}/messages?limit=${pageSize}`, { cache: "no-store", signal: controller.signal })
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((data: { messages?: ChatMessage[]; hasMore?: boolean }) => {
        if (controller.signal.aborted) return;
        const list = data.messages ?? [];
        list.forEach((m) => seenIds.current.add(m.id));
        setMessages(list);
        setHasMore(!!data.hasMore && list.length > 0);

      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Failed to load");
      })
      .finally(() => { if (!controller.signal.aborted) setIsLoading(false); });

    return () => controller.abort();
  }, [conversationId, currentUserId, humanRoom, pageSize, reloadKey]);

  // ─── Realtime broadcast (human rooms) ─────────────────────────────────────
  // Which transport owns this room is decided by the id, not a lookup: the
  // worker mints AI rooms as `ai-<uuid>`, so Supabase never sees their turns.
  const aiRoom = isAI && isAiConversationId(conversationId);
  useChannel<BroadcastChange<MessageRow>>({
    channel: conversationId && !aiRoom && !humanRoom ? channels.roomMessages(conversationId) : null,
    event: "*",
    onMessage: (payload) => {
      if (payload?.type !== "INSERT") return;
      const record = payload.record;
      if (!record?.id || !record.content) return;
      mergeIncoming({
        id: record.id,
        conversationId: record.conversationId ?? conversationId ?? "",
        senderId: record.senderId ?? null,
        content: record.content,
        type: record.type ?? "text",
        createdAt: record.createdAt ?? new Date().toISOString(),
      });
    },
  });

  // ─── Cloudflare room socket (AI rooms) ────────────────────────────────────
  // Supabase realtime cannot carry these: the transcript lives in the worker's
  // D1, and the worker publishes each persisted turn straight into the room's
  // Durable Object. Same merge path, so the sender's other tabs stay live too.
  const [profileEvent, setProfileEvent] = useState<{ room: string | null; revision: number }>();
  // BUG-001: the room's chart consent, from the reply stream or another tab. `seq` makes each event a new value.
  const [consentEvent, setConsentEvent] = useState<{ room: string | null; refused: boolean; seq: number; version: number }>();
  // The latest consent version seen in this room; sent with each turn so the worker can tell a stale grant.
  const consentVersion = useRef<{ room: string | null; version: number; refused?: boolean }>({ room: null, version: -1 });
  const applyChartConsent = useCallback((refused: boolean, version?: number) => {
    const known = consentVersion.current.room === conversationId ? consentVersion.current : { version: -1, refused: undefined };
    const accepted = acceptConsentEvent(known.version, { refused, version });
    if (!accepted) return; // a stale event: an older version than one already seen
    // The same state again (e.g. the chart panel reporting the version it was read under) changes nothing.
    if (typeof version === "number" && accepted.version === known.version && accepted.refused === known.refused) return;
    consentVersion.current = { room: conversationId, version: accepted.version, refused: accepted.refused };
    setConsentEvent((prior) => ({ room: conversationId, refused: accepted.refused, seq: (prior?.seq ?? 0) + 1, version: accepted.version }));
    if (accepted.refused) setMessages((prev) => hideWithdrawnChartReplies(prev));
  }, [conversationId]);
  const { connected: roomLive } = useWorkerRoom({
    conversationId,
    enabled: aiRoom,
    onChartConsent: applyChartConsent,
    onProfileInvalidated: (revision) => setProfileEvent((prior) =>
      prior?.room === conversationId && prior.revision >= revision ? prior : { room: conversationId, revision }),
    onMessage: (raw) => {
      const record = raw as MessageRow;
      if (!record?.id || !record.content) return;
      mergeIncoming({
        id: record.id,
        conversationId: record.conversationId ?? conversationId ?? "",
        senderId: record.senderId ?? null,
        content: record.content,
        type: record.type ?? "text",
        createdAt: record.createdAt ?? new Date().toISOString(),
      });
    },
  });

  // ─── Background poll fallback ─────────────────────────────────────────────
  // Only polls while the room's own socket is NOT connected — broadcasts are the
  // primary transport, the poll is the guaranteed fallback, and an idle 15s
  // fetch per open chat is exactly the waterfall load we avoid when live.
  // AI rooms have no Supabase channel at all, so they key off the DO socket.
  const connection = useConnection();
  useEffect(() => {
    if (!conversationId || humanRoom || pollMs <= 0) return;
    if (aiRoom ? roomLive : connection === "connected") return;
    const controller = new AbortController();
    let inFlight = false;
    const tick = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const r = await fetch(`/api/chat/${conversationId}/messages?limit=${pageSize}`, { cache: "no-store", signal: controller.signal });
        if (!r.ok || controller.signal.aborted) return;
        const data = (await r.json()) as { messages?: ChatMessage[] };
        for (const m of data.messages ?? []) {
          if (!controller.signal.aborted && m.id && !seenIds.current.has(m.id)) mergeIncoming(m);
        }
      } catch { /* transient — retry on next tick */ }
      finally { inFlight = false; }
    };
    void tick();
    const id = setInterval(() => { void tick(); }, pollMs);
    return () => { controller.abort(); clearInterval(id); };
  }, [conversationId, pageSize, pollMs, mergeIncoming, connection, aiRoom, humanRoom, roomLive]);

  // ─── send (user-to-user) ──────────────────────────────────────────────────
  const send = useCallback(
    async (content: string): Promise<{ billing?: BillingInfo } | undefined> => {
      const trimmed = content.trim();
      if (!trimmed || !conversationId) return undefined;

      const tempId = `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const optimistic: ChatMessage = {
        id: tempId,
        conversationId,
        senderId: currentUserId,
        content: trimmed,
        type: "text",
        createdAt: new Date().toISOString(),
        _optimistic: true,
      };

      setMessages((prev) => [...prev, optimistic]);
      setIsSending(true);
      setError(null);

      try {
        const res = await fetch(`/api/chat/${conversationId}/messages`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content: trimmed }),
        });
        if (res.status === 402) {
          // Blocked by the billing gate: the message was NOT persisted. Drop the
          // optimistic bubble and hand the wallet-gate info back to the caller.
          const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
          setMessages((prev) => prev.filter((m) => m.id !== tempId));
          return {
            billing: (body.billing as BillingInfo) ?? {
              success: false,
              error: "insufficient_balance",
              required: Number(body.required ?? 0),
              available: Number(body.available ?? 0),
            },
          };
        }
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error((body as { error?: string })?.error || `HTTP ${res.status}`);
        }
        const { message, billing } = (await res.json()) as {
          message: ChatMessage;
          billing?: BillingInfo;
        };
        if (message?.id) {
          seenIds.current.add(message.id);
          setMessages((prev) => prev.map((m) => (m.id === tempId ? { ...message, _optimistic: false, _clientKey: m._clientKey ?? tempId } : m)));
        }
        return { billing };
      } catch (err) {
        setMessages((prev) => prev.filter((m) => m.id !== tempId));
        setError(err instanceof Error ? err.message : "Failed to send");
        throw err;
      } finally {
        setIsSending(false);
      }
    },
    [conversationId, currentUserId],
  );

  // ─── sendToAI (streaming) ─────────────────────────────────────────────────
  // Requests still streaming for this room. Closing the chat screen (or moving to another room) aborts them, so a
  // stalled stream cannot outlive the screen that started it.
  const inFlightRequests = useRef(new Set<AbortController>());
  useEffect(() => {
    const live = inFlightRequests.current;
    return () => {
      for (const ctrl of live) ctrl.abort();
      live.clear();
    };
  }, [conversationId]);

  interface SendToAIHandlers {
    onDelta: (acc: string) => void;
    onFiller?: (filler: string) => void;
    onBilling?: (billing: BillingInfo) => void;
    onStage?: (stage: StageEvent) => void;
    /** Optional uploaded AI chat attachment IDs (max 5). */
    attachmentIds?: string[];
    onStageDone?: () => void;
    onSuggestions?: (suggestions: Suggestion[]) => void;
    /** The turn contained birth details the worker just saved to this seeker's
     *  profile — the intake form can retire itself. */
    onProfileUpdated?: (update: ProfileUpdate) => void;
    /** Opener turn included birth data for client-side chart rendering. */
    onKundaliChart?: (birth: {
      name?: string;
      dob: string;
      tob: string;
      pob: string;
      latitude?: number;
      longitude?: number;
      timezone?: string;
    }) => void;
    onPrivateKundali?: () => void;
    /** Worker drew tarot cards — client renders the interactive spread. */
    onTarotSpread?: (spread: TarotSpreadEvent) => void;
    /** Optional external AbortSignal so Stop Generation aborts the active fetch. */
    signal?: AbortSignal;
  }

  const sendToAI = useCallback(
    async (consultantId: string, content: string, handlers: SendToAIHandlers | ((acc: string) => void), retryCount = 0, isOpener = false) => {
      const onDelta = typeof handlers === "function" ? handlers : handlers.onDelta;
      const onFiller = typeof handlers === "function" ? undefined : handlers.onFiller;
      const onBilling = typeof handlers === "function" ? undefined : handlers.onBilling;
      const onStage = typeof handlers === "function" ? undefined : handlers.onStage;
      const rawAttachmentIds = typeof handlers === "function" ? undefined : handlers.attachmentIds;
      const attachmentIds = Array.isArray(rawAttachmentIds)
        ? [...new Set(rawAttachmentIds.filter((id) => typeof id === "string" && id.trim().length > 0))].slice(0, 5)
        : undefined;
      const onStageDone = typeof handlers === "function" ? undefined : handlers.onStageDone;
      const onSuggestions = typeof handlers === "function" ? undefined : handlers.onSuggestions;
      const onProfileUpdated = typeof handlers === "function" ? undefined : handlers.onProfileUpdated;
      const onPrivateKundali = typeof handlers === "function" ? undefined : handlers.onPrivateKundali;
      const onKundaliChart = typeof handlers === "function" ? undefined : handlers.onKundaliChart;
      const onTarotSpread = typeof handlers === "function" ? undefined : handlers.onTarotSpread;
      const externalSignal = typeof handlers === "function" ? undefined : handlers.signal;

      const trimmed = content.trim();
      if ((!trimmed && !isOpener) || !conversationId || !consultantId) return;

      const turnId = crypto.randomUUID();
      const tempId = `tmp-${turnId}`;
      const startedAt = performance.now();
      // The seeker sees the original text they typed for this session; the server keeps a minimized copy.
      const hasAttachmentSyntax = /!?\[[^\]\n]{0,240}\]\(\s*(?:https?:\/\/|\/)[^\s)]+\)|<\s*(?:img|attachment|image)\b/iu.test(trimmed);
      if (!isOpener) {
        const optimistic: ChatMessage = {
          id: tempId,
          conversationId,
          senderId: currentUserId,
          content: privateKundali || (isAI && hasAttachmentSyntax) ? "…" : trimmed,
          type: "text",
          createdAt: new Date().toISOString(),
          _optimistic: true,
        };
        setMessages((prev) => [...prev, optimistic]);
      }
      setIsSending(true);
      setError(null);

      const MAX_RETRIES = 2;
      const abortCtrl = new AbortController();
      inFlightRequests.current.add(abortCtrl);

      // Publish the first text immediately, then batch chunks. The timer only
      // runs while text is pending, and completion always flushes the tail.
      const updateInterval = 64;
      let pending = "";
      let revealed = "";
      let lastPublished = -Infinity;
      let revealTimer: ReturnType<typeof setTimeout> | null = null;
      const flushReveal = () => {
        if (revealTimer !== null) clearTimeout(revealTimer);
        revealTimer = null;
        if (!pending) return;
        revealed += pending;
        pending = "";
        lastPublished = performance.now();
        onDelta(revealed);
      };
      const publishDelta = (delta: string) => {
        pending += delta;
        if (revealTimer !== null) return;
        const remaining = updateInterval - (performance.now() - lastPublished);
        if (remaining <= 0) flushReveal();
        else revealTimer = setTimeout(flushReveal, remaining);
      };

      try {
        let progressed = false;
        let idempotent = false;

        const attempt = async (): Promise<void> => {
          // Each attempt has its own controller, aborted when the screen closes or when nothing arrives for
          // STREAM_IDLE_MS. A stall is reported as an ordinary network failure (no HTTP status), so it goes through
          // the retry and transcript-reload recovery below; closing the screen stays an AbortError and ends quietly.
          const attemptCtrl = new AbortController();
          let idleTimer: ReturnType<typeof setTimeout> | null = null;
          let rejectWait: ((reason: unknown) => void) | null = null;
          const interrupted = new Promise<never>((_, reject) => { rejectWait = reject; });
          interrupted.catch(() => {});
          const onClose = () => {
            attemptCtrl.abort();
            rejectWait?.(new DOMException("The chat screen closed", "AbortError"));
          };
          const armIdle = () => {
            if (idleTimer !== null) clearTimeout(idleTimer);
            idleTimer = setTimeout(() => {
              // Reject first, so the waiting race settles with the stall (retryable) and not with the AbortError
              // that aborting the fetch raises a moment later.
              rejectWait?.(new Error(`Chat stream stalled: no data for ${STREAM_IDLE_MS / 1000} s`));
              attemptCtrl.abort();
            }, STREAM_IDLE_MS);
          };
          if (abortCtrl.signal.aborted) throw new DOMException("The chat screen closed", "AbortError");
          abortCtrl.signal.addEventListener("abort", onClose, { once: true });
          const until = <T,>(pending: Promise<T>) => Promise.race([pending, interrupted]);
          armIdle();
          try {
          const headers: Record<string, string> = { "Content-Type": "application/json" };
          if (externalSignal) {
            if (externalSignal.aborted) attemptCtrl.abort();
            else externalSignal.addEventListener("abort", () => attemptCtrl.abort(), { once: true });
          }

          const res = await until(fetch(`/api/chat/ai/${consultantId}`, {
            method: "POST",
            headers,
            body: JSON.stringify({ conversationId, content: trimmed, opener: isOpener, turnId,
              ...(attachmentIds && attachmentIds.length > 0 ? { attachmentIds } : {}),
              ...(consentVersion.current.room === conversationId && consentVersion.current.version >= 0
                ? { consentVersion: consentVersion.current.version } : {}) }),
            signal: attemptCtrl.signal,
          }));
          if (!res.ok || !res.body) {
            const body = await until(res.json()).catch((err: unknown) => {
              if ((err as { name?: string }).name === "AbortError" || String((err as Error)?.message).startsWith("Chat stream stalled")) throw err;
              return {};
            }) as {
              error?: string; code?: string; required?: number; available?: number;
            };
            if (body?.code === "insufficient_balance" && onBilling) {
              onBilling({
                success: false,
                error: "insufficient_balance",
                required: body.required,
                available: body.available,
              });
            }
            const httpErr = new Error(body?.error || `HTTP ${res.status}`) as Error & { httpStatus?: number; code?: string; retryAfter?: number };
            httpErr.httpStatus = res.status;
            httpErr.code = body.code;
            httpErr.retryAfter = Number(res.headers.get("Retry-After")) || undefined;
            throw httpErr;
          }
          idempotent = res.headers.get("X-Zeal-Turn-Idempotency") === "1";
          const reader = res.body.getReader();
          interrupted.catch(() => { void reader.cancel().catch(() => {}); });
          const decoder = new TextDecoder();
          let buffer = "";
          let acc = "";
          let finalMessage: ChatMessage | null = null;
          let gotDoneEvent = false;
          let wasTruncated = false;
          while (true) {
            const { done, value } = await until(reader.read());
            armIdle();
            buffer += done ? decoder.decode() + "\n" : decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() ?? "";
            for (const line of lines) {
              if (!line.startsWith("data: ")) continue;
              const data = line.slice(6);
              if (!data || data === "[DONE]") continue;
              let streamError: string | undefined;
              try {
                const parsed = JSON.parse(data) as {
                  type?: string;
                  refused?: boolean;
                  version?: number;
                  error?: string;
                  birth?: {
                    name?: string;
                    dob: string;
                    tob: string;
                    pob: string;
                    latitude?: number;
                    longitude?: number;
                    timezone?: string;
                  };
                  delta?: string;
                  filler?: string;
                  userMessageId?: string;
                  userMessageContent?: string;
                  billing?: BillingInfo;
                  stage?: StageEvent;
                  stageDone?: boolean;
                  done?: boolean;
                  message?: ChatMessage | null;
                  fullText?: string;
                  truncated?: boolean;
                  suggestions?: Suggestion[];
                  profileUpdated?: ProfileUpdate;
                };
                if (typeof parsed.error === "string") streamError = parsed.error;
                if (parsed.type === "chart_consent" && typeof parsed.refused === "boolean") applyChartConsent(parsed.refused, parsed.version);
                if (parsed.type === "kundali_chart") {
                  if (onPrivateKundali) onPrivateKundali();
                  else if (parsed.birth) onKundaliChart?.(parsed.birth);
                }
                if (parsed.type === "tarot_spread" && onTarotSpread) {
                  onTarotSpread(parsed as unknown as TarotSpreadEvent);
                }
                if (parsed.userMessageId) {
                  progressed = true;
                  seenIds.current.add(parsed.userMessageId);
                  setMessages((prev) => prev.some((m) => m.id === parsed.userMessageId)
                    ? prev.filter((m) => m.id !== tempId)
                    : prev.map((m) => m.id === tempId
                      ? { ...m, id: parsed.userMessageId!, content: hasAttachmentSyntax ? parsed.userMessageContent ?? trimmed : trimmed, _optimistic: false, _clientKey: m._clientKey ?? tempId } : m));
                }
                if (parsed.billing && onBilling) onBilling(parsed.billing);
                if (parsed.profileUpdated && onProfileUpdated) onProfileUpdated(parsed.profileUpdated);
                if (parsed.filler && !acc) onFiller?.(parsed.filler);
                if (parsed.stage && onStage) onStage(parsed.stage);
                if (parsed.stageDone && onStageDone) onStageDone();
                if (parsed.delta) {
                  progressed = true;
                  acc += parsed.delta;
                  publishDelta(parsed.delta);
                }
                if (parsed.done) {
                  gotDoneEvent = true;
                  wasTruncated = !!parsed.truncated;
                  if (parsed.message) finalMessage = parsed.message;
                  if (onSuggestions && Array.isArray(parsed.suggestions) && parsed.suggestions.length) {
                    onSuggestions(parsed.suggestions);
                  }
                }
              } catch { /* malformed chunk — skip */ }
              if (streamError) {
                void reader.cancel().catch(() => {});
                throw new Error(streamError);
              }
            }
            if (done || gotDoneEvent) break;
          }
          if (!gotDoneEvent) throw new Error("Chat stream ended before the final message");
          void reader.cancel().catch(() => {});
          flushReveal();

          if (wasTruncated && acc) {
            onDelta(revealed + "\n\n_(Response was cut short — tap send again to continue)_");
          }

          if (finalMessage?.id) {
            mergeIncoming(finalMessage);
            requestAnimationFrame(() => requestAnimationFrame(() => {
              performance.clearMeasures("zeal-chat-final-display");
              performance.measure("zeal-chat-final-display", { start: startedAt, end: performance.now() });
            }));
          } else if (acc) {
            setTimeout(() => setReloadKey((k) => k + 1), 500);
          }
          } finally {
            if (idleTimer !== null) clearTimeout(idleTimer);
            abortCtrl.signal.removeEventListener("abort", onClose);
          }
        };

        for (let attempt_num = 0; attempt_num <= MAX_RETRIES; attempt_num++) {
          try {
            await attempt();
            break;
          } catch (err) {
            if ((err as { name?: string }).name === "AbortError") break;
            const { httpStatus: status, code, retryAfter } = err as { httpStatus?: number; code?: string; retryAfter?: number };
            const retryable = code === "turn_in_progress" || ((!progressed || idempotent)
              && (status === undefined || status === 408 || status === 429 || status >= 500));
            if (retryable && attempt_num < MAX_RETRIES) {
              if (revealTimer !== null) clearTimeout(revealTimer);
              revealTimer = null;
              pending = "";
              revealed = "";
              lastPublished = -Infinity;
              await new Promise((r) => setTimeout(r, Math.min(2000, (retryAfter ?? attempt_num + 1) * 1000)));
              continue;
            }
            if (progressed) {
              flushReveal();
              setTimeout(() => setReloadKey((k) => k + 1), 500);
              break;
            }
            const msg = status === 401
              ? "Reconnecting — your session is refreshing."
              : status === 402 ? "Insufficient balance for this session."
              : status === 404 ? "This AI consultant is currently unavailable."
              : status === 409 ? (err instanceof Error && err.message && !err.message.startsWith("HTTP ") ? err.message : "This AI consultant is not available for free chat right now.")
              : status === 429 ? "Too many messages — wait a moment and try again."
              : status && status >= 500 ? "AI service is busy — please try again in a few seconds."
              : "I'm having trouble connecting right now. Please try again in a moment.";
            flushReveal();
            onDelta(msg);
            // A 401 from the proxy is almost always a transient @supabase/ssr
            // cookie hydration issue on Vercel's route handlers, not a real
            // logout — the user just sent a message, they *are* signed in.
            // Nudge the client to refresh, then retry once silently.
            if (status === 401 && attempt_num < MAX_RETRIES) {
              try { await fetch("/api/users/me/profile", { cache: "no-store" }); } catch { /* ignore */ }
              await new Promise((r) => setTimeout(r, 400));
              progressed = false;
              revealed = "";
              pending = "";
              lastPublished = -Infinity;
              continue;
            }
          }
        }
      } catch (err) {
        if ((err as { name?: string }).name === "AbortError") return;
        setMessages((prev) => prev.filter((m) => m.id !== tempId));
        setError(err instanceof Error ? err.message : "AI chat failed");
      } finally {
        if (revealTimer !== null) clearTimeout(revealTimer);
        inFlightRequests.current.delete(abortCtrl);
        setIsSending(false);
      }
    },
    [conversationId, currentUserId, mergeIncoming, applyChartConsent],
  );

  // ─── Load-older pagination (human rooms) ──────────────────────────────────
  // Fetches the page strictly older than the oldest held message and prepends
  // it. The caller restores scroll offset so history scrolls in place.
  useEffect(() => {
    return () => {
      olderRequest.current?.abort();
      olderRequest.current = null;
    };
  }, [conversationId, currentUserId, pageSize, reloadKey, privateKundali]);

  const loadOlder = useCallback(async (): Promise<boolean> => {
    if (!conversationId || olderRequest.current || messages.length === 0) return false;
    const oldest = messages[0];
    if (!oldest || oldest._optimistic) return false;
    const controller = new AbortController();
    olderRequest.current = controller;
    setIsLoadingOlder(true);
    try {
      const r = await fetch(
        `/api/chat/${conversationId}/messages?limit=${pageSize}&before=${encodeURIComponent(oldest.createdAt)}`,
        { cache: "no-store", signal: controller.signal },
      );
      if (!r.ok || controller.signal.aborted) return false;
      const data = (await r.json()) as { messages?: ChatMessage[]; hasMore?: boolean };
      if (controller.signal.aborted) return false;
      const older = (data.messages ?? []).filter((m) => m.id && !seenIds.current.has(m.id));
      older.forEach((m) => seenIds.current.add(m.id));
      if (older.length > 0) {
        setMessages((prev) => [...older, ...prev]);
      }
      setHasMore(!!data.hasMore && older.length > 0);
      return older.length > 0;
    } catch {
      return false;
    } finally {
      if (olderRequest.current === controller) {
        olderRequest.current = null;
        setIsLoadingOlder(false);
      }
    }
  }, [conversationId, messages, pageSize]);

  const retry = useCallback(() => {
    if (!conversationId) return;
    setIsLoading(true);
    setError(null);
    setIsLoadingOlder(false);
    setReloadKey((key) => key + 1);
  }, [conversationId]);
  return humanRoom
    ? { ...humanChat, error: humanChat.historyError, retry: humanChat.reload, sendToAI, roomLive, profileEvent, consentEvent, noteChartConsent: applyChartConsent }
    : { messages, isLoading, isSending, error, hasMore, isLoadingOlder, loadOlder, send, sendToAI, retry, roomLive, profileEvent, consentEvent, noteChartConsent: applyChartConsent, historyError: null, failedText: null };
}
