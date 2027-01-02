"use client";

import { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChevronRight,
  Compass,
  Loader2,
  MessageCircle,
  Search,
  Sparkles,
  Users,
  Bot,
  CircleDot,
  Pin,
  Archive,
  Pencil,
} from "lucide-react";
import { useConversations, type ConversationItem } from "@/hooks/useConversations";
import { humanMessageText } from "@/lib/chat/attachment-types";
import { cn } from "@zeal/ui";
import { motion, AnimatePresence } from "framer-motion";
import { ChatExpertPicker } from "./ChatExpertPicker";

interface Props {
  currentUserId: string;
  initialConversations: ConversationItem[];
}

type TabKey = "all" | "ai" | "human" | "unread" | "archived";

const TABS: { key: TabKey; label: string; icon: typeof MessageCircle }[] = [
  { key: "all", label: "All", icon: MessageCircle },
  { key: "ai", label: "AI", icon: Bot },
  { key: "human", label: "Experts", icon: Users },
  { key: "unread", label: "Unread", icon: CircleDot },
  { key: "archived", label: "Archived", icon: Archive },
];

function formatRelative(ts: string | null): string {
  if (!ts) return "";
  const now = Date.now();
  const then = new Date(ts).getTime();
  const diff = Math.max(0, now - then);
  const min = Math.floor(diff / 60_000);
  if (min < 1) return "now";
  if (min < 60) return `${min}m`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h`;
  const day = Math.floor(hr / 24);
  if (day < 7) return `${day}d`;
  return new Date(ts).toLocaleDateString([], { month: "short", day: "numeric" });
}

type GroupKey = "Today" | "Yesterday" | "This Week" | "Older";

function groupKey(ts: string | null): GroupKey {
  if (!ts) return "Older";
  const d = new Date(ts);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfYesterday = new Date(startOfToday.getTime() - 86_400_000);
  const startOfWeek = new Date(startOfToday.getTime() - 6 * 86_400_000);
  if (d >= startOfToday) return "Today";
  if (d >= startOfYesterday) return "Yesterday";
  if (d >= startOfWeek) return "This Week";
  return "Older";
}

export function InstagramInboxList(props: Props) {
  return <Inbox key={props.currentUserId} {...props} />;
}

function Inbox({ currentUserId, initialConversations }: Props) {
  const pathname = usePathname();
  const { conversations, refresh, isLoading, error, archiveUnavailable } = useConversations(
    currentUserId, initialConversations, "/api/chat/conversations?includeArchived=1",
  );
  const [query, setQuery] = useState("");
  const [activeTab, setActiveTab] = useState<TabKey>("all");
  const [browsingExperts, setBrowsingExperts] = useState(false);
  const [archivePending, setArchivePending] = useState<string | null>(null);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [searchVersion, setSearchVersion] = useState(0);
  const [remoteSearch, setRemoteSearch] = useState<{
    key: string;
    ids: Set<string>;
    failed?: boolean;
  } | null>(null);

  const term = query.trim().toLowerCase();
  const archivedTab = activeTab === "archived";
  const searchKey = term.length >= 2 && activeTab !== "human"
    ? JSON.stringify([archivedTab, term, searchVersion]) : null;

  useEffect(() => {
    if (!searchKey) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const ids = new Set<string>();
      try {
        const limit = 100;
        for (let offset = 0; ; offset += limit) {
          const qs = new URLSearchParams({ q: term, limit: String(limit), offset: String(offset) });
          if (archivedTab) qs.set("archived", "1");
          const res = await fetch(`/api/chat/conversations/search?${qs}`, {
            cache: "no-store", signal: controller.signal,
          });
          if (!res.ok) throw new Error("Search failed");
          const data = await res.json();
          if (!Array.isArray(data.conversations)) throw new Error("Invalid search response");
          for (const row of data.conversations) ids.add(row.id);
          if (controller.signal.aborted) return;
          if (data.conversations.length < limit) break;
        }
        setRemoteSearch({ key: searchKey, ids });
      } catch {
        if (!controller.signal.aborted) setRemoteSearch({ key: searchKey, ids, failed: true });
      }
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [archivedTab, searchKey, term]);

  async function toggleArchive(conv: ConversationItem) {
    setArchivePending(conv.sessionId);
    setArchiveError(null);
    try {
      const res = await fetch(`/api/chat/${encodeURIComponent(conv.sessionId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isArchived: !conv.isArchived }),
      });
      if (!res.ok) throw new Error("Archive update failed");
      await refresh({ supersede: true });
      setSearchVersion((version) => version + 1);
    } catch {
      setArchiveError(conv.isArchived ? "Could not unarchive this conversation." : "Could not archive this conversation.");
    } finally {
      setArchivePending(null);
    }
  }

  const browseExperts = () => {
    setActiveTab("human");
    setBrowsingExperts(true);
  };

  const searchResult = searchKey && remoteSearch?.key === searchKey ? remoteSearch : null;
  const filtered = useMemo(() => conversations.filter((conv) => {
    if (Boolean(conv.isArchived) !== archivedTab) return false;
    if (activeTab === "ai" && !conv.isAI) return false;
    if (activeTab === "human" && conv.isAI) return false;
    if (activeTab === "unread" && !conv.unreadCount) return false;
    return !term || searchResult?.ids.has(conv.sessionId)
      || [conv.partnerName, conv.title, conv.lastMessage].some((text) => text?.toLowerCase().includes(term));
  }), [activeTab, archivedTab, conversations, searchResult, term]);

  const grouped = useMemo(() => {
    const groups = new Map<GroupKey, ConversationItem[]>();
    for (const c of filtered) {
      const key = groupKey(c.lastMessageTime);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(c);
    }
    return groups;
  }, [filtered]);

  const groupOrder: GroupKey[] = ["Today", "Yesterday", "This Week", "Older"];
  const active = conversations.filter((conv) => !conv.isArchived);
  const archivedCount = conversations.length - active.length;
  const totalUnread = active.reduce((sum, c) => sum + (c.unreadCount ?? 0), 0);
  const hasUnreadCounts = active.some((item) => typeof item.unreadCount === "number");
  const aiCount = active.filter((c) => c.isAI).length;
  const humanCount = active.length - aiCount;
  const counts = { all: active.length, ai: aiCount, human: humanCount, unread: totalUnread, archived: archiveUnavailable ? 0 : archivedCount };

  if (browsingExperts) {
    return <ChatExpertPicker key={currentUserId} customerId={currentUserId} onBack={() => setBrowsingExperts(false)} />;
  }

  return (
    <div className="flex flex-col h-full bg-background select-none">
      {/* Header */}
      <div className="flex-none px-5 pt-5 pb-3">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-black tracking-tight text-foreground">Messages</h1>
            {totalUnread > 0 && (
              <motion.span
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                className="px-2 py-0.5 rounded-full bg-[var(--color-primary)] text-white text-[10px] font-black min-w-[20px] text-center"
              >
                {totalUnread > 99 ? "99+" : totalUnread}
              </motion.span>
            )}
          </div>
          <button
            type="button"
            onClick={browseExperts}
            className="p-2.5 rounded-xl bg-gradient-to-br from-[var(--color-primary)] to-[var(--color-primary-hover)] text-white hover:opacity-90 active:scale-95 transition-all shadow-lg shadow-[var(--color-primary)]/20"
            aria-label="Browse Experts"
          >
            <Compass size={16} />
          </button>
        </div>

        {/* Search */}
        <div className="relative mb-3">
          <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            placeholder="Search conversations..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2.5 bg-surface-raised border border-border rounded-xl text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-[var(--color-primary)]/50 focus:ring-1 focus:ring-[var(--color-primary)]/20 transition-all"
          />
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-1 p-1 bg-surface-raised rounded-xl border border-border">
          {TABS.filter((tab) => tab.key !== "unread" || hasUnreadCounts || activeTab === "unread").map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.key;
            const count = counts[tab.key];
            return (
              <button
                key={tab.key}
                type="button"
                aria-label={tab.label}
                aria-pressed={isActive}
                onClick={() => setActiveTab(tab.key)}
                className={cn(
                  "flex-1 shrink-0 flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-[0.04em] whitespace-nowrap transition-all",
                  isActive
                    ? "bg-gradient-to-br from-[var(--color-primary)] to-[var(--color-primary-hover)] text-white shadow-md"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon size={11} />
                <span className="hidden sm:inline">{tab.label}</span>
                {count > 0 && (
                  <span className={cn(
                    "px-1 rounded-full text-[8px] min-w-[14px] text-center",
                    isActive ? "bg-white/20" : "bg-surface",
                  )}>
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Conversation list */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar pb-[calc(max(env(safe-area-inset-bottom),12px)+100px)] md:pb-6">
        {error && <p className="px-5 py-3 text-sm text-muted-foreground" role="status">
          {error} <button type="button" className="underline" onClick={() => void refresh()}>Retry</button>
        </p>}
        {archivedTab && archiveUnavailable && <p className="px-5 py-3 text-sm text-muted-foreground" role="status">
          Some archive information is unavailable. <button type="button" className="underline" onClick={() => void refresh()}>Retry</button>
        </p>}
        {archiveError && <p role="alert" className="px-5 py-3 text-sm text-rose-500">{archiveError}</p>}
        {searchResult?.failed && <p role="status" className="px-5 py-3 text-sm text-muted-foreground">
          Could not search message history. <button type="button" className="underline" onClick={() => setSearchVersion((version) => version + 1)}>Retry</button>
        </p>}
        {isLoading && conversations.length === 0 ? (
          <div className="px-5 py-4 space-y-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 animate-pulse">
                <div className="w-12 h-12 rounded-full bg-surface-raised shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 bg-surface-raised rounded w-1/3" />
                  <div className="h-2.5 bg-surface-raised rounded w-2/3" />
                </div>
              </div>
            ))}
          </div>
        ) : searchKey && !searchResult && filtered.length === 0 ? (
          <div role="status" className="flex items-center justify-center py-10 text-xs text-muted-foreground gap-2">
            <Loader2 size={14} className="animate-spin" />
            Searching conversations...
          </div>
        ) : filtered.length === 0 ? (
          error || searchResult?.failed || (archivedTab && archiveUnavailable)
            ? null : <EmptyState tab={activeTab} hasQuery={Boolean(term)} onBrowseExperts={browseExperts} />
        ) : (
          <div className="pb-4">
            {groupOrder.map((group) => {
              const items = grouped.get(group);
              if (!items || items.length === 0) return null;
              return (
                <div key={group}>
                  <div className="sticky top-0 z-10 px-5 py-2 bg-background/95 backdrop-blur-sm border-b border-border/50">
                    <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                      {group}
                    </span>
                  </div>
                  <AnimatePresence initial={false}>
                    {items.map((conv) => (
                      <ConversationRow
                        key={conv.sessionId}
                        conv={conv}
                        isActive={pathname === `/chat/${conv.sessionId}`}
                        currentUserId={currentUserId}
                        onArchive={() => void toggleArchive(conv)}
                        archiveDisabled={archivePending !== null}
                      />
                    ))}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        )}

        {/* Pull to refresh indicator */}
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={isLoading}
          className="w-full py-3 text-[10px] font-bold text-muted-foreground hover:text-foreground transition-colors uppercase tracking-wider flex items-center justify-center gap-1.5 disabled:opacity-50"
        >
          {isLoading && <Loader2 size={10} className="animate-spin" />}
          {isLoading ? "Updating…" : "Refresh conversations"}
        </button>
      </div>
    </div>
  );
}

function stripPreviewMarkdown(text: string): string {
  return text
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    .replace(/`([^`]*)`/g, "$1");
}

function ConversationRow({
  conv,
  isActive,
  currentUserId,
  onArchive,
  archiveDisabled,
}: {
  conv: ConversationItem;
  isActive: boolean;
  currentUserId: string;
  onArchive: () => void;
  archiveDisabled: boolean;
}) {
  const isMeLast = conv.lastMessageSenderId === currentUserId;
  const unread = conv.unreadCount ?? 0;

  return (
    <motion.div
      className="flex items-center gap-1 pr-3"
      layout
      initial={{ opacity: 0, x: -8 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -8 }}
      transition={{ type: "spring", stiffness: 500, damping: 30 }}
    >
      <Link
        href={`/chat/${conv.sessionId}`}
        className={cn(
          "flex flex-1 min-w-0 items-center gap-3 px-5 py-3 transition-all relative group",
          isActive
            ? "bg-[var(--color-primary)]/10"
            : "hover:bg-surface-raised",
          unread > 0 && !isActive && "bg-[var(--color-primary)]/[0.03]",
        )}
      >
        {/* Active indicator */}
        {isActive && (
          <motion.div
            layoutId="activeIndicator"
            className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-gradient-to-b from-[var(--color-primary)] to-[var(--color-primary-hover)]"
          />
        )}

        {/* Avatar */}
        <div className="relative shrink-0">
          <div className={cn(
            "w-12 h-12 rounded-full overflow-hidden border-2 transition-all",
            isActive
              ? "border-[var(--color-primary)]"
              : "border-border group-hover:border-[var(--color-primary)]/30",
            conv.isAI && "ring-2 ring-[var(--color-primary)]/20",
          )}>
            {conv.partnerAvatar ? (
              <img
                src={conv.partnerAvatar}
                alt={conv.partnerName}
                className="w-full h-full object-cover bg-surface"
              />
            ) : (
              <div className={cn(
                "w-full h-full flex items-center justify-center font-black text-sm",
                conv.isAI
                  ? "bg-gradient-to-br from-[var(--color-primary)] to-[var(--color-primary-hover)] text-white"
                  : "bg-gradient-to-br from-emerald-400 to-emerald-600 text-white",
              )}>
                {conv.partnerName.charAt(0).toUpperCase()}
              </div>
            )}
          </div>

          {/* Online indicator */}
          {conv.isOnline && (
            <div className="absolute bottom-0 right-0 w-3.5 h-3.5 bg-emerald-500 border-2 border-background rounded-full">
              <div className="w-full h-full rounded-full bg-emerald-500 animate-ping opacity-75" />
            </div>
          )}

          {/* AI badge */}
          {conv.isAI && (
            <span className="absolute -top-0.5 -right-0.5 px-1 py-0.5 rounded-full bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-primary-hover)] text-white text-[6px] font-black flex items-center gap-0.5 shadow-sm">
              <Sparkles className="w-2 h-2" /> AI
            </span>
          )}

          {/* Pinned badge */}
          {conv.isPinned && (
            <span className="absolute -top-0.5 -left-0.5 p-0.5 rounded-full bg-amber-500 text-white shadow-sm">
              <Pin className="w-2 h-2" fill="currentColor" />
            </span>
          )}
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-1 mb-0.5">
            <h2 className={cn(
              "text-sm truncate flex items-center gap-1.5",
              unread > 0 ? "font-black text-foreground" : "font-bold text-foreground",
            )}>
              {conv.title || conv.partnerName}
              {conv.isTyping && (
                <span className="flex gap-0.5">
                  <span className="w-1 h-1 rounded-full bg-[var(--color-primary)] animate-bounce" />
                  <span className="w-1 h-1 rounded-full bg-[var(--color-primary)] animate-bounce [animation-delay:150ms]" />
                  <span className="w-1 h-1 rounded-full bg-[var(--color-primary)] animate-bounce [animation-delay:300ms]" />
                </span>
              )}
            </h2>
            <span className={cn(
              "text-[10px] shrink-0 font-medium",
              unread > 0 ? "text-[var(--color-primary)] font-bold" : "text-muted-foreground",
            )}>
              {formatRelative(conv.lastMessageTime)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-1">
            <p className={cn(
              "text-xs truncate flex items-center gap-1",
              unread > 0 ? "text-foreground font-medium" : "text-muted-foreground",
            )}>
              {isMeLast && <span className="text-muted-foreground">You:</span>}
              <span>{stripPreviewMarkdown(conv.isAI ? (conv.lastMessage ?? "") : humanMessageText(conv.lastMessage ?? "")) || "Start a conversation"}</span>
            </p>
            {unread > 0 && (
              <span className="shrink-0 px-1.5 py-0.5 rounded-full bg-[var(--color-primary)] text-white text-[9px] font-black min-w-[18px] text-center">
                {unread > 9 ? "9+" : unread}
              </span>
            )}
          </div>
        </div>

        {/* Quick actions for AI conversations */}
        {conv.isAI && (
          <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={async (e) => {
                e.preventDefault();
                e.stopPropagation();
                const next = window.prompt("Rename conversation (1–120 characters):", conv.partnerName);
                if (next === null) return;
                const trimmed = next.trim();
                if (!trimmed || trimmed.length > 120) return;
                const res = await fetch(`/api/chat/${conv.sessionId}`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ title: trimmed }),
                });
                if (res.ok) {
                  window.dispatchEvent(new CustomEvent("zeal:refresh-conversations"));
                }
              }}
              className="p-1 rounded-lg hover:bg-surface-raised text-muted-foreground hover:text-foreground transition-colors"
              aria-label="Rename conversation"
              title="Rename"
            >
              <Pencil size={12} />
            </button>
            <button
              type="button"
              onClick={async (e) => {
                e.preventDefault();
                e.stopPropagation();
                await fetch(`/api/chat/${conv.sessionId}`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ isPinned: !conv.isPinned }),
                });
                window.dispatchEvent(new CustomEvent("zeal:refresh-conversations"));
              }}
              className="p-1 rounded-lg hover:bg-amber-500/15 text-muted-foreground hover:text-amber-400 transition-colors"
              aria-label={conv.isPinned ? "Unpin conversation" : "Pin conversation"}
              title={conv.isPinned ? "Unpin" : "Pin"}
            >
              <Pin size={12} fill={conv.isPinned ? "currentColor" : "none"} />
            </button>
          </div>
        )}

        {/* Chevron */}
        <ChevronRight
          size={14}
          className="text-muted-foreground/50 group-hover:text-muted-foreground transition-colors shrink-0"
        />
      </Link>
      {typeof conv.isArchived === "boolean" && <button
        type="button"
        onClick={onArchive}
        disabled={archiveDisabled}
        className="p-2 rounded-lg hover:bg-surface-raised text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50"
        aria-label={conv.isArchived ? "Unarchive conversation" : "Archive conversation"}
        title={conv.isArchived ? "Unarchive" : "Archive"}
      >
        <Archive size={14} />
      </button>}
    </motion.div>
  );
}

function EmptyState({ tab, hasQuery, onBrowseExperts }: { tab: TabKey; hasQuery: boolean; onBrowseExperts: () => void }) {
  if (hasQuery) {
    return (
      <div className="h-64 flex flex-col items-center justify-center p-6 text-center">
        <Search size={28} className="text-muted-foreground/50 mb-3" />
        <p className="text-sm font-bold text-muted-foreground">No results found</p>
        <p className="text-xs text-muted-foreground mt-1">Try a different search term</p>
      </div>
    );
  }

  const messages: Record<TabKey, { title: string; desc: string; icon: typeof MessageCircle }> = {
    all: {
      title: "No conversations yet",
      desc: "Start a session from a consultant's profile or try a free service.",
      icon: MessageCircle,
    },
    ai: {
      title: "No AI chats yet",
      desc: "Try a free AI service or start a chat with an AI consultant.",
      icon: Bot,
    },
    human: {
      title: "No expert chats yet",
      desc: "Browse online experts and start a consultation.",
      icon: Users,
    },
    unread: {
      title: "All caught up!",
      desc: "No unread messages. You're all set.",
      icon: CircleDot,
    },
    archived: {
      title: "No archived chats",
      desc: "Archived conversations will appear here.",
      icon: Archive,
    },
  };

  const msg = messages[tab];
  const Icon = msg.icon;
  const browseClass = "mt-4 px-4 py-2 rounded-xl bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-primary-hover)] text-white text-xs font-bold hover:opacity-90 active:scale-95 transition-all";

  return (
    <div className="h-64 flex flex-col items-center justify-center p-6 text-center">
      <div className="w-14 h-14 rounded-2xl bg-surface-raised border border-border flex items-center justify-center mb-3">
        <Icon size={24} className="text-muted-foreground/50" />
      </div>
      <p className="text-sm font-bold text-foreground">{msg.title}</p>
      <p className="text-xs text-muted-foreground mt-1 max-w-[220px]">{msg.desc}</p>
      {tab === "human"
        ? <button type="button" onClick={onBrowseExperts} className={browseClass}>Browse Consultants</button>
        : <Link href="/explore#consultants" className={browseClass}>Browse Consultants</Link>}
    </div>
  );
}
