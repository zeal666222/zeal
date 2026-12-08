"use client";
// apps/web/hooks/useWallet.ts — realtime wallet + Razorpay Checkout
import { useCallback, useEffect, useRef, useState } from "react";
import {
  useChannel, useConnection, channels, type BroadcastChange,
} from "@zeal/realtime";

interface RazorpaySuccessResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}
interface RazorpayOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description?: string;
  order_id: string;
  handler: (r: RazorpaySuccessResponse) => void;
  modal?: { ondismiss?: () => void };
  theme?: { color?: string };
}
interface RazorpayInstance { open: () => void; close: () => void; }
type RazorpayCtor = new (o: RazorpayOptions) => RazorpayInstance;
declare global { interface Window { Razorpay?: RazorpayCtor } }

const RAZORPAY_SCRIPT = "https://checkout.razorpay.com/v1/checkout.js";
let razorpayLoader: Promise<boolean> | null = null;

export function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  if (razorpayLoader) return razorpayLoader;

  razorpayLoader = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${RAZORPAY_SCRIPT}"]`,
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(true));
      existing.addEventListener("error", () => resolve(false));
      return;
    }
    const s = document.createElement("script");
    s.src = RAZORPAY_SCRIPT;
    s.async = true;
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
  return razorpayLoader;
}

export interface WalletState {
  balance: number;
  escrow: number;
  pendingIn: number;
  pendingOut: number;
  blocked: number;
}
export interface LedgerEntry {
  id: string;
  type: string;
  amount: number;
  balance: number;
  description: string;
  referenceId?: string | null;
  createdAt: string;
}
interface TopUpOrder {
  orderId: string;
  amount: number;
  currency: string;
  keyId: string;
}
export interface CheckoutSuccess extends RazorpaySuccessResponse {
  verified: boolean;
}

const EMPTY: WalletState = {
  balance: 0, escrow: 0, pendingIn: 0, pendingOut: 0, blocked: 0,
};
const LEDGER_PAGE_SIZE = 30;

