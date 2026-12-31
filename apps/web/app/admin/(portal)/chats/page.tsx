"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Loader2, MessageSquare } from "lucide-react";

interface ConversationRow {
  id: string;
  userId?: string | null;
  consultantId?: string | null;
  updatedAt?: string | null;
  createdAt?: string | null;
}

interface ChatsResponse {
  conversations: ConversationRow[];
  total: number;
}

export default function AdminChatsPage() {
  const { data, isLoading, isError, error, refetch } = useQuery<ChatsResponse>({
    queryKey: ["admin", "chats"],
    queryFn: async () => {
      const res = await fetch("/api/admin/chats", { cache: "no-store" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error((body as { error?: string }).error || `HTTP ${res.status}`);
      }
      return res.json();
    },
  });

  const conversations = data?.conversations ?? [];
  const total = data?.total ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl lg:text-3xl font-black text-foreground flex items-center gap-2">
          <MessageSquare className="w-6 h-6 text-[var(--color-primary)]" /> Chats
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          {isLoading ? "Loading conversations…" : `${total.toLocaleString()} conversation${total === 1 ? "" : "s"} tracked on the platform`}
        </p>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-20">
          <Loader2 className="w-8 h-8 animate-spin text-[var(--color-primary)]" />
        </div>
      ) : isError ? (
        <div className="rounded-2xl border border-rose-500/20 bg-surface p-8 text-center space-y-3">
          <AlertTriangle className="w-7 h-7 mx-auto text-rose-400" />
          <p className="text-sm font-semibold text-foreground">Failed to load conversations</p>
          <p className="text-xs text-muted-foreground">{error instanceof Error ? error.message : "Unknown error"}</p>
          <button
            onClick={() => void refetch()}
            className="rounded-xl border border-border px-4 py-2 text-xs font-semibold text-foreground hover:bg-surface-raised"
          >
            Retry
          </button>
        </div>
      ) : conversations.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-surface p-12 text-center space-y-2">
          <MessageSquare className="w-8 h-8 mx-auto text-muted-foreground/60" />
          <p className="text-sm font-semibold text-foreground">No conversations found</p>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            Private message contents are protected. Conversation metadata appears here as chats begin.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-border bg-surface overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-3">Conversation ID</th>
                <th className="px-4 py-3">User ID</th>
                <th className="px-4 py-3">Consultant ID</th>
                <th className="px-4 py-3">Last Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {conversations.map((c) => (
                <tr key={c.id} className="hover:bg-surface-raised/40">
                  <td className="px-4 py-3 font-mono text-xs text-foreground">{c.id.slice(0, 8)}…</td>
                  <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{c.userId ? `${c.userId.slice(0, 8)}…` : "—"}</td>
                  <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{c.consultantId ? `${c.consultantId.slice(0, 8)}…` : "—"}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">
                    {c.updatedAt ? new Date(c.updatedAt).toLocaleString() : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
