"use client";
// ═══════════════════════════════════════════════════════════════════════════════
// Admin Chat Inbox — conversation list with search, presence, realtime
// ═══════════════════════════════════════════════════════════════════════════════

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, Edit3, MessageCircle, Search, Sparkles } from "lucide-react";
import { useConversations } from "@/hooks/admin/admin-useConversations";
import type { ConversationItem } from "@/hooks/admin/admin-useConversations";
import { humanMessageText } from "@/lib/chat/attachment-types";
import { cn } from "@zeal/ui";

interface Props {
  currentUserId: string;
  initialConversations: ConversationItem[];
}

const rel = (ts: string | null) => {
  if (!ts) return "";
  const d = Math.max(0, Date.now() - new Date(ts).getTime());
  const m = Math.floor(d / 60000);
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  const dy = Math.floor(h / 24);
  if (dy < 7) return `${dy}d`;
  return new Date(ts).toLocaleDateString([], { month: "short", day: "numeric" });
};

export function InboxList({ currentUserId, initialConversations }: Props) {
  const pathname = usePathname();
  const { conversations, error, isLoading, refresh } = useConversations(currentUserId, initialConversations);
  const [q, setQ] = useState("");

  const filtered = conversations.filter((c) =>
    c.partnerName.toLowerCase().includes(q.toLowerCase())
  );
  const online = conversations.filter((c) => c.isOnline);

  return (
    <div className="flex flex-col h-full bg-surface select-none">
      {/* Header */}
      <div className="flex-none h-16 px-5 border-b border-border flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-black tracking-tight text-foreground">Messages</h1>
          <span className="px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-600 dark:text-purple-400 text-xs font-bold border border-purple-500/30">
            {conversations.length}
          </span>
        </div>
        <Link
          href="/explore"
          aria-label="Start new consultation"
          className="p-2 rounded-xl bg-surface-raised hover:bg-surface-overlay text-muted-foreground hover:text-foreground active:scale-95 transition-colors"
        >
          <Edit3 size={18} />
        </Link>
      </div>

      {/* Search */}
      <div className="p-3">
        <div className="relative">
          <Search
            size={15}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
            aria-hidden
          />
          <input
            type="text"
            placeholder="Search seekers..."
            aria-label="Search seekers"
            value={q}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setQ(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-surface-raised border border-border rounded-xl text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-purple-500/50 transition-colors"
          />
        </div>
      </div>

      {/* Online row */}
      {online.length > 0 && (
        <div className="py-2 px-4 border-b border-border flex items-center gap-3 overflow-x-auto hide-scrollbar">
          {online.map((p) => (
            <Link
              key={p.sessionId}
              href={`/admin/consultant/chat/${p.sessionId}`}
              className="flex flex-col items-center gap-1 shrink-0 active:scale-95 transition-transform"
            >
              <div className="relative">
                <div className="w-12 h-12 rounded-full p-[2px] bg-gradient-to-tr from-purple-500 via-pink-500 to-emerald-400">
                  {p.partnerAvatar ? (
                    <img
                      src={p.partnerAvatar}
                      alt={p.partnerName}
                      className="w-full h-full rounded-full object-cover bg-slate-900 border border-slate-950"
                    />
                  ) : (
                    <div className="w-full h-full rounded-full bg-slate-900 border border-slate-950 flex items-center justify-center font-bold text-xs text-white">
                      {p.partnerName.charAt(0)}
                    </div>
                  )}
                </div>
                <div className="absolute bottom-0 right-0 w-3.5 h-3.5 bg-emerald-500 border-2 border-surface rounded-full" />
              </div>
              <span className="text-[10px] text-muted-foreground font-medium max-w-[54px] truncate">
                {p.partnerName.split(" ")[0]}
              </span>
            </Link>
          ))}
        </div>
      )}

      {/* Conversation list */}
      <div className="flex-1 overflow-y-auto divide-y divide-border">
        {error && <p className="px-4 py-3 text-sm text-muted-foreground" role="status">
          {error} <button type="button" className="underline" onClick={() => void refresh()}>Retry</button>
        </p>}
        {isLoading && conversations.length === 0 ? (
          <p className="px-4 py-3 text-sm text-muted-foreground" role="status">Loading conversations…</p>
        ) : filtered.length === 0 ? error ? null : (
          <div className="h-64 flex flex-col items-center justify-center p-6 text-center">
            <MessageCircle size={32} className="text-muted-foreground mb-2" />
            <p className="text-sm font-bold text-foreground">No chats found</p>
            <p className="text-xs text-muted-foreground mt-1 max-w-[200px]">
              Seekers who start a chat will appear here.
            </p>
          </div>
        ) : (
          filtered.map((conv) => {
            const on = pathname === `/admin/consultant/chat/${conv.sessionId}`;
            const meLast = conv.lastMessageSenderId === currentUserId;
            return (
              <Link
                key={conv.sessionId}
                href={`/admin/consultant/chat/${conv.sessionId}`}
                className={cn(
                  "flex items-center gap-3.5 px-4 py-3.5 transition-colors group relative",
                  on
                    ? "bg-purple-500/15 border-l-4 border-purple-500"
                    : "hover:bg-surface-raised"
                )}
              >
                <div className="relative shrink-0">
                  {conv.partnerAvatar ? (
                    <img
                      src={conv.partnerAvatar}
                      alt={conv.partnerName}
                      className="w-12 h-12 rounded-full object-cover bg-slate-900"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-full bg-gradient-to-br from-purple-500 to-indigo-600 border border-border flex items-center justify-center font-bold text-sm text-white">
                      {conv.partnerName.charAt(0)}
                    </div>
                  )}
                  {conv.isOnline && (
                    <div className="absolute bottom-0 right-0 w-3 h-3 bg-emerald-500 border-2 border-surface rounded-full" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-1 mb-0.5">
                    <h2 className="text-sm font-bold text-foreground truncate flex items-center gap-1.5">
                      {conv.partnerName}
                      {conv.isAI && (
                        <Sparkles size={12} className="text-purple-600 dark:text-purple-400 shrink-0" />
                      )}
                    </h2>
                    <span className="text-[11px] text-slate-500 shrink-0">
                      {rel(conv.lastMessageTime)}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground truncate flex items-center gap-1">
                    {meLast && <span className="text-slate-500">You:</span>}
                    <span>{(conv.isAI ? conv.lastMessage : humanMessageText(conv.lastMessage ?? "")) || "Start a conversation"}</span>
                  </p>
                </div>
                {Boolean(conv.unreadCount) && <span className="rounded-full bg-purple-600 px-2 py-0.5 text-xs text-white" aria-label={`${conv.unreadCount} unread messages`}>{conv.unreadCount}</span>}
                <ChevronRight
                  size={16}
                  className="text-muted-foreground group-hover:text-foreground transition-colors shrink-0"
                />
              </Link>
            );
          })
        )}
      </div>
    </div>
  );
}
