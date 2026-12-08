// ZEAL_PHASE2_V1
"use client";
// ═══════════════════════════════════════════════════════════════════════════════
// ZealChat — AI concierge with inline consultant recommendations
// ─────────────────────────────────────────────────────────────────────────────
// • Full-width luxury glass panel
// • User/assistant bubbles
// • Concierge responses render ConsultantRecommendationCard inline
// • Wallet gate integrated via startChatFlow
// • Quick prompts when empty
// • Auto-scroll + reduced-motion aware
// ═══════════════════════════════════════════════════════════════════════════════

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { Loader2, Send, Sparkles } from "lucide-react";
import { startChatFlow, type LowBalanceInfo } from "@/lib/chat/start-chat-flow";
import { WalletGateDialog } from "@/components/billing/WalletGateDialog";
import { useAuth } from "@/components/providers/SupabaseAuthProvider";
import {
  ConsultantRecommendationCard,
  type RecommendationConsultant,
} from "./ConsultantRecommendationCard";
import {
  ServiceRecommendationCard,
  type RecommendationService,
} from "./ServiceRecommendationCard";

interface Recommendation {
  response: string;
  reason?: string;
  services: RecommendationService[];
  consultants: RecommendationConsultant[];
  aiConsultants: RecommendationConsultant[];
}

interface Message {
  role: "user" | "assistant";
  content: string;
  recommendation?: Recommendation;
}

const QUICK_PROMPTS = [
  { label: "💼 Career guidance", value: "I need clarity on my career path" },
  { label: "💕 Love & relationships", value: "I'm navigating a relationship challenge" },
  { label: "🪷 Free kundali reading", value: "Show me my free birth chart analysis" },
  { label: "🎴 Tarot for today", value: "Give me a tarot reading for today" },
  { label: "🧘 Stress & anxiety", value: "I need help managing anxiety and stress" },
  { label: "✨ Daily horoscope", value: "What does today's horoscope say?" },
];

const ASK_ZEAL_STORAGE_PREFIX = "zeal-ask-zeal-chat:";
const welcomeMessage: Message = {
  role: "assistant",
  content:
    "Namaste! I'm Siddhi, your wellness guide. Tell me what's on your mind — career, love, health, or spirituality — and I'll suggest the best free service or expert for you. No birth details needed unless you want to share them.",
};

function storageKey(userId: string) {
  return `${ASK_ZEAL_STORAGE_PREFIX}${userId}`;
}

