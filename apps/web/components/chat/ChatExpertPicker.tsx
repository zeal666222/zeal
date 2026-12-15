"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { WalletGateDialog } from "@/components/billing/WalletGateDialog";
import { startChatFlow, type LowBalanceInfo } from "@/lib/chat/start-chat-flow";

interface Expert {
  id: string;
  userId: string;
  name: string | null;
  isAI: boolean;
  is_online: boolean;
}

async function loadExperts(customerId: string, signal: AbortSignal) {
  const experts = new Map<string, Expert>();
  let offset = 0;
  for (;;) {
    const response = await fetch("/api/explore/consultants?human=true&online=true&limit=100&offset=" + offset,
      { cache: "no-store", signal });
    if (!response.ok) throw new Error("Consultant directory unavailable");
    const { consultants, total } = await response.json() as { consultants: Expert[]; total: number };
    if (!Array.isArray(consultants)) throw new Error("Invalid consultant directory response");
    for (const expert of consultants) {
      if (expert.isAI === false && expert.is_online && expert.userId && expert.userId !== customerId) {
        experts.set(expert.id, expert);
      }
    }
    offset += consultants.length;
    if (!consultants.length || offset >= total || !Number.isFinite(total)) return [...experts.values()];
  }
}

export function ChatExpertPicker({ customerId, onBack }: { customerId: string; onBack: () => void }) {
  const router = useRouter();
  const [experts, setExperts] = useState<Expert[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [starting, setStarting] = useState<string | null>(null);
  const [startError, setStartError] = useState("");
  const [walletGate, setWalletGate] = useState<LowBalanceInfo | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let pending = false;
    const refresh = async () => {
      if (pending || document.visibilityState !== "visible") return;
      pending = true;
      try {
        const results = await loadExperts(customerId, signal);
        if (!signal.aborted) { setExperts(results); setLoadError(false); }
      } catch {
        if (!signal.aborted) setLoadError(true);
      } finally { pending = false; }
    };
    void refresh();
    const interval = window.setInterval(refresh, 30_000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [customerId, retry]);

  const startChat = async (expert: Expert) => {
    if (busy.current) return;
    busy.current = true;
    setStarting(expert.id);
    setStartError("");
    try {
      await startChatFlow(expert.id, {
        router,
        onLowBalance: setWalletGate,
        onOffline: ({ consultantName }) => setStartError(consultantName + " is offline now. Choose another expert or try again later."),
        onError: setStartError,
      });
    } finally {
      busy.current = false;
      setStarting(null);
    }
  };

  return (
    <section aria-labelledby="chat-experts-heading" className="flex h-full min-h-0 flex-col bg-background">
      <header className="flex items-center gap-3 border-b border-border px-5 py-4">
        <button type="button" aria-label="Back to conversations" disabled={starting !== null}
          onClick={onBack} className="rounded-lg p-2 text-muted-foreground hover:bg-surface-raised disabled:opacity-50">
          <ArrowLeft size={18} />
        </button>
        <h1 id="chat-experts-heading" className="text-xl font-bold text-foreground">Browse Experts</h1>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        {startError && <p role="alert" className="mb-3 text-sm text-muted-foreground">{startError}</p>}
        {loadError ? (
          <p role="alert" className="text-sm text-muted-foreground">
            Could not load available experts.{" "}
            <button type="button" className="underline" onClick={() => { setLoadError(false); setRetry((value) => value + 1); }}>Retry</button>
          </p>
        ) : experts === null ? (
          <p role="status" className="text-sm text-muted-foreground">Loading available experts…</p>
        ) : experts.length === 0 ? (
          <p role="status" className="text-sm text-muted-foreground">
            No human consultants are online right now.{" "}
            <button type="button" className="underline" onClick={() => setRetry((value) => value + 1)}>Refresh</button>
          </p>
        ) : (
          <ul className="space-y-2">
            {experts.map((expert) => {
              const name = expert.name?.trim() || "Consultant";
              return (
                <li key={expert.id} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-raised p-3">
                  <span className="min-w-0 break-words text-sm font-semibold text-foreground">{name}</span>
                  <button type="button" aria-label={"Chat with " + name} disabled={starting !== null}
                    onClick={() => void startChat(expert)}
                    className="shrink-0 rounded-lg bg-[var(--color-primary)] px-3 py-2 text-xs font-bold text-white disabled:opacity-50">
                    {starting === expert.id ? "Opening…" : "Chat"}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {walletGate && <WalletGateDialog info={walletGate} open onOpenChange={(open) => { if (!open) setWalletGate(null); }} />}
    </section>
  );
}
