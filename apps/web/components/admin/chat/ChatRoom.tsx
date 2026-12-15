"use client";
// ═══════════════════════════════════════════════════════════════════════════════
// Admin ChatRoom — human + AI conversations
// ═══════════════════════════════════════════════════════════════════════════════
// Enterprise patterns:
//   • Streaming cursor with AbortController cancel button
//   • Friendly error mapping (no raw provider text)
//   • Connection-aware (uses useConnection if available)
//   • Keyboard shortcuts (Enter to send, Esc to cancel)
//   • Auto-scroll with bottom anchor
// ═══════════════════════════════════════════════════════════════════════════════

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, CheckCheck, Loader2, RefreshCw, Send, ShieldCheck,
  Sparkles, Square } from "lucide-react";
import { useChat } from "@/hooks/admin/admin-useChat";
import { useTyping } from "@/hooks/useTyping";
import { useHumanChatReceipts } from "@/hooks/use-human-chat-receipts";
import { useHumanAttachments } from "@/hooks/use-human-attachments";
import { AttachmentDrafts, AttachmentPicker, HumanAttachments } from "@/components/chat/HumanAttachments";
import { useAuth } from "@/components/providers/SupabaseAuthProvider";
import { humanMessageText } from "@/lib/chat/attachment-types";
import { hasSeenMessage } from "@/lib/chat/human-messages";
import type { ChatMessage } from "@/types/chat-admin";
import { cn } from "@zeal/ui";

// ─── Friendly error mapping ──────────────────────────────────────────────────
// Never expose provider text, status codes, or stack traces to the user.
function friendlyChatError(raw: string | null | undefined): string {
  if (!raw) return "";
  const s = String(raw).toLowerCase();
  if (s.includes("rate limit") || s.includes("429") || s.includes("too many")) {
    return "I'm receiving a lot of messages right now. Please try again in a moment.";
  }
  if (s.includes("timeout") || s.includes("aborted")) {
    return "That took a little longer than expected. Please try once more.";
  }
  if (s.includes("unauthorized") || s.includes("401")) {
    return "Your session has expired. Please sign in again.";
  }
  if (
    s.includes("not a participant") ||
    s.includes("forbidden") ||
    s.includes("403")
  ) {
    return "I can't access this conversation right now.";
  }
  if (s.includes("unavailable") || s.includes("502") || s.includes("503")) {
    return "I'm taking a brief pause to gather my thoughts. Please try again in a moment.";
  }
  if (s.includes("network") || s.includes("fetch")) {
    return "Looks like a connection hiccup. Please check your internet and try again.";
  }
  return "Something didn't go through. Please try again.";
}

interface Props {
  conversationId: string;
  currentUserId: string;
  partnerId: string;
  partnerName: string;
  partnerAvatar?: string | null;
  partnerIsOnline?: boolean | null;
  isAI?: boolean;
}

const formatTime = (t: string) =>
  new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export function ChatRoom(props: Props) {
  const { user, isLoading } = useAuth();
  if (!props.isAI && isLoading) return <p role="status" className="p-4 text-sm">Loading conversation…</p>;
  if (!props.isAI && user?.id !== props.currentUserId) return <p role="status" className="p-4 text-sm">This conversation is unavailable for the current account.</p>;
  return <ChatRoomContent {...props} key={props.isAI ? undefined : props.currentUserId + ":" + props.conversationId} />;
}

