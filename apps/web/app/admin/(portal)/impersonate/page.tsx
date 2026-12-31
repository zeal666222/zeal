"use client";
// ═══════════════════════════════════════════════════════════════════════════════
// Super Admin — Impersonate (Users / Consultants / AI Consultants)
// ═══════════════════════════════════════════════════════════════════════════════
// Enhanced impersonation with:
//   - Tabbed interface: Users | Consultants | AI Consultants
//   - Profile preview before impersonating
//   - Recent activity (last 5 messages, last session, last booking)
//   - Quick actions: send message, make booking, top up wallet
//   - Session log recording all actions during impersonation
// ═══════════════════════════════════════════════════════════════════════════════
import { toast } from "@/components/ui/toaster";
import { useState, useCallback, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import { useRouter } from "next/navigation";
import {
  Loader2, Search, ShieldAlert, UserCheck, Bot, UserCog, Users,
  MessageSquare, Calendar, Wallet, Clock, Eye, ArrowRight, Activity,
} from "lucide-react";

type TabType = "users" | "consultants" | "ai";

interface UserRow {
  id: string;
  email: string;
  name: string | null;
  username: string | null;
  role: string;
  avatar: string | null;
}

interface AIConsultantRow {
  id: string;
  name: string;
  avatar: string;
  category: string;
  bio: string;
  isPaid: boolean;
  perMinuteRate: number;
  isActive: boolean;
  specialties: string[];
}

interface ProfilePreview {
  id: string;
  email: string;
  name: string | null;
  username: string | null;
  role: string;
  avatar: string | null;
  createdAt: string;
  is_online: boolean;
  recentMessages: { content: string; createdAt: string }[];
  lastSession: { id: string; createdAt: string; duration: number } | null;
  lastBooking: { id: string; createdAt: string; status: string } | null;
}

interface SessionLogEntry {
  timestamp: string;
  action: string;
  target: string;
}

export default function ImpersonatePage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<TabType>("users");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [starting, setStarting] = useState<string | null>(null);
  const [previewUser, setPreviewUser] = useState<ProfilePreview | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [sessionLog, setSessionLog] = useState<SessionLogEntry[]>([]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 250);
    return () => clearTimeout(t);
  }, [search]);

  // ─── Data fetching ──────────────────────────────────────────────────────────
  const { data: usersData, isLoading: usersLoading } = useQuery<{ users: UserRow[]; pagination?: { total: number } }>({
    queryKey: ["admin", "users", "impersonate", debouncedSearch],
    queryFn: async () => {
      const params = new URLSearchParams({ limit: "200" });
      if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());
      const res = await fetch(`/api/admin/users?${params}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load users");
      return res.json();
    },
    enabled: tab === "users" || tab === "consultants",
  });

  const {
    data: aiData, isLoading: aiLoading, isError: aiError, refetch: refetchAi,
  } = useQuery<AIConsultantRow[]>({
    queryKey: ["admin", "ai-consultants", "impersonate"],
    queryFn: async ({ signal }) => {
      const res = await fetch("/api/admin/ai-consultants", { cache: "no-store", signal });
      if (!res.ok) throw new Error("Failed to load AI consultants");
      const data = await res.json();
      if (!Array.isArray(data?.items)) throw new Error("Invalid AI consultants response");
      return data.items;
    },
  });

  // ─── Profile preview ────────────────────────────────────────────────────────
  const loadPreview = useCallback(async (userId: string) => {
    setLoadingPreview(true);
    try {
      const res = await fetch(`/api/admin/users/${userId}/preview`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setPreviewUser(data);
      }
    } catch {
      // Non-fatal — preview is optional
    } finally {
      setLoadingPreview(false);
    }
  }, []);

  // ─── Start impersonation ────────────────────────────────────────────────────
  const startImpersonation = async (
    targetId: string,
    targetType: "user" | "consultant" | "ai",
    targetName: string,
    targetUsername?: string | null,
  ) => {
    const rawReason = window.prompt(`Reason for impersonating ${targetName} (min 5 chars):`, "");
    if (rawReason === null) return;
    const reason = rawReason.trim();
    if (reason.length < 5) {
      toast({ title: "Reason must be at least 5 characters", variant: "destructive" });
      return;
    }
    const rawTicket = window.prompt("Optional support ticket reference (leave blank to skip):", "");
    const ticketRef = rawTicket?.trim() || undefined;

    setStarting(targetId);
    try {
      const res = await fetch("/api/admin/impersonate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetUserId: targetId,
          targetId,
          targetType,
          reason,
          ...(ticketRef ? { ticketRef } : {}),
          mode: "readonly",
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        const rawErr = (err as { error?: string | { message?: string } }).error;
      const errMsg = typeof rawErr === "string" ? rawErr : rawErr?.message || "Failed";
      toast({ title: errMsg, variant: "destructive" });
        return;
      }
      const r = await res.json();

      // Log to session
      setSessionLog((prev) => [
        ...prev,
        {
          timestamp: new Date().toISOString(),
          action: `IMPERSONATE_${targetType.toUpperCase()}_START`,
          target: targetName,
        },
      ]);

      localStorage.setItem("zeal-impersonate", JSON.stringify({
        targetUserId: r.targetUserId ?? r.targetId,
        targetName: r.targetName,
        targetType,
        expiresAt: r.expiresAt,
      }));

      toast({
        title: `Impersonating ${targetName}`,
        description: "15-minute session started. All actions are audited.",
      });

      // SA-13: Cancel in-flight admin queries and clear cache before switching identity.
      void queryClient.cancelQueries();
      queryClient.clear();

      // SA-12: Route strictly by verified target type allowlist.
      // Open the actual target user's account page (/u/<username>) when available
      // so the admin immediately sees the impersonated user instead of their own
      // Super Admin cookie-backed /profile.
      const DESTINATION_BY_TYPE: Record<"user" | "consultant" | "ai", string> = {
        user: targetUsername ? `/u/${encodeURIComponent(targetUsername)}` : "/profile",
        consultant: targetUsername ? `/u/${encodeURIComponent(targetUsername)}` : "/profile",
        ai: `/ai-astrologers/${encodeURIComponent(String(r.targetId ?? r.targetUserId ?? targetId))}`,
      };
      router.push(DESTINATION_BY_TYPE[targetType] ?? "/profile");
    } finally {
      setStarting(null);
    }
  };

  const users = usersData?.users ?? [];
  const isLoading = tab === "ai" ? aiLoading : usersLoading;

  const tabs: { key: TabType; label: string; icon: typeof Users; count?: number }[] = [
    { key: "users", label: "Users", icon: Users, count: users.length },
    { key: "consultants", label: "Consultants", icon: UserCog },
    { key: "ai", label: "AI Consultants", icon: Bot, count: aiData?.length },
  ];

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
      className="max-w-5xl mx-auto space-y-6">
      {/* ─── Header ────────────────────────────────────────────────────────── */}
      <div>
        <h1 className="text-2xl lg:text-3xl font-black text-foreground flex items-center gap-2">
          <ShieldAlert className="w-6 h-6 text-rose-600 dark:text-rose-400" /> Impersonate
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Act as any user, consultant, or AI persona for 15 minutes. Every action is audited.
        </p>
      </div>

      {/* ─── Tabs ──────────────────────────────────────────────────────────── */}
      <div className="flex gap-1 p-1 bg-surface border border-border rounded-xl w-fit">
        {tabs.map((t) => (
          <button key={t.key} onClick={() => { setTab(t.key); setPreviewUser(null); }}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
              tab === t.key
                ? "bg-rose-500/15 text-rose-400"
                : "text-muted-foreground hover:text-foreground"
            }`}>
            <t.icon size={13} />
            {t.label}
            {t.count !== undefined && (
              <span className="ml-1 text-[10px] opacity-60">({t.count})</span>
            )}
          </button>
        ))}
      </div>

      {/* ─── Search ────────────────────────────────────────────────────────── */}
      {tab !== "ai" && (
        <div className="relative">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input value={search} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSearch(e.target.value)}
            placeholder={tab === "consultants" ? "Search consultants..." : "Search by email, name, or username..."}
            className="w-full pl-10 pr-4 py-3 bg-surface border border-border rounded-xl text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-rose-500/50" />
        </div>
      )}

      {/* ─── Content ───────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Left: List */}
        <div className="lg:col-span-2">
          {isLoading ? (
            <div className="flex justify-center py-16">
              <Loader2 className="w-6 h-6 animate-spin text-rose-600 dark:text-rose-400" />
            </div>
          ) : tab === "ai" ? (
            !aiData && aiError ? (
              <div role="alert" className="py-16 text-center text-sm text-muted-foreground">
                <p>Could not load AI consultants.</p>
                <button type="button" className="mt-2 font-bold underline" onClick={() => void refetchAi()}>
                  Retry
                </button>
              </div>
            ) : !aiData?.length ? (
              <EmptyState text="No AI consultants configured" />
            ) : (
              <div className="space-y-2">
                {aiData.map((ai) => (
                  <div key={ai.id}
                    className="flex items-center gap-3 p-4 bg-surface border border-border rounded-2xl hover:border-rose-500/30 transition-all cursor-pointer"
                    onClick={() => setPreviewUser(null)}>
                    <div className="w-10 h-10 rounded-full bg-gradient-to-br from-purple-600 to-indigo-700 flex items-center justify-center text-white font-bold overflow-hidden">
                      {ai.avatar ? <img src={ai.avatar} alt="" className="w-full h-full object-cover" /> :
                        ai.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-foreground truncate">{ai.name}</p>
                      <p className="text-xs text-muted-foreground truncate">{ai.category} {ai.isPaid ? `· ₹${ai.perMinuteRate}/min` : "· Free"}</p>
                    </div>
                    <div className="hidden md:flex items-center gap-1">
                      {ai.specialties.slice(0, 2).map((s) => (
                        <span key={s} className="text-[9px] px-1.5 py-0.5 rounded bg-purple-500/10 text-purple-400 border border-purple-500/20">{s}</span>
                      ))}
                    </div>
                    <button onClick={(e) => { e.stopPropagation(); startImpersonation(ai.id, "ai", ai.name); }}
                      disabled={starting === ai.id}
                      className="px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-700 text-white text-xs font-bold hover:opacity-90 disabled:opacity-50 flex items-center gap-1.5">
                      {starting === ai.id ? <Loader2 size={12} className="animate-spin" /> : <Bot size={12} />}
                      Talk as AI
                    </button>
                  </div>
                ))}
              </div>
            )
          ) : (
            users.length === 0 ? (
              <EmptyState text="No users found" />
            ) : (
              <div className="space-y-2">
                {users.map((u) => (
                  <div key={u.id}
                    className="flex items-center gap-3 p-4 bg-surface border border-border rounded-2xl hover:border-rose-500/30 transition-all cursor-pointer"
                    onClick={() => void loadPreview(u.id)}>
                    <div className="w-10 h-10 rounded-full bg-gradient-to-br from-slate-700 to-slate-800 flex items-center justify-center text-white font-bold overflow-hidden">
                      {u.avatar ? <img src={u.avatar} alt="" className="w-full h-full object-cover" /> :
                        (u.name || u.username || u.email).charAt(0).toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-foreground truncate">{u.name || u.username || "—"}</p>
                      <p className="text-xs text-muted-foreground truncate">{u.email}</p>
                    </div>
                    <span className="text-[10px] font-black uppercase tracking-wider px-2 py-1 rounded-md bg-surface-raised text-muted-foreground border border-border">
                      {u.role}
                    </span>
                    <button onClick={(e) => { e.stopPropagation(); startImpersonation(u.id, tab === "consultants" ? "consultant" : "user", u.name || u.email, u.username); }}
                      disabled={starting === u.id}
                      className="px-4 py-2 rounded-xl bg-gradient-to-r from-rose-600 to-red-700 text-white text-xs font-bold hover:opacity-90 disabled:opacity-50 flex items-center gap-1.5">
                      {starting === u.id ? <Loader2 size={12} className="animate-spin" /> : <UserCheck size={12} />}
                      Impersonate
                    </button>
                  </div>
                ))}
              </div>
            )
          )}
        </div>

        {/* Right: Preview + Quick Actions + Session Log */}
        <div className="space-y-4">
          {/* Profile Preview */}
          <div className="rounded-2xl border border-border bg-surface p-4">
            <h3 className="text-xs font-black uppercase tracking-widest text-muted-foreground flex items-center gap-1.5 mb-3">
              <Eye size={12} /> Profile Preview
            </h3>
            {loadingPreview ? (
              <div className="flex justify-center py-8">
                <Loader2 size={16} className="animate-spin text-muted-foreground" />
              </div>
            ) : previewUser ? (
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-full bg-gradient-to-br from-slate-700 to-slate-800 flex items-center justify-center text-white font-bold overflow-hidden">
                    {previewUser.avatar ? <img src={previewUser.avatar} alt="" className="w-full h-full object-cover" /> :
                      (previewUser.name || previewUser.email).charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <p className="text-sm font-bold text-foreground">{previewUser.name || previewUser.username || "—"}</p>
                    <p className="text-xs text-muted-foreground">{previewUser.email}</p>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className={`w-1.5 h-1.5 rounded-full ${previewUser.is_online ? "bg-emerald-400" : "bg-slate-500"}`} />
                      <span className="text-[10px] text-muted-foreground">{previewUser.is_online ? "Online" : "Offline"}</span>
                    </div>
                  </div>
                </div>

                {/* Recent messages */}
                {previewUser.recentMessages.length > 0 && (
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">Recent messages</p>
                    <div className="space-y-1">
                      {previewUser.recentMessages.slice(0, 3).map((m, i) => (
                        <p key={i} className="text-xs text-foreground/70 truncate pl-2 border-l-2 border-border">
                          {m.content}
                        </p>
                      ))}
                    </div>
                  </div>
                )}

                {/* Last session */}
                {previewUser.lastSession && (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Clock size={11} />
                    Last session: {new Date(previewUser.lastSession.createdAt).toLocaleDateString()} ({previewUser.lastSession.duration}min)
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground text-center py-6">
                Click a user to preview their profile
              </p>
            )}
          </div>

          {/* Quick Actions */}
          {previewUser && (
            <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}
              className="rounded-2xl border border-border bg-surface p-4">
              <h3 className="text-xs font-black uppercase tracking-widest text-muted-foreground flex items-center gap-1.5 mb-3">
                <Activity size={12} /> Quick Actions
              </h3>
              <div className="space-y-1.5">
                <QuickAction
                  icon={MessageSquare}
                  label="Send message as this user"
                  onClick={async () => {
                    await startImpersonation(previewUser.id, "user", previewUser.name || previewUser.email);
                    router.push("/chat");
                  }}
                />
                <QuickAction
                  icon={Calendar}
                  label="Make a booking as this user"
                  onClick={async () => {
                    await startImpersonation(previewUser.id, "user", previewUser.name || previewUser.email);
                    router.push("/explore");
                  }}
                />
                <QuickAction
                  icon={Wallet}
                  label="Manage wallet (Admin)"
                  href="/admin/wallet"
                />
              </div>
            </motion.div>
          )}

          {/* Session Log */}
          {sessionLog.length > 0 && (
            <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}
              className="rounded-2xl border border-border bg-surface p-4">
              <h3 className="text-xs font-black uppercase tracking-widest text-muted-foreground flex items-center gap-1.5 mb-3">
                <Clock size={12} /> Session Log
              </h3>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {sessionLog.map((entry, i) => (
                  <div key={i} className="flex items-start gap-2 text-xs">
                    <span className="text-muted-foreground font-mono text-[10px] shrink-0">
                      {new Date(entry.timestamp).toLocaleTimeString()}
                    </span>
                    <span className="text-foreground/80">{entry.action}: {entry.target}</span>
                  </div>
                ))}
              </div>
            </motion.div>
          )}
        </div>
      </div>

      {/* AUDIT-17: Server-side Impersonation History */}
      <ImpersonationHistory />
    </motion.div>
  );
}

function ImpersonationHistory() {
  const [rows, setRows] = useState<Array<{
    id: string;
    target_id: string;
    target_type: string;
    reason: string;
    status: string;
    created_at: string;
    termination_reason?: string | null;
  }>>([]);
  const [loaded, setLoaded] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const revoke = async (sessionId: string) => {
    setRevokingId(sessionId);
    try {
      const res = await fetch(`/api/admin/impersonate?sessionId=${encodeURIComponent(sessionId)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setRows((prev) => prev.map((r) => (r.id === sessionId ? { ...r, status: "revoked" } : r)));
        toast({ title: "Session revoked", variant: "success" });
      } else {
        toast({ title: "Could not revoke session", variant: "destructive" });
      }
    } catch {
      toast({ title: "Network error revoking session", variant: "destructive" });
    } finally {
      setRevokingId(null);
    }
  };

  useEffect(() => {
    let active = true;
    fetch("/api/admin/impersonate?history=1", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && Array.isArray(data?.history)) setRows(data.history);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  if (!loaded || rows.length === 0) return null;

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const exportJson = () => {
    downloadFile(JSON.stringify(rows, null, 2), `impersonation-history-${Date.now()}.json`, "application/json");
  };

  const exportCsv = () => {
    const escape = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const header = ["id", "target_type", "target_id", "reason", "status", "created_at", "termination_reason"].join(",");
    const lines = rows.map((r) =>
      [r.id, r.target_type, r.target_id, r.reason, r.status, r.created_at, r.termination_reason ?? ""].map(escape).join(","),
    );
    downloadFile([header, ...lines].join("\n"), `impersonation-history-${Date.now()}.csv`, "text/csv;charset=utf-8");
  };

  return (
    <div className="rounded-2xl border border-border bg-surface p-4">
      <div className="flex items-center justify-between gap-2 mb-3">
        <h3 className="text-xs font-black uppercase tracking-widest text-muted-foreground flex items-center gap-1.5">
          <Clock size={12} /> Recent Impersonation Sessions
        </h3>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={exportCsv}
            className="px-2 py-1 rounded-md border border-border bg-surface-raised text-[10px] font-bold text-foreground hover:bg-surface-overlay"
          >
            Export CSV
          </button>
          <button
            type="button"
            onClick={exportJson}
            className="px-2 py-1 rounded-md border border-border bg-surface-raised text-[10px] font-bold text-foreground hover:bg-surface-overlay"
          >
            Export JSON
          </button>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead>
            <tr className="border-b border-border text-muted-foreground">
              <th className="py-1.5 pr-3 font-medium">Type</th>
              <th className="py-1.5 pr-3 font-medium">Target</th>
              <th className="py-1.5 pr-3 font-medium">Reason</th>
              <th className="py-1.5 pr-3 font-medium">Status</th>
              <th className="py-1.5 pr-3 font-medium">Started</th>
              <th className="py-1.5 font-medium text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-border/50 last:border-0">
                <td className="py-2 pr-3 uppercase text-[10px] font-bold text-muted-foreground">{r.target_type}</td>
                <td className="py-2 pr-3 font-mono text-[11px] text-foreground">{r.target_id.slice(0, 12)}…</td>
                <td className="py-2 pr-3 text-foreground/80 truncate max-w-[200px]">{r.reason}</td>
                <td className="py-2 pr-3">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    r.status === "active"
                      ? "bg-emerald-500/15 text-emerald-400"
                      : r.status === "expired"
                        ? "bg-amber-500/15 text-amber-400"
                        : "bg-slate-500/15 text-slate-400"
                  }`}>
                    {r.status}
                  </span>
                </td>
                <td className="py-2 pr-3 text-muted-foreground whitespace-nowrap">
                  {new Date(r.created_at).toLocaleString()}
                </td>
                <td className="py-2 text-right">
                  {r.status === "active" && (
                    <button
                      type="button"
                      disabled={revokingId === r.id}
                      onClick={() => void revoke(r.id)}
                      className="px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-400 hover:bg-rose-500/25 text-[10px] font-bold disabled:opacity-40"
                    >
                      {revokingId === r.id ? "…" : "Revoke"}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="text-center py-16 border-2 border-dashed border-border rounded-3xl text-muted-foreground">
      {text}
    </div>
  );
}

function QuickAction({ icon: Icon, label, href, onClick }: { icon: typeof MessageSquare; label: string; href?: string; onClick?: () => void }) {
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-surface-raised transition-all group text-left"
      >
        <Icon size={13} className="text-muted-foreground group-hover:text-rose-400" />
        <span className="flex-1">{label}</span>
        <ArrowRight size={11} className="opacity-0 group-hover:opacity-100 transition-opacity" />
      </button>
    );
  }
  return (
    <a href={href}
      className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-surface-raised transition-all group">
      <Icon size={13} className="text-muted-foreground group-hover:text-rose-400" />
      <span className="flex-1">{label}</span>
      <ArrowRight size={11} className="opacity-0 group-hover:opacity-100 transition-opacity" />
    </a>
  );
}