export function useWallet(userId: string | null) {
  const [wallet, setWallet] = useState<WalletState>(EMPTY);
  const [transactions, setTransactions] = useState<LedgerEntry[]>([]);
  const [loading, setLoading] = useState(Boolean(userId));
  const [error, setError] = useState<string | null>(null);
  const [owner, setOwner] = useState(userId);
  const connectionState = useConnection();
  const wasDisconnectedRef = useRef(false);
  const requestRef = useRef<AbortController | null>(null);

  if (owner !== userId) {
    setOwner(userId);
    setWallet(EMPTY);
    setTransactions([]);
    setError(null);
    setLoading(Boolean(userId));
  }

  const refresh = useCallback((): Promise<void> => {
    if (!userId || requestRef.current) return Promise.resolve();
    const controller = new AbortController();
    const { signal } = controller;
    requestRef.current = controller;
    return Promise.all([
      fetch("/api/wallet/balance", { cache: "no-store", signal }),
      fetch(`/api/wallet/transactions?limit=${LEDGER_PAGE_SIZE}`, { cache: "no-store", signal }),
    ]).then(async ([b, t]) => {
      if (signal.aborted) return;
      if (!b.ok && !t.ok) {
        setError(`Wallet fetch failed (${b.status})`);
      } else {
        setError(null);
      }
      if (b.ok) {
        const j = (await b.json()) as { wallet?: Partial<WalletState> };
        if (!signal.aborted && j.wallet) {
          setWallet({
            balance: Number(j.wallet.balance ?? 0),
            escrow: Number(j.wallet.escrow ?? 0),
            pendingIn: Number(j.wallet.pendingIn ?? 0),
            pendingOut: Number(j.wallet.pendingOut ?? 0),
            blocked: Number(j.wallet.blocked ?? 0),
          });
        }
      }
      if (t.ok) {
        const j = (await t.json()) as { transactions?: LedgerEntry[] };
        if (!signal.aborted && Array.isArray(j.transactions)) setTransactions(j.transactions);
      }
    }).catch((e: unknown) => {
      if (!signal.aborted) setError(e instanceof Error ? e.message : "Wallet fetch failed");
    }).finally(() => {
      if (requestRef.current === controller) requestRef.current = null;
      if (!signal.aborted) setLoading(false);
    });
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    void refresh();
    return () => {
      requestRef.current?.abort();
      requestRef.current = null;
    };
  }, [userId, refresh]);

  useEffect(() => {
    if (!userId) return;
    if (connectionState === "connected" && wasDisconnectedRef.current) void refresh();
    wasDisconnectedRef.current = connectionState !== "connected";
  }, [connectionState, userId, refresh]);

  useChannel<BroadcastChange<Partial<WalletState>>>({
    channel: userId ? channels.userWallet(userId) : null,
    event: "*",
    onMessage: () => { void refresh(); },
  });

  useChannel<BroadcastChange<LedgerEntry>>({
    channel: userId ? channels.userWalletLedger(userId) : null,
    event: "*",
    onMessage: (p) => {
      if (p?.type !== "INSERT") return;
      const e = p.record;
      if (!e?.id) return;
      setTransactions((prev) =>
        prev.some((t) => t.id === e.id)
          ? prev
          : [e, ...prev].slice(0, LEDGER_PAGE_SIZE * 2),
      );
    },
  });

  useChannel<BroadcastChange<{ status?: string }>>({
    channel: userId ? channels.userPayments(userId) : null,
    event: "*",
    onMessage: (p) => { if (p?.record?.status === "captured") void refresh(); },
  });

  const topUpAttempt = useRef<{ userId: string | null; amount: number; key: string } | null>(null);
  const topUp = useCallback(
    async (amount: number, idempotencyKey?: string): Promise<TopUpOrder> => {
      if (!idempotencyKey && (topUpAttempt.current?.userId !== userId || topUpAttempt.current?.amount !== amount)) {
        topUpAttempt.current = { userId, amount, key: crypto.randomUUID() };
      }
      const key = idempotencyKey ?? topUpAttempt.current?.key;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (key) headers["Idempotency-Key"] = key;
      const res = await fetch("/api/wallet/topup", {
        method: "POST",
        headers,
        body: JSON.stringify({ amount }),
      });
      if (!res.ok) {
        const b = await res.json().catch(() => ({}));
        throw new Error((b as { error?: string }).error ?? `HTTP ${res.status}`);
      }
      const order = (await res.json()) as TopUpOrder;
      if (topUpAttempt.current?.key === key) topUpAttempt.current = null;
      return order;
    },
    [userId],
  );

  const verifyPayment = useCallback(
    async (r: RazorpaySuccessResponse): Promise<boolean> => {
      const res = await fetch("/api/wallet/topup?action=verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(r),
      });
      if (!res.ok) return false;
      await refresh();
      return true;
    },
    [refresh],
  );

  const openCheckout = useCallback(
    async (order: TopUpOrder, description = "Wallet top-up"): Promise<CheckoutSuccess | null> => {
      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) throw new Error("Could not load Razorpay");
      return new Promise<CheckoutSuccess | null>((resolve) => {
        const rzp = new window.Razorpay!({
          key: order.keyId,
          amount: order.amount,
          currency: order.currency,
          name: "Zeal",
          description,
          order_id: order.orderId,
          theme: { color: "#9D7DC5" },
          handler: (r) => {
            void verifyPayment(r).then(
              (verified) => resolve({ ...r, verified }),
              () => resolve({ ...r, verified: false }),
            );
          },
          modal: { ondismiss: () => resolve(null) },
        });
        rzp.open();
      });
    },
    [verifyPayment],
  );

  return {
    wallet,
    balance: wallet.balance,
    transactions,
    loading,
    error,
    refresh,
    topUp,
    verifyPayment,
    openCheckout,
    total: wallet.balance + wallet.escrow + wallet.pendingIn - wallet.pendingOut,
    available: wallet.balance,
    locked: wallet.escrow + wallet.pendingOut + wallet.blocked,
  };
}