function ChatRoomContent({
  conversationId,
  currentUserId,
  partnerId,
  partnerName,
  partnerAvatar,
  partnerIsOnline,
  isAI = false,
}: Props) {
  const router = useRouter();
  const {
    messages,
    isLoading,
    isSending,
    isStreaming,
    error,
    send,
    sendToAI,
    cancelStream,
    retry,
    historyError, hasMore, isLoadingOlder, loadOlder, reload, failedText,
  } = useChat({ conversationId, currentUserId, isAI });
  const attachmentDraft = useHumanAttachments(isAI ? null : conversationId, currentUserId);
  const submitting = useRef(false);
  const composer = useRef<HTMLFormElement>(null);

  const { typingUsers, onlineUsers, setTyping } = useTyping(conversationId, currentUserId, !isAI);

  const [input, setInput] = useState("");
  const [streamingText, setStreamingText] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const bottom = useRef<HTMLDivElement>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const prepend = useRef<{ node: HTMLElement; top: number; firstId: string } | null>(null);
  const [atLatest, setAtLatest] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);
  const partnerReadAt = useHumanChatReceipts(isAI ? null : conversationId, currentUserId, partnerId, messages, atLatest);

  useLayoutEffect(() => {
    const anchor = prepend.current;
    if (anchor) {
      if (messages[0]?.id === anchor.firstId) return;
      prepend.current = null;
      if (transcript.current?.contains(anchor.node)) {
        transcript.current.scrollTop += anchor.node.getBoundingClientRect().top - anchor.top;
      }
    } else if (isAI || atLatest) {
      bottom.current?.scrollIntoView({ behavior: isAI ? "smooth" : "instant", block: "end" });
    }
  }, [atLatest, isAI, messages, streamingText, typingUsers.size]);

  const handleLoadOlder = async () => {
    if (prepend.current || isLoadingOlder) return;
    const node = transcript.current?.querySelector<HTMLElement>("[data-message-row]");
    if (node && messages[0]) prepend.current = { node, top: node.getBoundingClientRect().top, firstId: messages[0].id };
    if (!await loadOlder()) prepend.current = null;
  };

  // Mark as read on open + new messages
  useEffect(() => {
    if (isAI) void fetch(`/api/consultant-portal/chat/${conversationId}/read`, {
      method: "POST",
    }).catch(() => {});
  }, [conversationId, isAI, messages.length]);

  const displayedError = localError ?? (error ? friendlyChatError(error) : null);

  // Keyboard shortcuts: Enter sends, Esc cancels stream
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isStreaming) {
        cancelStream();
        setStreamingText(null);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isStreaming, cancelStream]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if ((!text && !attachmentDraft.files.length) || isSending || submitting.current) return;
    submitting.current = true;
    setInput("");
    setLocalError(null);
    setTyping(false);

    try {
      if (isAI) {
        setStreamingText("");
        await sendToAI(partnerId, text, (acc: string) => {
          setStreamingText(acc);
        });
        setStreamingText(null);
      } else {
        const attached = attachmentDraft.files.length ? await attachmentDraft.upload() : [];
        if (!attached) throw new Error("Some files could not be uploaded. Try sending again.");
        await send(text, attached);
        attachmentDraft.clearSent(attached.map(({ id }) => id));
      }
    } catch (err: unknown) {
      setInput((draft) => draft || text);
      setStreamingText(null);
      setLocalError(
        isAI ? friendlyChatError(err instanceof Error ? err.message : "send failed")
          : err instanceof Error ? err.message : "Message wasn't sent. Try again.",
      );
    } finally {
      submitting.current = false;
    }
  };

  const handleCancel = () => {
    cancelStream();
    setStreamingText(null);
  };

  const handleRetry = async () => {
    if (!isAI) {
      composer.current?.requestSubmit();
      return;
    }
    setLocalError(null);
    try {
      await retry();
    } catch (err: unknown) {
      setLocalError(
        friendlyChatError(err instanceof Error ? err.message : "retry failed"),
      );
    }
  };

  const showTyping = !isAI && typingUsers.size > 0;
  const showStreaming = isAI && streamingText !== null;
  const showCancel = isAI && isStreaming;

  return (
    <div className="flex flex-col h-full bg-background">
      {/* Header */}
      <div className="flex-none h-16 bg-surface/80 backdrop-blur-2xl border-b border-border px-3 md:px-4 flex items-center gap-3">
        <button
          onClick={() => router.push("/admin/consultant/chat")}
          className="md:hidden p-2 -ml-1 rounded-lg hover:bg-surface-raised"
          aria-label="Back"
        >
          <ArrowLeft size={18} className="text-foreground" />
        </button>

        <div className="relative w-10 h-10 rounded-full bg-slate-800 flex items-center justify-center font-black text-white overflow-hidden shrink-0">
          {partnerAvatar ? (
            <img
              src={partnerAvatar}
              alt={partnerName}
              className="w-full h-full object-cover"
            />
          ) : (
            partnerName.charAt(0).toUpperCase()
          )}
          {isAI && (
            <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-primary-hover)] text-[8px] flex items-center justify-center text-white font-bold">
              AI
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <h2 className="font-bold text-foreground text-sm truncate flex items-center gap-1.5">
            {partnerName}
            {isAI && <Sparkles size={12} className="text-[var(--color-primary)]" />}
          </h2>
          <div className="flex items-center gap-1.5 text-[10px] font-bold">
            {showTyping ? (
              <>
                <span className="w-1.5 h-1.5 rounded-full bg-purple-500 animate-pulse" />
                <span className="text-purple-600 dark:text-purple-400">typing…</span>
              </>
            ) : partnerIsOnline || isAI || onlineUsers.has(partnerId) ? (
              <>
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                <span className="text-emerald-600 dark:text-emerald-400">
                  {isAI ? "AI · 24/7" : onlineUsers.has(partnerId) ? "In this chat" : "Online at last check"}
                </span>
              </>
            ) : (
              <span className="text-muted-foreground">{partnerIsOnline === false ? "Offline at last check" : "Presence unavailable"}</span>
            )}
          </div>
        </div>
      </div>

      {/* Messages */}
      <div ref={transcript} className="min-h-0 flex-1 overflow-y-auto px-3 md:px-4 py-4 space-y-4" role="log" onScroll={(event) => {
        if (isAI) return;
        const element = event.currentTarget;
        setAtLatest(element.scrollHeight - element.scrollTop - element.clientHeight <= 30);
      }}>
        <div className="text-center pb-6 border-b border-border">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-purple-500/10 border border-purple-500/20 text-purple-600 dark:text-purple-400 text-xs font-bold rounded-full">
            <ShieldCheck size={14} /> Secure session
          </div>
        </div>

        {hasMore && (
          <button type="button" className="mx-auto block px-3 py-2 text-xs text-primary underline" onClick={() => void handleLoadOlder()} disabled={isLoadingOlder}>
            {isLoadingOlder ? "Loading older messages…" : "Load older messages"}
          </button>
        )}
        {historyError && (
          <p className="text-center text-sm text-muted-foreground" role="status">
            {historyError} <button type="button" className="underline" onClick={reload}>Refresh messages</button>
          </p>
        )}

        {isLoading && messages.length === 0 ? (
          <div className="flex justify-center py-12">
            <Loader2 className="w-6 h-6 animate-spin text-purple-600 dark:text-purple-400" />
          </div>
        ) : !isAI && !historyError && messages.length === 0 ? (
          <p className="py-12 text-center text-sm text-muted-foreground">No messages yet.</p>
        ) : (
          messages.map((m: ChatMessage) => {
            const me = m.senderId === currentUserId;
            return (
              <div
                key={m.id}
                data-message-row
                className={cn(
                  "flex flex-col",
                  me ? "items-end" : "items-start",
                )}
              >
                <div
                  className={cn(
                    "max-w-[80%] px-4 py-2.5 rounded-2xl text-sm leading-relaxed break-words",
                    me
                      ? "bg-gradient-to-br from-purple-500 to-indigo-600 text-white rounded-br-sm"
                      : "bg-surface-raised text-foreground border border-border rounded-bl-sm",
                    m._optimistic && "opacity-70",
                  )}
                >
                  {isAI ? m.content : <>
                    <div className="whitespace-pre-wrap">{humanMessageText(m.content, Boolean(m.attachments?.length))}</div>
                    <HumanAttachments room={conversationId} files={m.attachments} />
                  </>}
                </div>
                <div className="flex items-center gap-1 mt-1 px-1">
                  <span className="text-[10px] text-slate-600 font-medium">
                    {formatTime(m.createdAt)}
                  </span>
                  {me && (isAI ? <CheckCheck size={11} className="text-purple-600 dark:text-purple-400" /> : m._optimistic
                    ? <span className="text-[10px] text-muted-foreground">Sending</span>
                    : <span className="text-[10px] text-muted-foreground">
                        {hasSeenMessage(partnerReadAt, m) ? "Seen" : "Sent"}
                      </span>)}
                </div>
              </div>
            );
          })
        )}

        {showStreaming && (
          <div className="flex flex-col items-start">
            <div className="max-w-[80%] px-4 py-2.5 rounded-2xl rounded-bl-sm bg-surface-raised text-foreground border border-border text-sm leading-relaxed">
              {streamingText}
              <span className="inline-block w-1.5 h-4 ml-1 bg-purple-400 animate-pulse align-middle" />
            </div>
            <div className="flex items-center gap-2 mt-1 px-1">
              <span className="text-[10px] text-muted-foreground">
                {partnerName} is thinking…
              </span>
            </div>
          </div>
        )}

        {showTyping && (
          <div className="flex items-center gap-2 px-3 py-2 bg-surface-raised border border-border rounded-2xl w-max">
            <div className="w-1.5 h-1.5 bg-purple-500 rounded-full animate-bounce" />
            <div className="w-1.5 h-1.5 bg-purple-500 rounded-full animate-bounce [animation-delay:150ms]" />
            <div className="w-1.5 h-1.5 bg-purple-500 rounded-full animate-bounce [animation-delay:300ms]" />
          </div>
        )}

        <div ref={bottom} />
      </div>

      {/* Friendly error banner with retry */}
      {displayedError && (
        <div className="flex-none mx-3 md:mx-4 mb-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-300 text-xs font-medium flex items-center gap-2">
          <AlertCircle size={14} className="shrink-0" />
          <span className="flex-1">{displayedError}</span>
          {(isAI || failedText !== null || attachmentDraft.files.length > 0) && <button
            onClick={handleRetry}
            disabled={isSending || attachmentDraft.busy}
            className="flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-700 dark:text-rose-200 font-bold shrink-0"
          >
            <RefreshCw size={11} /> Retry
          </button>}
        </div>
      )}

      {/* Input */}
      <div
        className="flex-none p-3 md:p-4 bg-background/90 backdrop-blur-3xl border-t border-border"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 12px)" }}
      >
        <form
          ref={composer}
          onSubmit={submit}
          className="max-w-4xl mx-auto"
        >
          {!isAI && <AttachmentDrafts draft={attachmentDraft} disabled={attachmentDraft.busy || isSending} />}
          <div className="flex items-center gap-2 md:gap-3">
          {!isAI && <AttachmentPicker draft={attachmentDraft} disabled={attachmentDraft.busy || isSending} />}
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
              setInput(e.target.value);
              if (!isAI) setTyping(e.target.value.length > 0);
            }}
            onBlur={() => !isAI && setTyping(false)}
            placeholder={
              isStreaming
                ? `${partnerName} is responding… (Esc to cancel)`
                : "Type your message…"
            }
            maxLength={4000}
            disabled={showCancel}
            className="min-w-0 flex-1 bg-surface-raised border border-border rounded-full px-5 py-3.5 text-sm focus:outline-none focus:border-purple-500 text-foreground placeholder:text-muted-foreground disabled:opacity-60"
          />

          {showCancel ? (
            <button
              type="button"
              onClick={handleCancel}
              aria-label="Stop response"
              className="w-12 h-12 md:w-14 md:h-14 rounded-full flex items-center justify-center bg-rose-500/20 hover:bg-rose-500/30 text-rose-600 dark:text-rose-400 shrink-0 transition-all"
            >
              <Square size={16} fill="currentColor" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={(!input.trim() && !attachmentDraft.files.length) || isSending || attachmentDraft.busy}
              aria-label="Send"
              className={cn(
                "w-12 h-12 md:w-14 md:h-14 rounded-full flex items-center justify-center transition-all shrink-0",
                (input.trim() || attachmentDraft.files.length > 0) && !isSending && !attachmentDraft.busy
                  ? "bg-gradient-to-br from-purple-500 to-indigo-600 text-white active:scale-95"
                  : "bg-slate-800 text-slate-500 cursor-not-allowed",
              )}
            >
              {isSending ? (
                <Loader2 size={18} className="animate-spin" />
              ) : (
                <Send size={18} className="ml-0.5" />
              )}
            </button>
          )}
          </div>
        </form>
      </div>
    </div>
  );
}
