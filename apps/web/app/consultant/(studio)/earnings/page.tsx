"use client";

import {useEffect, useMemo, useState} from "react";
import { ArrowDownRight, ArrowUpRight, IndianRupee, Loader2, TrendingUp, Wallet } from "lucide-react";

interface Tx {
  id: string;
  type: string;
  amount: number;
  balance: number;
  description: string;
  createdAt: string;
}

export default function ConsultantEarningsPage() {
  const [balance, setBalance] = useState(0);
  const [{ transactions: txs, recentSince }, setTransactions] = useState({
    transactions: [] as Tx[],
    recentSince: 0,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/consultant/earnings")
      .then((r) => (r.ok ? r.json() : { balance: 0, transactions: [] }))
      .then((d) => {
        setBalance(d.balance ?? 0);
        setTransactions({ transactions: d.transactions ?? [], recentSince: Date.now() - 7 * 86_400_000 });
      })
      .finally(() => setLoading(false));
  }, []);

  const stats = useMemo(() => {
    const earned = txs.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0);
    const paid = txs.filter((t) => t.amount < 0).reduce((s, t) => s + Math.abs(t.amount), 0);
    const last7 = txs
      .filter((t) => t.amount > 0 && Date.parse(t.createdAt) > recentSince)
      .reduce((s, t) => s + t.amount, 0);
    return { earned, paid, last7 };
  }, [txs, recentSince]);

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="w-8 h-8 animate-spin text-purple-500" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl lg:text-3xl font-black text-foreground">Earnings</h1>
        <p className="text-sm text-muted-foreground mt-1">Real-time wallet and payout history</p>
      </div>

      {/* Balance card */}
      <div className="relative overflow-hidden p-6 lg:p-8 bg-gradient-to-br from-emerald-500/10 via-surface to-surface border border-emerald-500/30 rounded-3xl shadow-2xl">
        <div className="absolute top-0 right-0 w-64 h-64 bg-emerald-500/10 blur-[80px] rounded-full pointer-events-none" />
        <div className="relative z-10">
          <div className="flex items-center gap-2 mb-2">
            <Wallet className="w-4 h-4 text-emerald-400" />
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
              Available Balance
            </span>
          </div>
          <div className="flex items-center gap-2 text-foreground">
            <IndianRupee className="w-8 h-8 text-emerald-400" />
            <span className="text-3xl lg:text-5xl font-black font-mono tracking-tight">
              {Number(balance).toFixed(2)}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-3 mt-6 pt-6 border-t border-border">
            <div>
              <p className="text-[10px] uppercase tracking-widest text-muted-foreground">Lifetime earned</p>
              <p className="text-sm font-black font-mono text-emerald-400 mt-1">
                ₹{stats.earned.toFixed(0)}
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-widest text-muted-foreground">Last 7 days</p>
              <p className="text-sm font-black font-mono text-purple-400 mt-1 flex items-center gap-1">
                <TrendingUp size={11} /> ₹{stats.last7.toFixed(0)}
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-widest text-muted-foreground">Withdrawn</p>
              <p className="text-sm font-black font-mono text-muted-foreground mt-1">
                ₹{stats.paid.toFixed(0)}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Transactions */}
      <div className="bg-surface backdrop-blur-xl border border-border rounded-3xl p-5 lg:p-6">
        <h2 className="text-base lg:text-lg font-bold text-foreground mb-4">Recent Transactions</h2>

        {txs.length === 0 ? (
          <p className="text-muted-foreground text-sm text-center py-8">No transactions yet</p>
        ) : (
          <div className="space-y-2">
            {txs.slice(0, 30).map((tx) => {
              const credit = tx.amount > 0;
              return (
                <div
                  key={tx.id}
                  className="flex items-center justify-between p-3 bg-surface-raised rounded-xl hover:bg-surface-overlay transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${
                      credit ? "bg-emerald-500/20 text-emerald-400" : "bg-rose-500/20 text-rose-400"
                    }`}>
                      {credit ? <ArrowDownRight size={16} /> : <ArrowUpRight size={16} />}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-foreground truncate">{tx.description}</p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(tx.createdAt).toLocaleString()}
                      </p>
                    </div>
                  </div>
                  <span className={`text-sm font-bold font-mono flex-shrink-0 ${
                    credit ? "text-emerald-400" : "text-muted-foreground"
                  }`}>
                    {credit ? "+" : "-"}₹{Math.abs(tx.amount).toFixed(2)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
