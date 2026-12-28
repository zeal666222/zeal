"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { channels, onConnectionStateChange, useChannel } from "@zeal/realtime";
import { compareMessages, mergeHumanMessages, readMessageBroadcast, type HumanMessage } from "@/lib/chat/human-messages";
import { ATTACHMENT_PLACEHOLDER, type HumanAttachment } from "@/lib/chat/attachment-types";
import type { BillingInfo } from "./useChat";

interface Page { messages: HumanMessage[]; hasMore: boolean }

async function fetchPage(endpoint: string, limit: number, signal: AbortSignal, before?: HumanMessage): Promise<Page> {
  const params = new URLSearchParams({ human: "1", limit: String(limit) });
  if (before) {
    params.set("before", before.createdAt);
    params.set("beforeId", before.id);
  }
  const response = await fetch(`${endpoint}?${params}`, { cache: "no-store", signal });
  if (!response.ok) throw new Error(response.status === 403 ? "This conversation is unavailable." : "Could not load messages.");
  const page = await response.json() as Page;
  if (!Array.isArray(page.messages)) throw new Error("Could not load messages.");
  return page;
}

export function useHumanChat(rawConversationId: string | null, userId: string, pageSize: number, consultant = false) {
  const prefix = consultant ? "/api/consultant-portal/chat" : "/api/chat";
  const conversationId = rawConversationId?.toLowerCase() ?? null;
  const endpoint = conversationId ? `${prefix}/${conversationId}/messages` : null;
  const scope = `${endpoint}:${userId}:${pageSize}`;
  const [activeScope, setActiveScope] = useState(scope);
  const [messages, setMessages] = useState<HumanMessage[]>([]);
  const [isLoading, setIsLoading] = useState(Boolean(endpoint));
  const [hasMore, setHasMore] = useState(false);
  const [isLoadingOlder, setLoadingOlder] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [failedText, setFailedText] = useState<string | null>(null);
  const requests = useRef<{ scope: string; controller: AbortController } | null>(null);
  const olderPending = useRef(false);
  const failedSend = useRef<{ id: string; signature: string } | null>(null);
  const sending = useRef(false);
  const refresh = useRef<() => void>(() => {});
  const refreshAfterEvent = useRef<() => void>(() => {});
  if (activeScope !== scope) {
    setActiveScope(scope);
    setMessages([]);
    setIsLoading(Boolean(endpoint));
    setHasMore(false);
    setLoadingOlder(false);
    setHistoryError(null);
    setIsSending(false);
    setFailedText(null);
  }

  useChannel({
    channel: conversationId ? channels.roomMessages(conversationId) : null,
    event: "INSERT",
    onMessage: (payload) => {
      const message = readMessageBroadcast(payload);
      if (message?.conversationId === conversationId) {
        setMessages((previous) => mergeHumanMessages(previous, [message]));
        refreshAfterEvent.current();
      }
    },
  });

  useEffect(() => {
    if (!endpoint) return;
    const controller = new AbortController();
    const { signal } = controller;
    requests.current = { scope, controller };
    olderPending.current = false;
    failedSend.current = null;
    sending.current = false;
    let initialized = false;
    let inFlight = false;
    let checkpoint: HumanMessage | undefined;
    let recovery: { newest: HumanMessage; before: HumanMessage } | undefined;
    let nextRecovery: number | undefined;
    let eventTimer: number | undefined;
    let refreshPending = false;

    const sync = async () => {
      if (inFlight || signal.aborted || document.visibilityState === "hidden") return;
      inFlight = true;
      try {
        // Advance the checkpoint only after reaching the previous confirmed
        // window. Broadcasts can arrive across a gap, so they never advance it.
        for (let pages = 0; pages < 5; pages++) {
          const page = await fetchPage(endpoint, pageSize, signal, recovery?.before);
          if (signal.aborted) return;
          setMessages((previous) => mergeHumanMessages(previous, page.messages));
          const newest = recovery?.newest ?? page.messages.at(-1);
          const oldest = page.messages[0];
          if (!initialized) {
            setHasMore(page.hasMore);
            initialized = true;
            checkpoint = newest;
            break;
          }
          if (!newest || !oldest || !page.hasMore || (checkpoint && compareMessages(oldest, checkpoint) <= 0)) {
            if (newest && (!checkpoint || compareMessages(newest, checkpoint) > 0)) checkpoint = newest;
            recovery = undefined;
            break;
          }
          recovery = { newest, before: oldest };
        }
        setHistoryError(null);
        if (recovery) nextRecovery = window.setTimeout(trigger, 500);
      } catch (error) {
        if (!signal.aborted) setHistoryError(error instanceof Error ? error.message : "Could not load messages.");
      } finally {
        inFlight = false;
        if (!signal.aborted) setIsLoading(false);
        if (refreshPending && !signal.aborted) {
          refreshPending = false;
          refreshAfterEvent.current();
        }
      }
    };

    const trigger = () => {
      window.clearTimeout(nextRecovery);
      void sync();
    };
    refresh.current = trigger;
    refreshAfterEvent.current = () => {
      window.clearTimeout(eventTimer);
      eventTimer = window.setTimeout(() => {
        if (inFlight) refreshPending = true;
        else trigger();
      }, 150);
    };
    trigger();
    const timer = window.setInterval(trigger, 15_000);
    window.addEventListener("online", trigger);
    document.addEventListener("visibilitychange", trigger);
    const unsubscribe = onConnectionStateChange((state) => {
      if (state === "connected") trigger();
    });
    return () => {
      controller.abort();
      refresh.current = () => {};
      refreshAfterEvent.current = () => {};
      window.clearInterval(timer);
      window.clearTimeout(nextRecovery);
      window.clearTimeout(eventTimer);
      unsubscribe();
      window.removeEventListener("online", trigger);
      document.removeEventListener("visibilitychange", trigger);
    };
  }, [endpoint, pageSize, scope]);

  const loadOlder = useCallback(async () => {
    const signal = requests.current?.scope === scope ? requests.current.controller.signal : undefined;
    const oldest = messages.find((message) => !message._optimistic);
    if (!endpoint || !signal || signal.aborted || !oldest || !hasMore || olderPending.current) return false;
    olderPending.current = true;
    setLoadingOlder(true);
    try {
      const page = await fetchPage(endpoint, pageSize, signal, oldest);
      if (signal.aborted) return false;
      setMessages((previous) => mergeHumanMessages(previous, page.messages));
      setHasMore(page.hasMore);
      setHistoryError(null);
      return page.messages.length > 0;
    } catch {
      if (!signal.aborted) setHistoryError("Could not load older messages. Try Load older messages again.");
      return false;
    } finally {
      if (!signal.aborted) {
        olderPending.current = false;
        setLoadingOlder(false);
      }
    }
  }, [endpoint, hasMore, messages, pageSize, scope, setHasMore, setHistoryError, setLoadingOlder, setMessages]);

  const send = useCallback(async (text: string, acceptedRatePaise?: number,
    attachments: HumanAttachment[] = []): Promise<{ billing?: BillingInfo } | undefined> => {
    const content = text.trim();
    const signal = requests.current?.scope === scope ? requests.current.controller.signal : undefined;
    if ((!content && !attachments.length) || !conversationId || !endpoint || !signal || signal.aborted || sending.current) return;
    const attachmentIds = attachments.map(({ id }) => id).sort();
    const signature = JSON.stringify([content, attachmentIds]);
    const messageId = failedSend.current?.signature === signature ? failedSend.current.id : crypto.randomUUID();
    sending.current = true;
    setIsSending(true);
    setFailedText(null);
    setMessages((previous) => previous.some((message) => message.id === messageId) ? previous : mergeHumanMessages(previous, [{
      id: messageId, conversationId, senderId: userId, content: content || ATTACHMENT_PLACEHOLDER,
      type: "text", createdAt: new Date().toISOString(), _optimistic: true,
    }]));
    try {
      const response = await fetch(endpoint, {
        method: "POST", signal, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content, messageId, acceptedRatePaise, attachmentIds }),
      });
      const result = await response.json().catch(() => null) as { message?: HumanMessage; billing?: BillingInfo; error?: string; available?: number; required?: number } | null;
      if (signal.aborted) return;
      if (!consultant && (response.status === 402 || result?.billing?.error === "resume_required")) {
        setMessages((previous) => previous.filter((message) => message.id !== messageId || !message._optimistic));
        return { billing: result?.billing ?? { success: false, error: "insufficient_balance", available: result?.available, required: result?.required } };
      }
      if (!response.ok || !result?.message || result.message.id !== messageId) {
        throw new Error(result?.error ?? "Could not confirm the message was sent.");
      }
      const confirmed = result.message;
      setMessages((previous) => mergeHumanMessages(previous, [confirmed]));
      failedSend.current = null;
      return { billing: result.billing };
    } catch (error) {
      if (signal.aborted) return;
      setMessages((previous) => previous.filter((message) => message.id !== messageId || !message._optimistic));
      failedSend.current = { id: messageId, signature };
      setFailedText(content);
      refresh.current();
      throw error;
    } finally {
      if (!signal.aborted) {
        sending.current = false;
        setIsSending(false);
      }
    }
  }, [consultant, conversationId, endpoint, scope, setFailedText, setIsSending, setMessages, userId]);

  const reload = useCallback(() => refresh.current(), []);
  return { messages, isLoading, isSending, hasMore, isLoadingOlder, historyError, failedText, send, loadOlder, reload };
}