export function ZealChat() {
  const router = useRouter();
  const { user: authUser, isLoading: authLoading } = useAuth();
  const [messages, setMessages] = useState<Message[]>([welcomeMessage]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<{ query: string; history: Message[]; message: string } | null>(null);
  const [gateOpen, setGateOpen] = useState(false);
  const [gateInfo, setGateInfo] = useState<LowBalanceInfo | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const previousUserId = useRef<string | null>(null);
  const pending = useRef<AbortController | null>(null);

  useEffect(() => () => {
    pending.current?.abort();
    pending.current = null;
  }, []);

  useEffect(() => {
    if (authLoading) return;
    const userId = authUser?.id ?? null;
    const previousId = previousUserId.current;
    if (userId !== previousId) {
      pending.current?.abort();
      pending.current = null;
      setLoading(false);
      setFailure(null);
    }

    // Logout: remove the account's local Ask Zeal history and reset the view.
    if (previousId && !userId) {
      try { window.localStorage.removeItem(storageKey(previousId)); } catch { /* private mode */ }
      setMessages([welcomeMessage]);
    }

    // Account switch/login: load only that account's history. Never reuse the
    // previous user's messages in a different account.
    if (userId && userId !== previousId) {
      let restored: Message[] | null = null;
      try {
        const raw = window.localStorage.getItem(storageKey(userId));
        const parsed: unknown = raw ? JSON.parse(raw) : null;
        if (Array.isArray(parsed) && parsed.every((item) =>
          item && typeof item === "object" &&
          ((item as Message).role === "user" || (item as Message).role === "assistant") &&
          typeof (item as Message).content === "string",
        )) restored = (parsed as Message[]).filter(({ content }) => content.trim());
      } catch { /* treat corrupted history as empty */ }
      setMessages(restored?.length ? restored : [welcomeMessage]);
    }

    previousUserId.current = userId;
  }, [authLoading, authUser?.id]);

  useEffect(() => {
    const userId = authUser?.id;
    if (authLoading || !userId) return;
    try {
      window.localStorage.setItem(storageKey(userId), JSON.stringify(messages));
    } catch { /* private mode or storage quota */ }
  }, [authLoading, authUser?.id, messages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, loading]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3200);
  };

  const requestReply = useCallback(async (query: string, history: Message[]) => {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setFailure(null);
    setLoading(true);
    let errorMessage = "I'm having trouble connecting right now. Please try again.";

    try {
      const res = await fetch("/api/ai?task=concierge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(60_000)]),
        body: JSON.stringify({
          query,
          history: history.slice(-8).map(({ role, content }) => ({ role, content })),
        }),
      });

      if (!res.ok) {
        if (res.status === 503) errorMessage = "Siddhi is temporarily offline. Please try again in a moment.";
        if (res.status === 429) errorMessage = "Too many messages. Wait a moment before retrying.";
        throw new Error("Ask Zeal request failed");
      }

      const data = (await res.json()) as Recommendation & { success: boolean };
      const reply = typeof data?.response === "string" ? data.response.trim() : "";
      if (!data?.success || !reply) throw new Error("Ask Zeal reply was empty");
      if (pending.current !== controller) return;
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: reply,
          recommendation: {
            response: reply,
            reason: data.reason,
            services: data.services ?? [],
            consultants: data.consultants ?? [],
            aiConsultants: data.aiConsultants ?? [],
          },
        },
      ]);
    } catch {
      if (pending.current === controller) setFailure({ query, history, message: errorMessage });
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setLoading(false);
      }
    }
  }, []);

  const send = (text?: string) => {
    const query = (text ?? input).trim();
    if (!query || pending.current) return;
    setInput("");
    setMessages((prev) => [...prev, { role: "user", content: query }]);
    void requestReply(query, messages);
  };

  const handleChat = useCallback(
    async (consultantId: string) => {
      await startChatFlow(consultantId, {
        router,
        onLowBalance: (info) => {
          setGateInfo(info);
          setGateOpen(true);
        },
        onOffline: ({ consultantName }) =>
          showToast(`${consultantName} is currently offline.`),
        onError: showToast,
      });
    },
    [router],
  );

  const isStreamingResponse = loading;

  return (
    <>
      <div className="glass-luxury rounded-3xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-border flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-[var(--color-primary)] to-[var(--color-primary-hover)] flex items-center justify-center">
            <Sparkles size={16} className="text-white" />
          </div>
          <div className="flex-1">
            <p className="text-sm font-black text-foreground">Ask Zeal</p>
            <p className="text-[10px] text-emerald-400 flex items-center gap-1 font-bold">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Online · powered by Siddhi
            </p>
          </div>
        </div>

        {/* Messages */}
        <div className="p-6 space-y-4 max-h-[60vh] overflow-y-auto custom-scrollbar">
          {messages.map((m, i) => (
            <div key={i} className="space-y-3">
              <div
                className={`flex ${
                  m.role === "user" ? "justify-end" : "justify-start"
                }`}
              >
                <div
                  className={`max-w-[80%] px-4 py-3 rounded-2xl text-sm leading-relaxed ${
                    m.role === "user"
                      ? "bg-gradient-to-br from-[var(--color-primary)] to-[var(--color-primary-hover)] text-white rounded-br-sm"
                      : "bg-surface-raised border border-border text-foreground rounded-bl-sm"
                  }`}
                >
                  {m.content}
                </div>
              </div>

              {m.recommendation &&
                (m.recommendation.services.length > 0 ||
                  m.recommendation.consultants.length > 0 ||
                  m.recommendation.aiConsultants.length > 0) && (
                  <div className="space-y-3 max-w-[90%]">
                    {m.recommendation.services.length > 0 && (
                      <>
                        <div className="flex items-center gap-2 px-1">
                          <Sparkles size={12} className="text-emerald-400" />
                          <span className="text-[10px] font-black uppercase tracking-wider text-emerald-400">
                            Free Services
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {m.recommendation.services.map((s, idx) => (
                            <ServiceRecommendationCard
                              key={s.slug}
                              service={s}
                              reason={m.recommendation?.reason}
                              index={idx}
                            />
                          ))}
                        </div>
                      </>
                    )}

                    {(m.recommendation.consultants.length > 0 ||
                      m.recommendation.aiConsultants.length > 0) && (
                      <>
                        <div className="flex items-center gap-2 px-1 pt-2">
                          <Sparkles size={12} className="text-[var(--color-luxury-gold)]" />
                          <span className="text-[10px] font-black uppercase tracking-wider text-[var(--color-luxury-gold)]">
                            Personalized Guides
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {m.recommendation.aiConsultants.map((c, idx) => (
                            <ConsultantRecommendationCard
                              key={c.id}
                              consultant={{ ...c, isAI: true }}
                              reason={m.recommendation?.reason}
                              index={idx}
                              onChat={handleChat}
                            />
                          ))}
                          {m.recommendation.consultants.map((c, idx) => (
                            <ConsultantRecommendationCard
                              key={c.id}
                              consultant={c}
                              reason={m.recommendation?.reason}
                              index={idx}
                              onChat={handleChat}
                            />
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                )}
            </div>
          ))}

          {isStreamingResponse && (
            <div className="flex justify-start">
              <div className="px-4 py-3 rounded-2xl rounded-bl-sm bg-surface-raised border border-border">
                <div className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-luxury-gold)] animate-bounce" />
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-luxury-gold)] animate-bounce [animation-delay:150ms]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-luxury-gold)] animate-bounce [animation-delay:300ms]" />
                </div>
              </div>
            </div>
          )}

          {failure && (
            <div role="status" className="text-sm text-muted-foreground">
              {failure.message}{" "}
              <button type="button" className="underline" onClick={() => void requestReply(failure.query, failure.history)}>
                Retry
              </button>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Quick prompts */}
        {messages.length === 1 && (
          <div className="px-6 pb-3 flex flex-wrap gap-2">
            {QUICK_PROMPTS.map((p) => (
              <button
                key={p.value}
                type="button"
                onClick={() => send(p.value)}
                className="px-3 py-1.5 rounded-full bg-surface-raised border border-border text-xs text-muted-foreground hover:border-[var(--color-luxury-gold)]/40 hover:text-foreground transition-colors"
              >
                {p.label}
              </button>
            ))}
          </div>
        )}

        {/* Input */}
        <div className="px-4 py-3 border-t border-border">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Describe what you need..."
              maxLength={500}
              disabled={loading}
              className="flex-1 bg-surface-raised border border-border rounded-full px-5 py-3 text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-[var(--color-luxury-gold)] transition-colors"
            />
            <button
              type="submit"
              disabled={!input.trim() || loading}
              aria-label="Send"
              className={`w-11 h-11 rounded-full flex items-center justify-center transition-all shrink-0 ${
                input.trim() && !loading
                  ? "bg-gradient-to-br from-[var(--color-primary)] to-[var(--color-primary-hover)] text-white active:scale-95"
                  : "bg-surface-raised text-muted-foreground cursor-not-allowed"
              }`}
            >
              {loading ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <Send size={16} className="ml-0.5" />
              )}
            </button>
          </form>
        </div>
      </div>

      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[200] px-5 py-3 rounded-2xl glass-luxury text-sm font-bold text-foreground shadow-2xl">
          {toast}
        </div>
      )}

      <WalletGateDialog
        open={gateOpen}
        onOpenChange={setGateOpen}
        info={gateInfo}
      />
    </>
  );
}
