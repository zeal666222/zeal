"use client";
// ═══════════════════════════════════════════════════════════════════════════════
// ChatInterface — Ultra-premium astrology chat with DG-beating design
// Features: Birth card, info cards, moon phase, chart toggles, premium bubbles
// ═══════════════════════════════════════════════════════════════════════════════
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  AlertTriangle, ArrowLeft, CheckCheck, ChevronUp, Coins, Heart, Home,
  Loader2, MessageCircle, Moon, Paperclip, Send, ShieldCheck, Sparkles,
  Briefcase, Clock, BarChart3, WifiOff, X, Trash2, MapPin, Calendar,
  Timer, Star, Zap, Crown, Sun, Sunrise, ChevronDown, Pencil, Eraser, RotateCcw, Square, FileText,
} from "lucide-react";
import Image from "next/image";
import { useChat, type BillingInfo, type ChatMessage, type StageEvent, type Suggestion } from "@/hooks/useChat";
import { useTyping } from "@/hooks/useTyping";
import { useHumanChatReceipts } from "@/hooks/use-human-chat-receipts";
import { useHumanAttachments } from "@/hooks/use-human-attachments";
import { AttachmentDrafts, AttachmentPicker, HumanAttachments } from "@/components/chat/HumanAttachments";
import { AiChatAttachmentsPanel } from "@/components/chat/AiChatAttachments";
import { useAuth } from "@/components/providers/SupabaseAuthProvider";
import { humanMessageText } from "@/lib/chat/attachment-types";
import { hasSeenMessage, type HumanReadCursor } from "@/lib/chat/human-messages";
import { useConnection } from "@zeal/realtime";
import { BillingPanel } from "./BillingPanel";
import { WalletGateDialog, type WalletGateInfo } from "@/components/billing/WalletGateDialog";
import { BirthIntakeModal } from "@/components/chat/BirthIntakeModal";
import { ProfileAuthorizationCard } from "@/components/chat/ProfileAuthorizationCard";
import { useRoomIntake } from "@/lib/chat/use-room-intake";
import { cn, BrandLoader, PendingDot, StreamingIndicator, ConfirmDialog } from "@zeal/ui";
import { ChatWelcomeSuggestions } from "./ChatWelcomeSuggestions";
import { ChatKundaliChart, type ChatKundaliData } from "@/components/astrology/ChatKundaliChart";
import { TarotCardPicker, type TarotCard } from "@/components/chat/TarotCardPicker";
import { computeKundali } from "@/lib/kundali/engine";
import { ChartTraditionToggle } from "./ChartTraditionToggle";
import { chartSnapshotDecision, legacyChartAllowed, isWesternSnapshot, selectPrivateKundaliChart, privateKundaliMethodLabel, privateKundaliTabs, requestedChartDivisions, inlineChartFor, bindChartReplies, chartReplyRevisionsKey, parseChartReplyRevisions, PRIVATE_CHART_LABELS, type PrivateChartTab, type ChartReplyRevisions } from "@/lib/chat/private-kundali";
import type { PrivateKundaliChart } from "@zeal/astrology/types";
import type { TarotSpreadEvent } from "@/hooks/useChat";

interface Props {
  conversationId: string;
  currentUserId: string;
  partnerId: string;
  partnerName: string;
  partnerAvatar?: string | null;
  consultantCategory?: string | null;
  isAI?: boolean;
  partnerIsOnline?: boolean | null;
  privateKundali?: boolean;
  sharedProfile?: boolean;
  profileSyncEnabled?: boolean;
  rate?: number;
  activeSessionId?: string | null;
  activeSessionRate?: number;
}

const CONSULTANT_TOPICS: Record<string, string> = {
  ASTROLOGER: "astrology", TAROT: "Tarot", NUMEROLOGIST: "numerology",
  PALMIST: "palmistry", VASTU: "Vastu", PSYCHOLOGIST: "wellbeing", HEALER: "wellbeing practices",
};

function formatTime(ts: string) {
  return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function dayLabel(ts: string) {
  const d = new Date(ts);
  const now = new Date();
  const yesterday = new Date();
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString([], {
    month: "short",
    day: "numeric",
    ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
  });
}

function parseTarotFromContent(content: string): { spread: string; spreadName: string; cards: TarotCard[] } | null {
  const match = content.match(/^<!--tarot:(.+?)-->\n?/);
  if (!match?.[1]) return null;
  try {
    const data = JSON.parse(match[1]);
    if (!Array.isArray(data.cards)) return null;
    const name = data.spread === "celtic" && data.cards.length === 5 ? "Five-card cross (earlier draw)" : data.spreadName;
    return { spread: data.spread, spreadName: "Rider–Waite–Smith · " + name, cards: data.cards };
  } catch { return null; }
}

function stripTarotPrefix(content: string): string {
  return content.replace(/^<!--tarot:.+?-->\n?/, "");
}

const MarkdownBlock = memo(function MarkdownBlock({ content }: { content: string }) {
  const lines = content.split("\n");
  const elements: React.ReactNode[] = [];
  let listItems: React.ReactNode[] = [];

  const flushList = () => {
    if (listItems.length > 0) {
      elements.push(
        <ul key={`list-${elements.length}`} className="list-disc list-inside space-y-1 my-2">
          {listItems}
        </ul>
      );
      listItems = [];
    }
  };

  const parseInline = (text: string, keyPrefix: string): React.ReactNode => {
    const parts = text.split(/(!\[[^\]]*\]\([^)]+\)|\[[^\]]+\]\([^)]+\))/g);
    return parts.map((part, i) => {
      const imgMatch = part.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
      if (imgMatch) {
        return (
          <img
            key={`${keyPrefix}-img-${i}`}
            src={imgMatch[2]}
            alt={imgMatch[1] || "attachment"}
            className="max-w-full rounded-xl border border-border/50 my-2"
            loading="lazy"
          />
        );
      }
      const linkMatch = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (linkMatch) {
        return (
          <a
            key={`${keyPrefix}-link-${i}`}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[var(--color-primary)] underline underline-offset-2 text-xs"
          >
            <Paperclip size={10} /> {linkMatch[1]}
          </a>
        );
      }
      if (!part.trim()) return null;

      const formatted = part.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g).map((segment, j) => {
        if (segment.startsWith("**") && segment.endsWith("**")) {
          return <strong key={`${keyPrefix}-b-${j}`} className="font-bold">{segment.slice(2, -2)}</strong>;
        }
        if (segment.startsWith("*") && segment.endsWith("*") && !segment.startsWith("**")) {
          return <em key={`${keyPrefix}-i-${j}`} className="italic">{segment.slice(1, -1)}</em>;
        }
        if (segment.startsWith("`") && segment.endsWith("`")) {
          return <code key={`${keyPrefix}-c-${j}`} className="px-1.5 py-0.5 rounded bg-surface-raised text-xs font-mono">{segment.slice(1, -1)}</code>;
        }
        return <span key={`${keyPrefix}-t-${j}`}>{segment}</span>;
      });
      return <span key={`${keyPrefix}-p-${i}`}>{formatted}</span>;
    });
  };

  lines.forEach((line, idx) => {
    const trimmed = line.trim();

    if (!trimmed) {
      flushList();
      elements.push(<br key={`br-${idx}`} />);
      return;
    }

    if (trimmed.startsWith("### ")) {
      flushList();
      elements.push(
        <h3 key={`h3-${idx}`} className="text-base font-bold mt-3 mb-1">
          {parseInline(trimmed.slice(4), `h3-${idx}`)}
        </h3>
      );
      return;
    }
    if (trimmed.startsWith("## ")) {
      flushList();
      elements.push(
        <h2 key={`h2-${idx}`} className="text-lg font-bold mt-3 mb-1">
          {parseInline(trimmed.slice(3), `h2-${idx}`)}
        </h2>
      );
      return;
    }
    if (trimmed.startsWith("# ")) {
      flushList();
      elements.push(
        <h1 key={`h1-${idx}`} className="text-xl font-bold mt-3 mb-1">
          {parseInline(trimmed.slice(2), `h1-${idx}`)}
        </h1>
      );
      return;
    }

    if (trimmed.match(/^[-*]\s+/)) {
      listItems.push(
        <li key={`li-${idx}`} className="text-sm">
          {parseInline(trimmed.replace(/^[-*]\s+/, ""), `li-${idx}`)}
        </li>
      );
      return;
    }

    if (trimmed.match(/^\d+\.\s+/)) {
      flushList();
      elements.push(
        <div key={`ol-${idx}`} className="flex gap-2 my-1">
          <span className="font-bold text-sm min-w-[1.5em]">{trimmed.match(/^\d+/)?.[0]}.</span>
          <span className="flex-1 text-sm">{parseInline(trimmed.replace(/^\d+\.\s+/, ""), `ol-${idx}`)}</span>
        </div>
      );
      return;
    }

    flushList();
    elements.push(
      <p key={`p-${idx}`} className="my-1">
        {parseInline(trimmed, `p-${idx}`)}
      </p>
    );
  });

  flushList();

  return <>{elements}</>;
});

function MessageContent({ content, streaming = false }: { content: string; streaming?: boolean }) {
  // Blank lines already terminate lists, so completed blocks can be reused
  // while the last block grows. Preserve each blank line for the renderer.
  const blocks = streaming ? content.split(/\n(?=[^\S\n]*\n)/) : [content];
  return (
    <div className="space-y-0.5">
      {blocks.map((block, index) => <MarkdownBlock key={index} content={block} />)}
    </div>
  );
}

/** A requested divisional chart shown with its reply: always the verified snapshot's chart, never reply text. */
type InlineChart = { division: PrivateChartTab; data: ChatKundaliData };

const TranscriptMessage = memo(function TranscriptMessage({
  msg, isMe, newDay, seen, delay, partnerAvatar, partnerName, isAI, inlineChart, onDeleteMessage, onEditMessage, onRegenerateMessage,
}: {
  msg: ChatMessage;
  inlineChart?: InlineChart;
  isMe: boolean;
  newDay: boolean;
  seen: boolean;
  delay: number;
  partnerAvatar?: string | null;
  partnerName: string;
  isAI: boolean;
  onDeleteMessage?: (messageId: string) => void;
  onEditMessage?: (msg: ChatMessage) => void;
  onRegenerateMessage?: (msg: ChatMessage) => void;
}) {
  const tarotData = isAI && msg.type === "tarot_spread" ? parseTarotFromContent(msg.content) : null;
  const displayContent = isAI ? (tarotData ? stripTarotPrefix(msg.content) : msg.content)
    : humanMessageText(msg.content, Boolean(msg.attachments?.length));
  return (
    <div data-chat-message-id={msg.id}>
      {newDay && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="flex justify-center pb-1"
        >
          <span className="px-3 py-1 rounded-full bg-white/5 border border-amber-500/10 text-[10px] font-bold text-amber-100/50">
            {dayLabel(msg.createdAt)}
          </span>
        </motion.div>
      )}
      <motion.div
        initial={{ opacity: 0, y: 12, scale: 0.95 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{
          type: "spring",
          stiffness: 500,
          damping: isMe ? 35 : 30,
          delay,
        }}
        className={cn("group flex gap-2", isMe ? "flex-row-reverse" : "flex-row")}
      >
        {/* Avatar */}
        {!isMe && (
          <div className="shrink-0 w-8 h-8 rounded-full bg-gradient-to-br from-amber-400/20 to-purple-500/20 flex items-center justify-center ring-1 ring-amber-400/30">
            {partnerAvatar ? (
              <Image src={partnerAvatar} alt={partnerName} width={32} height={32} className="rounded-full object-cover" />
            ) : (
              <span className="text-xs font-bold text-amber-100">{partnerName.charAt(0)}</span>
            )}
          </div>
        )}
        <div className={cn("flex flex-col max-w-[85%]", isMe ? "items-end" : "items-start")}>
          {/* Tarot spread — interactive card picker */}
          {tarotData && !isMe && (
            <div className="w-full px-3 py-2 rounded-2xl rounded-bl-sm bg-[#1a1a2e] border border-amber-500/10 mb-1">
              <TarotCardPicker
                spreadName={tarotData.spreadName}
                cards={tarotData.cards}
              />
            </div>
          )}
          {/* The requested chart, drawn from the verified snapshot; the reply text below explains it */}
          {inlineChart && !isMe && (
            <div className="w-full min-w-[16rem] mb-1" data-inline-chart={inlineChart.division}>
              <ChatKundaliChart data={inlineChart.data} label={PRIVATE_CHART_LABELS[inlineChart.division]} />
            </div>
          )}
          {/* Message bubble — for tarot, this is the interpretation text */}
          {(displayContent.trim() || !tarotData) && (
            <div
              dir="auto"
              className={cn(
              "px-4 py-3 rounded-2xl text-sm leading-relaxed break-words",
              isMe
                ? "bg-gradient-to-br from-amber-100 to-amber-50 text-[#1a1a2e] rounded-br-sm shadow-lg shadow-amber-500/10"
                : "bg-[#1a1a2e] text-amber-50 border border-amber-500/10 rounded-bl-sm"
            )}>
              {isAI ? <MessageContent content={displayContent} /> : <>
                {displayContent && <div className="whitespace-pre-wrap">{displayContent}</div>}
                <HumanAttachments room={msg.conversationId} files={msg.attachments} />
              </>}
            </div>
          )}
          <span className="flex items-center gap-1.5 text-[10px] text-amber-100/40 mt-1 px-1">
            {isMe && msg._optimistic && <PendingDot />}
            {formatTime(msg.createdAt)}
            {isMe && msg._optimistic && <span className="opacity-70">sending…</span>}
            {isMe && !msg._optimistic && seen && (
              <CheckCheck size={12} className="text-sky-400" />
            )}
            {isAI && isMe && !msg._optimistic && onEditMessage && (
              <button
                type="button"
                onClick={() => onEditMessage(msg)}
                className="opacity-0 group-hover:opacity-100 focus:opacity-100 ml-1 p-0.5 rounded hover:text-amber-300 transition-opacity"
                aria-label="Edit message"
                title="Edit message"
              >
                <Pencil size={11} />
              </button>
            )}
            {isAI && !isMe && !msg._optimistic && onRegenerateMessage && (
              <button
                type="button"
                onClick={() => onRegenerateMessage(msg)}
                className="opacity-0 group-hover:opacity-100 focus:opacity-100 ml-1 p-0.5 rounded hover:text-amber-300 transition-opacity"
                aria-label="Regenerate response"
                title="Regenerate response"
              >
                <RotateCcw size={11} />
              </button>
            )}
            {isAI && !msg._optimistic && onDeleteMessage && (
              <button
                type="button"
                onClick={() => onDeleteMessage(msg.id)}
                className="opacity-0 group-hover:opacity-100 focus:opacity-100 ml-1 p-0.5 rounded hover:text-rose-400 transition-opacity"
                aria-label="Delete message"
                title="Delete message"
              >
                <Trash2 size={11} />
              </button>
            )}
          </span>
        </div>
      </motion.div>
    </div>
  );
});

const ChatTranscript = memo(function ChatTranscript({
  messages, currentUserId, partnerName, partnerAvatar, partnerReadAt, isAI, inlineCharts, onDeleteMessage, onEditMessage, onRegenerateMessage,
}: {
  messages: ChatMessage[];
  inlineCharts?: Map<string, InlineChart>;
  currentUserId: string;
  partnerName: string;
  partnerAvatar?: string | null;
  partnerReadAt: HumanReadCursor | null;
  isAI: boolean;
  onDeleteMessage?: (messageId: string) => void;
  onEditMessage?: (msg: ChatMessage) => void;
  onRegenerateMessage?: (msg: ChatMessage) => void;
}) {
  let lastMine: ChatMessage | undefined;
  for (let index = messages.length - 1; index >= 0; index--) {
    const message = messages[index];
    if (message && message.senderId === currentUserId && !message._optimistic) {
      lastMine = message;
      break;
    }
  }
  const seenId = lastMine && hasSeenMessage(partnerReadAt, lastMine)
    ? lastMine.id
    : null;
  return (
    <AnimatePresence initial={false}>
      {messages.map((msg, index) => {
        const day = new Date(msg.createdAt).toDateString();
        const previous = messages[index - 1];
        const newDay = !previous || day !== new Date(previous.createdAt).toDateString();
        return (
          <TranscriptMessage
            key={msg._clientKey ?? msg.id}
            msg={msg}
            isMe={msg.senderId === currentUserId}
            newDay={newDay}
            seen={msg.id === seenId}
            delay={Math.min(index, 8) * 0.03}
            partnerAvatar={partnerAvatar}
            partnerName={partnerName}
            isAI={isAI}
            inlineChart={inlineCharts?.get(msg.id)}
            onDeleteMessage={onDeleteMessage}
            onEditMessage={onEditMessage}
            onRegenerateMessage={onRegenerateMessage}
          />
        );
      })}
    </AnimatePresence>
  );
});



const AI_QUICK_REPLIES = [
  "What is my Sun sign?",
  "Tell me about my career",
  "I'd like a compatibility reading",
  "Today's Horoscope",
  "Analyze my Dasha period",
];

function SuggestionIcon({ name }: { name?: Suggestion["icon"] }) {
  const cls = "w-3 h-3 shrink-0 opacity-80";
  switch (name) {
    case "heart": return <Heart className={cls} />;
    case "briefcase": return <Briefcase className={cls} />;
    case "moon": return <Moon className={cls} />;
    case "clock": return <Clock className={cls} />;
    case "chart": return <BarChart3 className={cls} />;
    case "sparkle":
    default: return <Sparkles className={cls} />;
  }
}

// Moon phase calculation (simplified)
function getMoonPhase(date: Date): number {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  let c = 0, e = 0, jd = 0, b = 0;
  if (month < 3) {
    c = year - 1;
    e = month + 12;
  } else {
    c = year;
    e = month;
  }
  jd = (365.25 * (c + 4716)) + (30.6001 * (e + 1)) + day - 1524.5;
  const daysSinceNew = jd - 2451549.5;
  const newMoons = daysSinceNew / 29.53058867;
  const phase = (newMoons - Math.floor(newMoons)) * 29.53058867;
  return phase;
}

function MoonPhaseBar({ date }: { date: Date }) {
  const phase = getMoonPhase(date);
  const phasePercent = (phase / 29.53) * 100;
  const isWaxing = phase < 14.77;
  
  return (
    <div className="relative h-10 rounded-full bg-gradient-to-r from-indigo-900 via-purple-900 to-indigo-900 overflow-hidden border border-purple-500/20">
      {/* Stars */}
      <div className="absolute inset-0">
        {[...Array(20)].map((_, i) => (
          <motion.div
            key={i}
            initial={{ opacity: 0 }}
            animate={{ opacity: [0.3, 1, 0.3] }}
            transition={{ duration: 2, repeat: Infinity, delay: i * 0.1 }}
            className="absolute w-0.5 h-0.5 bg-white rounded-full"
            style={{
              left: `${(i * 37) % 100}%`,
              top: `${(i * 23) % 100}%`,
            }}
          />
        ))}
      </div>
      {/* Moon position */}
      <motion.div
        initial={{ left: 0 }}
        animate={{ left: `${phasePercent}%` }}
        transition={{ duration: 1, ease: "easeOut" }}
        className="absolute top-1/2 -translate-y-1/2"
      >
        <div className="relative">
          <div className="absolute inset-0 bg-amber-200 rounded-full blur-md" />
          <Moon size={20} className="text-amber-100 relative z-10" fill="currentColor" />
        </div>
      </motion.div>
      {/* Phase label */}
      <div className="absolute right-2 top-1/2 -translate-y-1/2 text-[9px] font-bold text-purple-200">
        {isWaxing ? "Waxing" : "Waning"}
      </div>
    </div>
  );
}

export function ChatInterface(props: Props) {
  const { user, isLoading } = useAuth();
  if (!props.isAI && isLoading) return <BrandLoader variant="chat-bubble" label="Opening the reading room…" />;
  if (!props.isAI && user?.id !== props.currentUserId) return <p role="status">This conversation is unavailable for the current account.</p>;
  return <ChatInterfaceContent {...props} key={props.isAI ? "ai:" + props.currentUserId : props.currentUserId + ":" + props.conversationId} />;
}

function ChatInterfaceContent({
  conversationId,
  currentUserId,
  partnerId,
  partnerName,
  partnerAvatar,
  partnerIsOnline = null,
  consultantCategory,
  isAI = false,
  privateKundali = false,
  sharedProfile = false,
  profileSyncEnabled = false,
  rate = 0,
  activeSessionId = null,
  activeSessionRate,
}: Props) {
  const consultantTopic = isAI && consultantCategory ? CONSULTANT_TOPICS[consultantCategory] : undefined;
  const router = useRouter();
  const searchParams = useSearchParams();

  const [sessionId, setSessionId] = useState<string | null>(
    isAI ? searchParams.get("session") ?? activeSessionId : activeSessionId,
  );
  const [liveRate, setLiveRate] = useState<number>(activeSessionRate ?? rate);
  const [acceptedRate, setAcceptedRate] = useState(false);
  const needsRateConfirmation = !isAI && !sessionId && rate > 0;
  const [walletGate, setWalletGate] = useState<WalletGateInfo | null>(null);

  const authoritativePanel = privateKundali || sharedProfile;
  const showKundali = isAI && (!profileSyncEnabled || authoritativePanel);
  const { messages, isLoading, isSending, send, sendToAI, hasMore, isLoadingOlder, loadOlder, roomLive, profileEvent, consentEvent, noteChartConsent, historyError, retry } = useChat({
    conversationId,
    currentUserId,
    isAI,
    privateKundali: authoritativePanel,
  });
  const connection = useConnection();
  const intake = useRoomIntake(showKundali, authoritativePanel ? conversationId : undefined);
  const { refreshPrefill } = intake;
  const { typingUsers, onlineUsers, setTyping } = useTyping(conversationId, currentUserId, !isAI);
  const [scrollRoom, setScrollRoom] = useState(conversationId);
  const [aiAttachmentIds, setAiAttachmentIds] = useState<string[]>([]);
  const [atLatest, setAtLatest] = useState(true);
  if (scrollRoom !== conversationId) {
    setScrollRoom(conversationId);
    setAtLatest(true);
  }

  const [input, setInput] = useState("");
  const [streamingText, setStreamingText] = useState<string | null>(null);
  const [fillerText, setFillerText] = useState<string | null>(null);
  const [streamingStage, setStreamingStage] = useState<StageEvent | null>(null);
  const [completedStages, setCompletedStages] = useState<StageEvent[]>([]);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [transientTarot, setTransientTarot] = useState<{
    spread: TarotSpreadEvent;
    previousMessageId: string | null;
  } | null>(null);
  const previousTarot = messages.filter((message) => message.type === "tarot_spread" && message.content.includes("<!--tarot:")).at(-1);
  const previousTarotId = previousTarot?.id ?? null;
  const tarotSpread = transientTarot?.previousMessageId === previousTarotId ? transientTarot.spread : null;
  const [terminationReason, setTerminationReason] = useState<string | null>(null);
  const attachmentDraft = useHumanAttachments(isAI ? null : conversationId, currentUserId);
  const [sendError, setSendError] = useState<string | null>(null);
  const [failedText, setFailedText] = useState<string | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [pendingDeleteMessageId, setPendingDeleteMessageId] = useState<string | null>(null);
  const [deletingMessage, setDeletingMessage] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [summaryData, setSummaryData] = useState<{ summary: string; version: number; message_count: number; updated_at: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [chartType, setChartType] = useState<PrivateChartTab>("D1");
  const [kundaliBarExpanded, setKundaliBarExpanded] = useState(false);
  const [showEditIntake, setShowEditIntake] = useState(false);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const nearBottomRef = useRef(true);
  const scrollTopRef = useRef(0);
  const prependAnchor = useRef<{ node: HTMLElement; id: string; top: number } | null>(null);
  const inFlightRef = useRef(false);
  const openerFiredRef = useRef(false);
  const [kundaliChart, setKundaliChart] = useState<ChatKundaliData | null>(null);
  const [seekerName, setSeekerName] = useState<string | undefined>();
  const [birthInfo, setBirthInfo] = useState<{ dob?: string; tob?: string; pob?: string; name?: string } | null>(null);
  const [moonSign, setMoonSign] = useState<string>("");
  const [nakshatra, setNakshatra] = useState<string>("");
  const [lagna, setLagna] = useState<string>("");
  const [privateSnapshot, setPrivateSnapshot] = useState<{ room: string; revision: number; chart: PrivateKundaliChart | null;
    traditions?: ("western" | "vedic")[]; tradition?: "western" | "vedic" } | null>(null);
  // A dual-tradition room (Western and Vedic) shows one verified snapshot at a time; each is fetched only when chosen.
  const [panelTradition, setPanelTradition] = useState<{ room: string; value: "western" | "vedic" } | null>(null);
  const panelTraditionRef = useRef<{ room: string; value: "western" | "vedic" } | null>(null);
  const observedRevision = useRef(-1);
  const chartRequest = useRef<AbortController | null>(null);
  const activeStreamAbortRef = useRef<AbortController | null>(null);
  // BUG-001: bumped on every chart-consent event; a chart request from an earlier generation is discarded on arrival.
  const consentGeneration = useRef(0);
  const latestConsentVersion = useRef(-1);
  const lastConsentRefused = useRef<boolean | undefined>(undefined);
  // The older in-browser chart (used when the worker panel flags are off) re-reads the profile after a new grant.
  const [legacyChartReload, setLegacyChartReload] = useState(0);
  const profileChannel = useRef<BroadcastChannel | null>(null);
  const editingBirthProfile = useRef(false);
  const currentSnapshot = privateSnapshot?.room === conversationId ? privateSnapshot.chart : null;
  const chartTabs = privateKundaliTabs(authoritativePanel ? currentSnapshot : null);
  const activeChartType = chartTabs.includes(chartType) ? chartType : (chartTabs[0] ?? "D1");
  const panelChart = authoritativePanel ? selectPrivateKundaliChart(currentSnapshot, activeChartType) : kundaliChart;
  const calculationSummaries = authoritativePanel ? currentSnapshot?.summaries : undefined;
  const panelBirth = authoritativePanel ? currentSnapshot?.birth : birthInfo;
  const panelLagna = authoritativePanel ? panelChart?.ascendantSign : lagna;
  const panelMoon = authoritativePanel ? panelChart?.planets.find(({ planet }) => planet === "Moon")?.sign : moonSign;
  const panelNakshatra = authoritativePanel ? panelChart?.nakshatra : nakshatra;

  const activeTradition = panelTradition?.room === conversationId ? panelTradition.value : "western";
  const panelTraditions = privateSnapshot?.room === conversationId ? privateSnapshot.traditions : undefined;
  // The toggle marks the tradition actually on screen; a requested one shows as loading until its snapshot arrives,
  // so a chart is never shown under the other tradition's button.
  const shownTradition = privateSnapshot?.room === conversationId ? privateSnapshot.tradition ?? activeTradition : activeTradition;
  const panelMethodLabel = authoritativePanel ? privateKundaliMethodLabel(currentSnapshot) : null;
  // "Create D10 chart": the reply shows that division of the verified snapshot inline, and the panel switches to it.
  const chartReplies = useMemo(() => authoritativePanel
    ? requestedChartDivisions(messages, (message) => message.senderId === currentUserId) : new Map<string, PrivateChartTab>(),
  [authoritativePanel, messages, currentUserId]);
  // Each chart reply is drawn only with the snapshot it was read from: a reply that arrives here is bound to the
  // revision of the room's verified snapshot, and one without a binding, or bound to an older revision, stays text.
  const [replyRevisions, setReplyRevisions] = useState<{ room: string; ids: ChartReplyRevisions; pending: string[] } | null>(null);
  if (replyRevisions?.room !== conversationId) {
    setReplyRevisions({ room: conversationId, pending: [], ids: parseChartReplyRevisions(typeof window === "undefined" ? null
      : window.localStorage.getItem(chartReplyRevisionsKey(conversationId))) });
  }
  const snapshotRevision = privateSnapshot?.room === conversationId && currentSnapshot?.provenance.status === "verified"
    ? privateSnapshot.revision : undefined;
  if (replyRevisions?.room === conversationId && replyRevisions.pending.length && snapshotRevision !== undefined) {
    setReplyRevisions({ ...replyRevisions, pending: [], ids: bindChartReplies(replyRevisions.ids, replyRevisions.pending, snapshotRevision) });
  }
  const boundRevisions = replyRevisions?.room === conversationId ? replyRevisions.ids : undefined;
  useEffect(() => {
    if (boundRevisions && Object.keys(boundRevisions).length) {
      window.localStorage.setItem(chartReplyRevisionsKey(conversationId), JSON.stringify(boundRevisions));
    }
  }, [boundRevisions, conversationId]);
  const inlineCharts = useMemo(() => {
    const charts = new Map<string, InlineChart>();
    const content = new Map(messages.map((message) => [message.id, message.content]));
    for (const [id, division] of chartReplies) {
      const data = inlineChartFor(content.get(id) ?? "", division, currentSnapshot, snapshotRevision, boundRevisions?.[id]);
      if (data) charts.set(id, { division, data });
    }
    return charts;
  }, [chartReplies, messages, currentSnapshot, snapshotRevision, boundRevisions]);
  // Only a reply that arrives while the room is open moves the panel and is bound; loading history keeps the tab.
  const [followedChartReply, setFollowedChartReply] = useState<{ room: string; id: string } | null>(null);
  const latestMessageId = messages.at(-1)?.id;
  if (latestMessageId && (followedChartReply?.room !== conversationId || followedChartReply.id !== latestMessageId)) {
    setFollowedChartReply({ room: conversationId, id: latestMessageId });
    const division = followedChartReply?.room === conversationId ? chartReplies.get(latestMessageId) : undefined;
    if (division) {
      setChartType(division);
      setReplyRevisions((current) => current?.room === conversationId
        ? { ...current, pending: [...current.pending, latestMessageId] } : current);
    }
  }

  const invalidatePrivateKundali = useCallback((revision: number) => {
    if (!Number.isSafeInteger(revision) || revision <= observedRevision.current) return false;
    observedRevision.current = revision;
    chartRequest.current?.abort();
    setPrivateSnapshot(null);
    return true;
  }, []);

  const refreshPrivateKundaliRef = useRef<(() => Promise<void>) | null>(null);
  const refreshPrivateKundali = useCallback(async (revision?: number) => {
    if (!authoritativePanel) return;
    if (revision !== undefined && Number.isSafeInteger(revision)) void refreshPrefill(revision);
    if (revision !== undefined && revision <= observedRevision.current) return;
    if (revision !== undefined) invalidatePrivateKundali(revision);
    if (editingBirthProfile.current) return;
    chartRequest.current?.abort();
    const request = new AbortController();
    chartRequest.current = request;
    const generation = consentGeneration.current;
    try {
      const tradition = panelTraditionRef.current?.room === conversationId ? panelTraditionRef.current.value : undefined;
      const res = await fetch(`/api/chat/intake?kundaliRoom=${encodeURIComponent(conversationId)}${tradition ? `&tradition=${tradition}` : ""}`, {
        cache: "no-store", signal: request.signal,
      });
      if (!res.ok) throw new Error("Private Kundali unavailable");
      const data = await res.json() as { chart: PrivateKundaliChart | null; revision: number; traditions?: ("western" | "vedic")[];
        tradition?: "western" | "vedic"; consentRefused?: boolean; consentVersion?: number };
      const consent = chartSnapshotDecision(generation, consentGeneration.current, data, latestConsentVersion.current);
      if (request.signal.aborted || consent === "discard") return;
      if (consent === "withdrawn") {
        // The room refused consent: no chart, whatever tradition was selected.
        setPrivateSnapshot({ room: conversationId, revision: observedRevision.current, chart: null });
        noteChartConsent(true, typeof data.consentVersion === "number" ? data.consentVersion : undefined);
        return;
      }
      if (typeof data.consentVersion === "number") noteChartConsent(false, data.consentVersion);
      if (Number.isSafeInteger(data.revision) && data.revision >= observedRevision.current) {
        if (data.revision > observedRevision.current) void refreshPrefill(data.revision);
        observedRevision.current = data.revision;
        if (tradition === "vedic" && !data.chart) return returnToWestern();
        setPrivateSnapshot({ room: conversationId, revision: data.revision, chart: data.chart,
          traditions: Array.isArray(data.traditions) ? data.traditions : undefined,
          tradition: data.tradition === "vedic" || data.tradition === "western" ? data.tradition : undefined });
      }
    } catch {
      if (request.signal.aborted) return;
      // The toggle lives inside the chart panel: a Vedic snapshot that cannot load must not hide the way back.
      if (panelTraditionRef.current?.room === conversationId && panelTraditionRef.current.value === "vedic") return returnToWestern();
      setPrivateSnapshot(null);
    }
    function returnToWestern() {
      panelTraditionRef.current = { room: conversationId, value: "western" };
      setPanelTradition(panelTraditionRef.current);
      setChartType("Natal");
      void refreshPrivateKundaliRef.current?.();
    }
  }, [authoritativePanel, conversationId, invalidatePrivateKundali, refreshPrefill, noteChartConsent]);
  useEffect(() => { refreshPrivateKundaliRef.current = () => refreshPrivateKundali(); }, [refreshPrivateKundali]);

  useEffect(() => {
    if (!authoritativePanel) return;
    let active = true;
    queueMicrotask(() => { if (active) void refreshPrivateKundali(); });
    const refresh = () => {
      void refreshPrefill();
      void refreshPrivateKundali();
    };
    const receive = (event: MessageEvent) => {
      if (typeof event.data === "number") void refreshPrivateKundali(event.data);
    };
    const visible = () => { if (document.visibilityState === "visible") refresh(); };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", visible);
    const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(`zeal-private-kundali:${currentUserId}`);
    profileChannel.current = channel;
    channel?.addEventListener("message", receive);
    return () => {
      active = false;
      chartRequest.current?.abort();
      channel?.close();
      profileChannel.current = null;
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [currentUserId, authoritativePanel, refreshPrefill, refreshPrivateKundali]);

  // A chart-consent change: a refusal clears the panel at once and cancels any chart request in flight; a grant
  // fetches the chart again. Either way, responses to earlier requests are discarded (consentGeneration).
  useEffect(() => {
    if (!consentEvent || consentEvent.room !== conversationId) return;
    // A consent choice typed in the conversation is saved on the profile too: re-read it, so the one-time Allow card
    // goes away once a grant or withdrawal is recorded, without waiting for a focus change.
    if (authoritativePanel) void refreshPrefill();
    const wasRefused = lastConsentRefused.current;
    lastConsentRefused.current = consentEvent.refused;
    latestConsentVersion.current = Math.max(latestConsentVersion.current, consentEvent.version);
    if (!consentEvent.refused && wasRefused !== true) return; // nothing was withdrawn: nothing to clear or restore
    consentGeneration.current += 1;
    chartRequest.current?.abort();
    if (consentEvent.refused) {
      setPrivateSnapshot({ room: conversationId, revision: observedRevision.current, chart: null });
      // The older in-browser chart and its birth card go too.
      setKundaliChart(null);
      setBirthInfo(null);
      setLagna("");
      setMoonSign("");
      setNakshatra("");
      return;
    }
    setLegacyChartReload((value) => value + 1);
    let active = true;
    queueMicrotask(() => { if (active) void refreshPrivateKundali(); });
    return () => { active = false; };
  }, [consentEvent, conversationId, refreshPrivateKundali, authoritativePanel, refreshPrefill]);

  // The older in-browser chart (worker panel flags off) is drawn only after the worker confirms that this room's
  // consent stands; if that cannot be verified, nothing is drawn. The returned check also fails once a consent event
  // arrives while the chart is being prepared, so a delayed result cannot restore a withdrawn chart.
  const verifyLegacyChart = useCallback(async () => {
    const generation = consentGeneration.current;
    let allowed = false;
    try {
      const res = await fetch(`/api/chat/intake?consentRoom=${encodeURIComponent(conversationId)}`, { cache: "no-store" });
      const consent = res.ok ? await res.json() as { refused?: unknown; verified?: unknown; version?: unknown } : null;
      allowed = legacyChartAllowed(consent);
      // The version read here is what a later grant from this page reports (a reloaded page has seen no event yet).
      if (consent?.verified === true && typeof consent.version === "number") noteChartConsent(consent.refused === true, consent.version);
    } catch {
      allowed = false;
    }
    return () => allowed && generation === consentGeneration.current;
  }, [conversationId, noteChartConsent]);

  useEffect(() => {
    if (profileEvent?.room !== conversationId) return;
    let active = true;
    queueMicrotask(() => { if (active) void refreshPrivateKundali(profileEvent.revision); });
    return () => { active = false; };
  }, [profileEvent, conversationId, refreshPrivateKundali]);

  useEffect(() => {
    if (!roomLive) return;
    let active = true;
    queueMicrotask(() => { if (active) void refreshPrivateKundali(); });
    return () => { active = false; };
  }, [roomLive, refreshPrivateKundali]);

  useLayoutEffect(() => {
    nearBottomRef.current = true;
    scrollTopRef.current = 0;
    prependAnchor.current = null;
  }, [conversationId]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const anchor = prependAnchor.current;
    if (anchor) {
      if (messages[0]?.id === anchor.id) return;
      prependAnchor.current = null;
      // Use the original row rather than the total height, which can also
      // change when a new message arrives. Native anchoring may have run already.
      if (el.contains(anchor.node)) {
        el.scrollTop += anchor.node.getBoundingClientRect().top - anchor.top;
      }
    } else if (nearBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
    scrollTopRef.current = el.scrollTop;
  }, [messages, streamingText, fillerText, streamingStage, typingUsers.size, kundaliChart, suggestions, tarotSpread]);

  useLayoutEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [input]);

  const handleLoadOlder = async () => {
    if (isLoadingOlder || prependAnchor.current) return;
    const node = scrollRef.current?.querySelector<HTMLElement>("[data-chat-message-id]");
    if (node && messages[0]) {
      prependAnchor.current = { node, id: messages[0].id, top: node.getBoundingClientRect().top };
    }
    if (!await loadOlder()) prependAnchor.current = null;
  };

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const movement = el.scrollTop - scrollTopRef.current;
    scrollTopRef.current = el.scrollTop;
    if (prependAnchor.current) prependAnchor.current.top -= movement;
    if (movement !== 0) {
      nearBottomRef.current = (!isAI || movement > 0) && el.scrollHeight - el.scrollTop - el.clientHeight <= 24;
      if (!isAI) setAtLatest(nearBottomRef.current);
    }
  };

  const partnerReadAt = useHumanChatReceipts(isAI ? null : conversationId, currentUserId, partnerId, messages, atLatest);
  useEffect(() => {
    if (isAI) void fetch(`/api/chat/${conversationId}/read`, { method: "POST" }).catch(() => {});
  }, [conversationId, isAI]);

  // Clear transitioning overlay
  useEffect(() => {
    if (intake.transitioning && (isLoading || messages.length > 0 || inFlightRef.current)) {
      intake.clearTransition();
    }
  }, [intake.transitioning, isLoading, messages.length, intake.clearTransition]);

  // Mobile keyboard handling
  useEffect(() => {
    if (!window.visualViewport) return;
    const vv = window.visualViewport;
    const handler = () => {
      const offsetBottom = window.innerHeight - vv.height - vv.offsetTop;
      document.documentElement.style.setProperty("--kb-offset", `${offsetBottom}px`);
    };
    vv.addEventListener("resize", handler);
    return () => {
      vv.removeEventListener("resize", handler);
      document.documentElement.style.removeProperty("--kb-offset");
    };
  }, []);

  // AI chat: fetch birth profile and compute kundali chart + info cards
  useEffect(() => {
    if (!showKundali || authoritativePanel) return;
    let cancelled = false;
    const fetchAndCompute = async () => {
      try {
        const allowed = await verifyLegacyChart();
        if (cancelled || !allowed()) return;
        const res = await fetch("/api/profile/birth", { cache: "no-store" });
        if (!res.ok) {
          console.warn("[ChatInterface] Birth profile fetch failed:", res.status);
          return;
        }
        const data = await res.json() as { profile?: { fullName?: string; dateOfBirth?: string; timeOfBirth?: string; placeOfBirth?: string; latitude?: number; longitude?: number; timezone?: string } | null };
        if (cancelled) return;
        const profile = data?.profile;
        if (!profile?.dateOfBirth || !profile.timeOfBirth || !profile.timezone || !profile.placeOfBirth) {
          return;
        }
        if (profile.latitude == null || profile.longitude == null) {
          return;
        }
        if (kundaliChart) return;
        const result = computeKundali(
          profile.fullName ?? "Seeker",
          profile.dateOfBirth,
          profile.timeOfBirth,
          profile.placeOfBirth,
          {
            lat: profile.latitude,
            lng: profile.longitude,
            timezone: profile.timezone,
            canonicalName: profile.placeOfBirth,
            country: "",
            source: "gazetteer",
          },
        );
        if (cancelled || !allowed()) return;
        setKundaliChart({
          ascendantSign: result.chart.ascendantSign,
          houses: result.chart.houses,
          planets: result.chart.planets.map((p) => ({
            planet: p.planet,
            sign: p.sign,
            signIndex: p.signIndex,
            house: p.house,
            degree: p.degree,
            isRetrograde: p.isRetrograde,
          })),
          nakshatra: result.panchanga.nakshatra,
          dasha: {
            mahadasha: result.dasha.currentMahadasha,
            antardasha: result.dasha.currentAntardasha,
            remaining: result.dasha.remainingYears,
          },
        });
        setSeekerName(profile.fullName ?? undefined);
        setBirthInfo({
          name: profile.fullName,
          dob: profile.dateOfBirth,
          tob: profile.timeOfBirth ?? undefined,
          pob: profile.placeOfBirth,
        });
        setLagna(result.chart.ascendantSign);
        setNakshatra(result.panchanga.nakshatra);
        // Find moon sign from planets
        const moon = result.chart.planets.find((p) => p.planet === "Moon");
        if (moon) setMoonSign(moon.sign);
      } catch {
        console.error("[ChatInterface] Kundali computation failed");
      }
    };
    void fetchAndCompute();
    return () => { cancelled = true; };
  }, [showKundali, authoritativePanel, verifyLegacyChart, legacyChartReload]);

  const handleBilling = (billing: BillingInfo) => {
    if (billing.sessionId) setSessionId(billing.sessionId);
    if (typeof billing.rate === "number" && billing.rate > 0) setLiveRate(billing.rate);
    if (billing.success === false && billing.error === "insufficient_balance") {
      setWalletGate({
        balance: Number(billing.available ?? 0),
        required: Number(billing.required ?? billing.rate ?? liveRate ?? 0),
        consultantName: partnerName,
        consultantId: partnerId,
      });
    }
  };

  const streamAI = async (content: string, isOpener: boolean, signal?: AbortSignal) => {
    setStreamingText("");
    setFillerText(null);
    setStreamingStage(null);
    setCompletedStages([]);
    setSuggestions([]);
    setTransientTarot(null);
    await sendToAI(partnerId, content, {
      signal,
      attachmentIds: aiAttachmentIds.length > 0 ? aiAttachmentIds : undefined,
      onDelta: (acc) => { if (signal?.aborted) return; setStreamingText(acc); setFillerText(null); },
      onFiller: (f) => { if (signal?.aborted) return; setFillerText(f); },
      onBilling: handleBilling,
      onStage: (stage) => {
        if (signal?.aborted) return;
        setStreamingStage(stage);
        setCompletedStages((prev) => {
          if (prev.some((p) => p.index === stage.index)) return prev;
          return [...prev, stage];
        });
      },
      onStageDone: () => { if (signal?.aborted) return; setStreamingStage(null); },
      onSuggestions: (s) => { if (signal?.aborted) return; setSuggestions(s); },
      onProfileUpdated: (update) => {
        intake.applyProfileUpdate(update);
        if (authoritativePanel) {
          if (update.revision !== undefined) profileChannel.current?.postMessage(update.revision);
          void refreshPrivateKundali(update.revision);
        }
      },
      onPrivateKundali: authoritativePanel ? () => { void refreshPrivateKundali(); } : undefined,
      onKundaliChart: (birth) => {
        if (birth.latitude == null || birth.longitude == null || !birth.timezone) return;
        const { latitude, longitude, timezone } = birth;
        // Drawn only once the worker confirms the room's consent (BUG-001); a withdrawal meanwhile cancels it.
        void verifyLegacyChart().then((allowed) => {
          if (!allowed()) return;
          try {
            const result = computeKundali(
              birth.name ?? "Seeker",
              birth.dob,
              birth.tob,
              birth.pob,
              {
                lat: latitude,
                lng: longitude,
                timezone,
                canonicalName: birth.pob,
                country: "",
                source: "gazetteer",
              },
            );
            setKundaliChart({
              ascendantSign: result.chart.ascendantSign,
              houses: result.chart.houses,
              planets: result.chart.planets.map((p) => ({
                planet: p.planet,
                sign: p.sign,
                signIndex: p.signIndex,
                house: p.house,
                degree: p.degree,
                isRetrograde: p.isRetrograde,
              })),
              nakshatra: result.panchanga.nakshatra,
              dasha: {
                mahadasha: result.dasha.currentMahadasha,
                antardasha: result.dasha.currentAntardasha,
                remaining: result.dasha.remainingYears,
              },
            });
            setSeekerName(birth.name ?? undefined);
            setBirthInfo({ name: birth.name, dob: birth.dob, tob: birth.tob, pob: birth.pob });
            setLagna(result.chart.ascendantSign);
            setNakshatra(result.panchanga.nakshatra);
            const moon = result.chart.planets.find((p) => p.planet === "Moon");
            if (moon) setMoonSign(moon.sign);
          } catch { /* invalid birth data — skip chart */ }
        });
      },
      onTarotSpread: (spread) => setTransientTarot({ spread, previousMessageId: previousTarotId }),
    }, 0, isOpener);
    setStreamingText(null);
    setFillerText(null);
    setStreamingStage(null);
  };

  // Auto-opener
  useEffect(() => {
    if (!isAI || isLoading || !intake.ready || intake.open || openerFiredRef.current) return;
    if (messages.length > 0 || inFlightRef.current || isSending) return;
    openerFiredRef.current = true;
    inFlightRef.current = true;
    void (async () => {
      try {
        await streamAI("", true);
      } catch {
        openerFiredRef.current = false;
      } finally {
        inFlightRef.current = false;
      }
    })();
  }, [isAI, isLoading, messages.length, intake.ready, intake.open]);

  const deliver = async (messageText: string, restoreText: string, includeDraft = false): Promise<boolean> => {
    if (inFlightRef.current || isSending) return false;
    if (needsRateConfirmation && !acceptedRate) {
      setInput((current) => current || restoreText);
      setSendError("Confirm the per-minute rate before sending.");
      return false;
    }
    inFlightRef.current = true;
    const controller = new AbortController();
    activeStreamAbortRef.current = controller;
    try {
      if (isAI) {
        await streamAI(messageText, false, controller.signal);
        if (controller.signal.aborted) return false;
      } else {
        const attached = includeDraft && attachmentDraft.files.length ? await attachmentDraft.upload() : [];
        if (!attached) {
          setInput((cur) => cur || restoreText);
          setSendError("Some files could not be uploaded. Try sending again.");
          return false;
        }
        const result = await send(messageText, acceptedRate && rate > 0 ? Math.round(rate * 100) : undefined, attached);
        if (!result) throw new Error("Could not confirm the message was sent.");
        if (result?.billing) handleBilling(result.billing);
        const b = result?.billing;
        if (b && b.success === false) {
          setInput((cur) => (cur ? cur : restoreText));
          if (b.error === "resume_required") setSendError("Resume your paid chat before sending again.");
          return false;
        }
        attachmentDraft.clearSent(attached.map(({ id }) => id));
      }
      setSendError(null);
      setFailedText(null);
      return true;
    } catch (err) {
      if (controller.signal.aborted) return false;
      const msg = err instanceof Error ? err.message : "";
      setSendError(
        msg.includes("insufficient_balance")
          ? "Low wallet balance — recharge and send again."
          : msg.includes("rate limit")
            ? "You hit a rate limit — please wait a moment and try again."
            : !isAI && msg ? msg : "Message wasn't sent. Try again.",
      );
      setInput((cur) => (cur ? cur : restoreText));
      setFailedText(messageText);
      setStreamingText(null);
      setFillerText(null);
      return false;
    } finally {
      if (activeStreamAbortRef.current === controller) {
        activeStreamAbortRef.current = null;
        inFlightRef.current = false;
      }
    }
  };

  const handleStopGeneration = () => {
    activeStreamAbortRef.current?.abort();
    activeStreamAbortRef.current = null;
    inFlightRef.current = false;
    setStreamingText(null);
    setFillerText(null);
    setStreamingStage(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (attachmentDraft.busy || (!text && !attachmentDraft.files.length) || isSending || inFlightRef.current) return;
    setSendError(null);
    setFailedText(null);
    setInput("");
    setTyping(false);

    await deliver(text, text, !isAI);
  };

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
    if (!isAI) setTyping(e.target.value.length > 0);
  };

  const handleSessionEnd = () => {
    setSessionId(null);
    setAcceptedRate(false);
    setTerminationReason(null);
  };

  const handleDeleteConversation = async () => {
    setDeleting(true);
    try {
      const res = await fetch(`/api/chat/${conversationId}`, { method: "DELETE" });
      if (!res.ok) {
        const result = await res.json().catch(() => null);
        if (!isAI && result?.code === "HUMAN_CHAT_MAINTENANCE" && typeof result.error === "string") {
          setSendError(result.error);
          return;
        }
        throw new Error("Failed to delete");
      }
      
      // Dispatch event with a small delay to ensure sidebar listener is ready
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent("zeal:conversation-deleted", { detail: conversationId }));
      }, 50);
      
      // Also refresh the conversations list directly
      window.dispatchEvent(new CustomEvent("zeal:refresh-conversations"));
      
      router.push("/chat");
    } catch (err) {
      console.error("[ChatInterface] Delete failed:", err);
      setSendError("Failed to delete conversation. Please try again.");
    } finally {
      setDeleting(false);
      setShowDeleteConfirm(false);
    }
  };

  const handleClearChat = async () => {
    setClearing(true);
    try {
      const res = await fetch(`/api/chat/${conversationId}/messages`, { method: "DELETE" });
      if (!res.ok) {
        throw new Error("Failed to clear chat");
      }
      window.dispatchEvent(new CustomEvent("zeal:refresh-conversations"));
      router.refresh();
    } catch (err) {
      console.error("[ChatInterface] Clear chat failed:", err);
      setSendError("Failed to clear conversation. Please try again.");
    } finally {
      setClearing(false);
      setShowClearConfirm(false);
    }
  };

  const handleToggleSummary = async () => {
    const next = !summaryOpen;
    setSummaryOpen(next);
    if (!next || summaryData || summaryLoading) return;
    setSummaryLoading(true);
    setSummaryError(null);
    try {
      const res = await fetch(`/api/chat/${conversationId}/summary`, { cache: "no-store" });
      if (!res.ok) throw new Error("Could not load summary");
      const data = (await res.json()) as { summary?: typeof summaryData };
      setSummaryData(data.summary ?? null);
    } catch {
      setSummaryError("Could not load summary.");
    } finally {
      setSummaryLoading(false);
    }
  };

  const handleGenerateSummary = async () => {
    if (summaryLoading) return;
    setSummaryLoading(true);
    setSummaryError(null);
    try {
      const res = await fetch(`/api/chat/${conversationId}/summary`, { method: "POST" });
      if (res.status === 422) {
        setSummaryError("At least 2 messages are required to generate a summary.");
        return;
      }
      if (!res.ok) throw new Error("Could not generate summary");
      const data = (await res.json()) as { summary?: typeof summaryData };
      setSummaryData(data.summary ?? null);
    } catch {
      setSummaryError("Could not generate summary.");
    } finally {
      setSummaryLoading(false);
    }
  };

  const handleDeleteMessage = async () => {
    if (!pendingDeleteMessageId) return;
    setDeletingMessage(true);
    try {
      const res = await fetch(
        `/api/chat/${conversationId}/messages/${encodeURIComponent(pendingDeleteMessageId)}`,
        { method: "DELETE" },
      );
      if (!res.ok) {
        throw new Error("Failed to delete message");
      }
      window.dispatchEvent(new CustomEvent("zeal:refresh-conversations"));
      router.refresh();
    } catch (err) {
      console.error("[ChatInterface] Delete message failed:", err);
      setSendError("Failed to delete message. Please try again.");
    } finally {
      setDeletingMessage(false);
      setPendingDeleteMessageId(null);
    }
  };

  const handleEditMessage = async (msg: ChatMessage) => {
    const next = window.prompt("Edit message (1–8000 characters):", msg.content);
    if (next === null) return;
    const trimmed = next.trim();
    if (!trimmed || trimmed.length > 8000) {
      setSendError("Message must be between 1 and 8000 characters.");
      return;
    }
    try {
      const res = await fetch(
        `/api/chat/${conversationId}/messages/${encodeURIComponent(msg.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content: trimmed }),
        },
      );
      if (!res.ok) throw new Error("Failed to edit message");
      window.dispatchEvent(new CustomEvent("zeal:refresh-conversations"));
      router.refresh();
    } catch (err) {
      console.error("[ChatInterface] Edit message failed:", err);
      setSendError("Failed to edit message. Please try again.");
    }
  };

  const handleRegenerateMessage = async (targetMsg: ChatMessage) => {
    if (inFlightRef.current || isSending || showStreaming) return;
    const idx = messages.findIndex((m) => m.id === targetMsg.id);
    let promptText = "";
    for (let i = idx - 1; i >= 0; i--) {
      const prev = messages[i];
      if (prev && prev.senderId === currentUserId) {
        promptText = prev.content;
        break;
      }
    }
    if (!promptText) {
      setSendError("Could not find the preceding prompt to regenerate.");
      return;
    }
    try {
      const res = await fetch(
        `/api/chat/${conversationId}/messages/${encodeURIComponent(targetMsg.id)}`,
        { method: "DELETE" },
      );
      if (!res.ok) throw new Error("Failed to remove previous response");
      window.dispatchEvent(new CustomEvent("zeal:refresh-conversations"));
      const ok = await deliver(promptText, promptText, false);
      if (!ok) {
        const restoreRes = await fetch(
          `/api/chat/${conversationId}/messages/${encodeURIComponent(targetMsg.id)}/restore`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ reason: "regeneration" }),
          },
        ).catch(() => null);
        if (!restoreRes?.ok) {
          setSendError("Regeneration did not complete and the previous response could not be restored.");
        }
      }
      window.dispatchEvent(new CustomEvent("zeal:refresh-conversations"));
      router.refresh();
    } catch (err) {
      console.error("[ChatInterface] Regenerate failed:", err);
      setSendError("Failed to regenerate response. Please try again.");
    }
  };

  const openBirthEditor = async () => {
    if (authoritativePanel && !(await intake.refreshPrefill())) return;
    setShowEditIntake(true);
  };

  const handleEditIntakeSubmit = async (data: Parameters<typeof intake.submit>[0]) => {
    if (authoritativePanel) {
      editingBirthProfile.current = true;
      chartRequest.current?.abort();
    }
    const saved = await intake.submit(data);
    editingBirthProfile.current = false;
    if (saved === false) {
      if (authoritativePanel) void refreshPrivateKundali();
      return;
    }
    setShowEditIntake(false);
    if (authoritativePanel) {
      invalidatePrivateKundali(saved);
      profileChannel.current?.postMessage(saved);
      await refreshPrivateKundali();
      return;
    }
    try {
      const allowed = await verifyLegacyChart();
      if (!allowed()) return;
      const res = await fetch("/api/profile/birth", { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        const p = json.profile;
        if (p?.dateOfBirth && p.timeOfBirth && p.timezone && p.placeOfBirth && p.latitude != null && p.longitude != null) {
          const result = computeKundali(
            p.fullName ?? data.fullName ?? seekerName ?? "Seeker",
            p.dateOfBirth,
            p.timeOfBirth,
            p.placeOfBirth,
            { lat: p.latitude, lng: p.longitude, timezone: p.timezone, canonicalName: p.placeOfBirth, country: "", source: "gazetteer" },
          );
          if (!allowed()) return;
          setKundaliChart({
            ascendantSign: result.chart.ascendantSign,
            houses: result.chart.houses,
            planets: result.chart.planets.map((pl) => ({
              planet: pl.planet, sign: pl.sign, signIndex: pl.signIndex, house: pl.house, degree: pl.degree, isRetrograde: pl.isRetrograde,
            })),
            nakshatra: result.panchanga.nakshatra,
            dasha: { mahadasha: result.dasha.currentMahadasha, antardasha: result.dasha.currentAntardasha, remaining: result.dasha.remainingYears },
          });
          setSeekerName(p.fullName ?? data.fullName);
          setBirthInfo({ name: p.fullName ?? data.fullName, dob: p.dateOfBirth, tob: p.timeOfBirth ?? data.timeOfBirth ?? undefined, pob: p.placeOfBirth });
          setLagna(result.chart.ascendantSign);
          setNakshatra(result.panchanga.nakshatra);
          const moon = result.chart.planets.find((pl) => pl.planet === "Moon");
          if (moon) setMoonSign(moon.sign);
        }
      }
    } catch {
      console.warn("[ChatInterface] Kundali recompute after edit failed");
    }
  };

  const showTyping = !isAI && typingUsers.size > 0;
  const showStreaming = isAI && streamingText !== null;
  const streamDisplay = showStreaming
    ? streamingText || (fillerText ? `${fillerText}` : "")
    : "";

  return (
    <div className="flex flex-col h-full min-h-0 bg-gradient-to-b from-[#0a0a0f] via-[#0f0f1a] to-[#0a0a0f] relative overflow-x-clip">
      {/* Ambient background */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <motion.div
          animate={{ opacity: [0.3, 0.5, 0.3], scale: [1, 1.1, 1] }}
          transition={{ duration: 8, repeat: Infinity, ease: "easeInOut" }}
          className="absolute -top-40 -right-40 w-96 h-96 bg-amber-500/5 rounded-full blur-3xl"
        />
        <motion.div
          animate={{ opacity: [0.2, 0.4, 0.2], scale: [1, 1.15, 1] }}
          transition={{ duration: 10, repeat: Infinity, ease: "easeInOut", delay: 2 }}
          className="absolute -bottom-40 -left-40 w-96 h-96 bg-purple-500/5 rounded-full blur-3xl"
        />
      </div>

      {/* Header */}
      <motion.div
        initial={{ y: -20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ type: "spring", stiffness: 300, damping: 30 }}
        className="flex-none h-16 bg-[#0f0f1a]/95 backdrop-blur-2xl border-b border-amber-500/10 px-3 md:px-4 flex items-center justify-between sticky top-0 z-30 shrink-0"
      >
        <div className="flex items-center gap-2 md:gap-3 min-w-0">
          <Link
            href={isAI ? "/" : "/chat"}
            aria-label={isAI ? "Home" : "Back to conversations"}
            className="shrink-0 p-2 rounded-xl hover:bg-white/5 text-amber-100/70 hover:text-amber-100 transition-all"
          >
            <ArrowLeft size={18} />
          </Link>
          <div className="relative">
            <div className="relative w-11 h-11 rounded-full bg-gradient-to-br from-amber-400/20 to-purple-500/20 flex items-center justify-center overflow-hidden shrink-0 ring-2 ring-amber-400/30">
              {partnerAvatar ? (
                <Image src={partnerAvatar} alt={partnerName} fill sizes="48px" className="object-cover" />
              ) : (
                <span className="text-lg font-bold text-amber-100">{partnerName.charAt(0).toUpperCase()}</span>
              )}
              {isAI && (
                <motion.div
                  animate={{ rotate: 360 }}
                  transition={{ duration: 20, repeat: Infinity, ease: "linear" }}
                  className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-gradient-to-r from-amber-400 to-purple-500 flex items-center justify-center"
                >
                  <Sparkles size={9} className="text-white" />
                </motion.div>
              )}
            </div>
            {(isAI || onlineUsers.has(partnerId) || partnerIsOnline) && <div className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 ring-2 ring-[#0f0f1a]" />}
          </div>
          <div className="min-w-0">
            <h2 className="font-bold text-amber-100 text-sm flex items-center gap-2 truncate">
              Chat with {partnerName}
              {isAI && <Crown size={12} className="text-amber-400 shrink-0" />}
            </h2>
            <div className={cn("flex items-center gap-1.5 text-[10px] font-bold", isAI || onlineUsers.has(partnerId) ? "text-emerald-400" : "text-amber-100/60")}>
              {(isAI || onlineUsers.has(partnerId)) && <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />}
              {isAI ? "AI · 24/7" : onlineUsers.has(partnerId) ? "In this chat" : partnerIsOnline === null ? "Presence unavailable" : partnerIsOnline ? "Online at last check" : "Offline at last check"}
            </div>
          </div>
        </div>

        {isAI && <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleToggleSummary()}
            className="p-2 rounded-xl hover:bg-amber-500/10 text-amber-100/50 hover:text-amber-300 transition-all"
            aria-label="Conversation summary"
            title="Conversation summary"
          >
            <FileText size={16} />
          </button>
          <button
            type="button"
            onClick={() => setShowClearConfirm(true)}
            className="p-2 rounded-xl hover:bg-amber-500/10 text-amber-100/50 hover:text-amber-300 transition-all"
            aria-label="Clear chat history"
            title="Clear chat history"
          >
            <Eraser size={16} />
          </button>
          <button
            type="button"
            onClick={() => setShowDeleteConfirm(true)}
            className="p-2 rounded-xl hover:bg-rose-500/10 text-amber-100/50 hover:text-rose-400 transition-all"
            aria-label="Delete conversation"
          >
            <Trash2 size={16} />
          </button>
        </div>}
      </motion.div>

      {isAI && summaryOpen && (
        <div className="flex-none border-b border-amber-500/10 bg-[#0f0f1a]/95 px-4 py-3 text-xs text-amber-100/90 space-y-2 z-10">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-amber-200 flex items-center gap-1.5">
              <FileText size={13} /> Conversation Summary
              {summaryData && (
                <span className="text-[10px] font-normal text-amber-100/50">
                  v{summaryData.version} · {summaryData.message_count} msgs
                </span>
              )}
            </span>
            <button
              type="button"
              onClick={() => void handleGenerateSummary()}
              disabled={summaryLoading}
              className="px-2.5 py-1 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-200 font-bold hover:bg-amber-500/20 disabled:opacity-50"
            >
              {summaryLoading ? "Generating…" : summaryData ? "Regenerate" : "Generate"}
            </button>
          </div>
          {summaryError && <p className="text-rose-300">{summaryError}</p>}
          {summaryData ? (
            <p className="whitespace-pre-wrap text-amber-100/80 leading-relaxed">{summaryData.summary}</p>
          ) : !summaryLoading && !summaryError ? (
            <p className="text-amber-100/50">No summary generated yet.</p>
          ) : null}
        </div>
      )}

      {/* Private profile and chart controls. */}
      {showKundali && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          transition={{ delay: 0.3, type: "spring", stiffness: 300, damping: 30 }}
          className="flex-none border-b border-amber-500/10 bg-[#0f0f1a]/80 backdrop-blur-xl z-10 relative"
        >
          {/* Collapsed Bar */}
          <button
            type="button"
            onClick={() => {
              if (!panelBirth || !panelChart) {
                // No birth data yet — open the intake modal
                void openBirthEditor();
                return;
              }
              setKundaliBarExpanded(!kundaliBarExpanded);
            }}
            className="w-full px-3 md:px-4 py-2.5 flex items-center justify-between hover:bg-white/[0.02] transition-colors"
          >
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-amber-500/20 to-purple-500/20 flex items-center justify-center">
                <BarChart3 size={14} className="text-amber-400" />
              </div>
              <span className="text-xs font-bold text-amber-100/90">Kundali</span>
              {panelBirth && panelChart && panelLagna ? (
                <span className="text-[10px] text-amber-100/40 hidden sm:inline">{[panelLagna, panelMoon, panelNakshatra].filter(Boolean).join(" · ")}</span>
              ) : (
                <span className="text-[10px] text-amber-400/60 hidden sm:inline font-semibold">{authoritativePanel ? "Edit private profile" : "Tap to add birth details →"}</span>
              )}
            </div>
            {panelBirth && panelChart ? (
              <motion.div
                animate={{ rotate: kundaliBarExpanded ? 180 : 0 }}
                transition={{ type: "spring", stiffness: 300, damping: 20 }}
              >
                <ChevronDown size={14} className="text-amber-100/50" />
              </motion.div>
            ) : (
              <Pencil size={12} className="text-amber-400/60" />
            )}
          </button>

          {/* Expanded Content */}
          <AnimatePresence>
            {kundaliBarExpanded && panelBirth && panelChart && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ type: "spring", damping: 25, stiffness: 200 }}
                className="overflow-y-auto max-h-[55vh] custom-scrollbar"
              >
                <div className="px-3 md:px-4 pb-3 space-y-3">
                  {/* Birth Details */}
                  <div className="rounded-xl bg-gradient-to-br from-[#1a1a2e] to-[#16162a] border border-amber-500/15 p-3">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-1.5">
                        <Calendar size={11} className="text-amber-400" />
                        <span className="text-[10px] font-bold text-amber-100/60 uppercase tracking-wider">Birth Details</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void openBirthEditor()}
                        className="flex items-center gap-1 px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-amber-500/15 text-[10px] font-bold text-amber-100/70 hover:text-amber-100 transition-all"
                      >
                        <Pencil size={9} />
                        Edit
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      {panelBirth.name && (
                        <div>
                          <p className="text-amber-100/40 text-[10px]">Name</p>
                          <p className="font-bold text-amber-100 text-[11px]">{panelBirth.name}</p>
                        </div>
                      )}
                      {panelBirth.dob && (
                        <div>
                          <p className="text-amber-100/40 text-[10px]">Date</p>
                          <p className="font-bold text-amber-100 text-[11px]">{new Date(panelBirth.dob).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" })}</p>
                        </div>
                      )}
                      {panelBirth.tob && (
                        <div>
                          <p className="text-amber-100/40 text-[10px]">Time</p>
                          <p className="font-bold text-amber-100 text-[11px]">{panelBirth.tob}</p>
                        </div>
                      )}
                      {panelBirth.pob && (
                        <div>
                          <p className="text-amber-100/40 text-[10px]">Place</p>
                          <p className="font-bold text-amber-100 text-[11px] truncate">{panelBirth.pob}</p>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Info Cards */}
                  <div className="grid grid-cols-3 gap-1.5">
                    {panelLagna && (
                      <div className="rounded-lg bg-gradient-to-br from-purple-900/30 to-purple-950/50 border border-purple-500/20 px-2 py-2 text-center">
                        <p className="text-[8px] text-purple-200/60 font-semibold uppercase tracking-wider">Lagan</p>
                        <p className="text-[11px] font-bold text-purple-100 mt-0.5">{panelLagna}</p>
                      </div>
                    )}
                    {panelMoon && (
                      <div className="rounded-lg bg-gradient-to-br from-amber-900/30 to-amber-950/50 border border-amber-500/20 px-2 py-2 text-center">
                        <p className="text-[8px] text-amber-200/60 font-semibold uppercase tracking-wider">Moon Sign</p>
                        <p className="text-[11px] font-bold text-amber-100 mt-0.5">{panelMoon}</p>
                      </div>
                    )}
                    {panelNakshatra && (
                      <div className="rounded-lg bg-gradient-to-br from-teal-900/30 to-teal-950/50 border border-teal-500/20 px-2 py-2 text-center">
                        <p className="text-[8px] text-teal-200/60 font-semibold uppercase tracking-wider">Nakshatra</p>
                        <p className="text-[11px] font-bold text-teal-100 mt-0.5">{panelNakshatra}</p>
                      </div>
                    )}
                  </div>

                  {/* Moon Phase */}
                  <MoonPhaseBar date={new Date()} />

                  <ChartTraditionToggle traditions={panelTraditions} active={shownTradition}
                    pending={shownTradition !== activeTradition ? activeTradition : undefined} onChange={tradition => {
                    panelTraditionRef.current = { room: conversationId, value: tradition };
                    setPanelTradition(panelTraditionRef.current);
                    setChartType(tradition === "vedic" ? "D1" : "Natal");
                    void refreshPrivateKundali();
                  }} />
                  {panelMethodLabel && <p className="text-center text-[10px] text-amber-100/50">{panelMethodLabel}</p>}
                  <div className="flex flex-wrap gap-1.5" aria-label="Chart views">
                    {chartTabs.map(tab => (
                      <button key={tab} type="button" aria-pressed={tab === activeChartType}
                        onClick={() => setChartType(tab)}
                        className={cn("px-2 py-1.5 rounded-lg text-[10px] font-bold transition-all",
                          tab === activeChartType
                            ? "bg-gradient-to-r from-amber-500 to-amber-600 text-white"
                            : "bg-white/5 text-amber-100/60 border border-amber-500/15 hover:bg-white/10")}>
                        {PRIVATE_CHART_LABELS[tab]}
                      </button>
                    ))}
                  </div>
                  <div>
                    <p className="text-center text-[10px] font-bold text-amber-100/50 mb-2">
                      {activeChartType === "D1" ? "Ascendant Chart (D1)" : activeChartType === "D9"
                        ? "Navamsha Chart (D9)" : PRIVATE_CHART_LABELS[activeChartType]}
                    </p>
                    <ChatKundaliChart key={activeChartType} data={panelChart} seekerName={panelBirth.name ?? seekerName}
                      western={isWesternSnapshot(currentSnapshot)} />
                  </div>
                  {calculationSummaries && (
                    <dl className="space-y-2 text-xs text-amber-100/80">
                      {calculationSummaries.moon && <div><dt>Moon Nakshatra / Pada</dt>
                        <dd>{calculationSummaries.moon.nakshatra} · {calculationSummaries.moon.pada}</dd></div>}
                      {calculationSummaries.periods && <div><dt>Mahadasha / Antardasha · {calculationSummaries.periods.date} UTC</dt>
                        <dd>{calculationSummaries.periods.mahadasha} / {calculationSummaries.periods.antardasha}</dd></div>}
                      {calculationSummaries.panchang && <div><dt>Birth Panchang</dt>
                        <dd>{calculationSummaries.panchang.tithi} ({calculationSummaries.panchang.paksha}) · {calculationSummaries.panchang.yoga} · {calculationSummaries.panchang.karana}</dd></div>}
                      {calculationSummaries.transit && <div><dt>Transits · {calculationSummaries.transit.date} · 12:00 ({calculationSummaries.transit.timezone})</dt>
                        <dd>{calculationSummaries.transit.planets.map(planet => planet.planet + " — " + planet.sign).join(", ")}</dd></div>}
                    </dl>
                  )}
                  {/* Birthplaces typed in chat resolve from GeoNames (CC BY 4.0), which requires attribution. */}
                  <p className="mt-2 text-[10px] text-amber-100/40">
                    Birthplace data:{" "}
                    <a href="https://www.geonames.org" target="_blank" rel="noopener noreferrer" className="underline">GeoNames</a>
                    {" "}(<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer" className="underline">CC BY 4.0</a>)
                  </p>
                </div>
              </motion.div>
            )}
            {kundaliBarExpanded && (!panelBirth || !panelChart) && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ type: "spring", damping: 25, stiffness: 200 }}
                className="overflow-y-auto max-h-[55vh] custom-scrollbar"
              >
                <div className="px-3 md:px-4 pb-4 pt-2">
                  <div className="rounded-xl bg-gradient-to-br from-amber-500/10 to-purple-500/10 border border-amber-500/20 p-4 text-center">
                    <p className="text-amber-100/80 text-xs font-semibold mb-2">
                      {authoritativePanel ? "A verified chart is unavailable" : "Birth details needed for your Kundali chart"}
                    </p>
                    <p className="text-amber-100/50 text-[10px] mb-3">
                      {authoritativePanel
                        ? "Check your birth date, exact local time and birthplace in the private form."
                        : "Add your date, time, and place of birth to see your personalized astrological chart."}
                    </p>
                    <button
                      type="button"
                      onClick={() => void openBirthEditor()}
                      className="px-4 py-2 rounded-lg bg-gradient-to-r from-amber-500 to-amber-600 text-white text-xs font-bold shadow-lg shadow-amber-500/20 hover:shadow-amber-500/30 transition-all active:scale-95"
                    >
                      Add Birth Details
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      )}

      {/* Messages */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex-1 min-h-0 overflow-y-auto px-3 md:px-4 py-3 space-y-2.5 custom-scrollbar relative z-10"
        role="log"
        aria-live="polite"
      >
        {!isAI && hasMore && (
          <button type="button" className="mx-auto block px-3 py-2 text-xs text-amber-200 underline" disabled={isLoadingOlder} onClick={() => void handleLoadOlder()}>
            {isLoadingOlder ? "Loading older messages…" : "Load older messages"}
          </button>
        )}
        {!isAI && historyError && (
          <div className="flex items-center gap-3 px-3 py-2 text-sm text-amber-100" role="status">
            {historyError}
            <button type="button" className="underline" onClick={retry}>Refresh messages</button>
          </div>
        )}
        {/* Messages */}
        {isLoading && messages.length === 0 ? (
          <BrandLoader variant="chat-bubble" label="Opening the reading room…" />
        ) : messages.length === 0 ? (
          historyError ? null : <ChatWelcomeSuggestions isAI={isAI} />
        ) : (
          <ChatTranscript
            messages={messages}
            currentUserId={currentUserId}
            partnerName={partnerName}
            partnerAvatar={partnerAvatar}
            partnerReadAt={isAI ? null : partnerReadAt}
            isAI={isAI}
            inlineCharts={inlineCharts}
            onDeleteMessage={isAI ? setPendingDeleteMessageId : undefined}
            onEditMessage={isAI ? (msg) => void handleEditMessage(msg) : undefined}
            onRegenerateMessage={isAI ? (msg) => void handleRegenerateMessage(msg) : undefined}
          />
        )}

        {/* Tarot spread — rendered as a consultant message when the worker draws cards */}
        {tarotSpread && (
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ type: "spring", stiffness: 400, damping: 30 }}
            className="flex gap-2"
          >
            <div className="shrink-0 w-8 h-8 rounded-full bg-gradient-to-br from-amber-400/20 to-purple-500/20 flex items-center justify-center ring-1 ring-amber-400/30">
              {partnerAvatar ? (
                <Image src={partnerAvatar} alt={partnerName} width={32} height={32} className="rounded-full object-cover" />
              ) : (
                <span className="text-xs font-bold text-amber-100">{partnerName.charAt(0)}</span>
              )}
            </div>
            <div className="flex flex-col items-start max-w-[85%]">
              <div className="px-3 py-2 rounded-2xl rounded-bl-sm bg-[#1a1a2e] text-amber-50 border border-amber-500/10 w-full">
                <TarotCardPicker
                  spreadName={tarotSpread.spreadName}
                  cards={tarotSpread.cards as TarotCard[]}
                />
              </div>
            </div>
          </motion.div>
        )}

        {/* Streaming */}
        {showStreaming && (
          <div className="flex gap-2">
            <div className="shrink-0 w-8 h-8 rounded-full bg-gradient-to-br from-amber-400/20 to-purple-500/20 flex items-center justify-center ring-1 ring-amber-400/30">
              {partnerAvatar ? (
                <Image src={partnerAvatar} alt={partnerName} width={32} height={32} className="rounded-full object-cover" />
              ) : (
                <span className="text-xs font-bold text-amber-100">{partnerName.charAt(0)}</span>
              )}
            </div>
            <div className="flex flex-col items-start max-w-[75%]">
              {streamingStage && !streamingText && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="mb-1.5 px-3 py-1.5 rounded-full bg-amber-500/10 border border-amber-500/20 flex items-center gap-2 text-[11px] font-semibold text-amber-200"
                >
                  <span className="relative flex w-1.5 h-1.5">
                    <span className="absolute inset-0 rounded-full bg-amber-400 animate-ping opacity-70" />
                    <span className="relative rounded-full w-1.5 h-1.5 bg-amber-400" />
                  </span>
                  <span className="truncate">{streamingStage.label}</span>
                </motion.div>
              )}
              <motion.div
                initial={{ opacity: 0, y: 8, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                className="px-4 py-3 rounded-2xl rounded-bl-sm bg-[#1a1a2e] text-amber-50 border border-amber-500/10 text-sm leading-relaxed"
              >
                {streamDisplay ? (
                  <>
                    {!streamingText && fillerText && (
                      <span className="italic text-amber-100/50">{streamDisplay}</span>
                    )}
                    {streamingText && <MessageContent content={streamingText} streaming />}
                  </>
                ) : !streamingStage ? (
                  <StreamingIndicator />
                ) : (
                  <span className="italic text-amber-100/50">Thinking…</span>
                )}
                {streamingText && (
                  <span className="inline-block w-0.5 h-4 ml-0.5 bg-amber-400 align-middle animate-cursor-blink" />
                )}
              </motion.div>
            </div>
          </div>
        )}

        {/* Legacy profile without a recorded sharing choice: one-time authorization outside the conversation */}
        {isAI && authoritativePanel && intake.prefill?.dateOfBirth && intake.prefill.shareWithConsultants === null
          && typeof intake.prefill.revision === "number" && intake.prefill.revision >= 0 && (
          <ProfileAuthorizationCard
            revision={intake.prefill.revision}
            refreshProfile={refreshPrefill}
            onRecorded={(revision) => {
              profileChannel.current?.postMessage(revision);
              void refreshPrivateKundali(revision);
            }}
          />
        )}

        {/* Suggestions */}
        {isAI && !showStreaming && suggestions.length > 0 && messages.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex flex-col items-start gap-2 pt-1"
          >
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-100/50 px-1">
              Ask next
            </span>
            <div className="flex flex-wrap gap-2">
              {suggestions.map((s, i) => (
                <motion.button
                  key={`${s.label}-${i}`}
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: i * 0.05 }}
                  type="button"
                  onClick={() => void deliver(s.prompt, "")}
                  disabled={isSending || attachmentDraft.busy}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold bg-white/5 border border-amber-500/20 text-amber-100 hover:bg-white/10 hover:border-amber-500/40 transition-all disabled:opacity-50"
                >
                  <SuggestionIcon name={s.icon} />
                  <span>{s.label}</span>
                </motion.button>
              ))}
            </div>
          </motion.div>
        )}

        {/* Typing indicator */}
        {showTyping && (
          <motion.div
            initial={{ opacity: 0, y: 6, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.95 }}
            className="flex items-center gap-2 px-4 py-3 bg-[#1a1a2e] border border-amber-500/10 rounded-2xl rounded-bl-sm w-max"
          >
            <span className="text-[10px] font-bold text-amber-100/50">{partnerName}</span>
            <span className="flex gap-1 items-center">
              <motion.span
                animate={{ y: [0, -4, 0] }}
                transition={{ duration: 0.6, repeat: Infinity, ease: "easeInOut" }}
                className="w-1.5 h-1.5 bg-amber-400 rounded-full"
              />
              <motion.span
                animate={{ y: [0, -4, 0] }}
                transition={{ duration: 0.6, repeat: Infinity, ease: "easeInOut", delay: 0.15 }}
                className="w-1.5 h-1.5 bg-amber-400 rounded-full"
              />
              <motion.span
                animate={{ y: [0, -4, 0] }}
                transition={{ duration: 0.6, repeat: Infinity, ease: "easeInOut", delay: 0.3 }}
                className="w-1.5 h-1.5 bg-amber-400 rounded-full"
              />
            </span>
          </motion.div>
        )}

        <div aria-hidden="true" />
      </div>

      {!isAI && sessionId && <BillingPanel sessionId={sessionId} humanRoomId={conversationId} rate={liveRate}
        onEnd={handleSessionEnd} onTerminated={(reason) => { handleSessionEnd(); setTerminationReason(reason); }} />}
      {!isAI && terminationReason && <p role="status" className="px-4 py-2 text-xs text-amber-100">{terminationReason}</p>}

      {/* Input */}
      <motion.div
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.2 }}
        className="flex-none p-3 md:p-4 bg-[#0f0f1a]/90 backdrop-blur-3xl border-t border-amber-500/10 relative z-10"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 12px + var(--kb-offset, 0px))" }}
      >
        <form onSubmit={handleSubmit} className="max-w-4xl mx-auto">
          {needsRateConfirmation && <label className="mb-2 flex items-center gap-2 text-sm text-amber-100">
            <input type="checkbox" checked={acceptedRate} onChange={(event) => setAcceptedRate(event.target.checked)} />
            I accept ₹{rate.toFixed(2)} per completed active minute.
          </label>}
          {!isAI && sendError && (
            <div className="mb-2 flex items-center gap-3 text-sm text-rose-200" role="alert">
              {sendError}
              {(failedText !== null || attachmentDraft.files.length > 0) && <button type="submit"
                className="underline" disabled={isSending || attachmentDraft.busy}>Retry send</button>}
            </div>
          )}
          {!isAI && <div className="text-amber-100"><AttachmentDrafts draft={attachmentDraft} disabled={attachmentDraft.busy || isSending} /></div>}
          <div className="flex items-center gap-2">
            {!isAI && <span className="text-amber-100"><AttachmentPicker draft={attachmentDraft} disabled={attachmentDraft.busy || isSending} /></span>}
            {isAI && (
              <AiChatAttachmentsPanel
                conversationId={conversationId}
                disabled={isSending || !(conversationId?.startsWith("ai-") || conversationId?.startsWith("ai_"))}
                onSelectionChange={setAiAttachmentIds}
              />
            )}
            <textarea
              dir="auto"
              value={input}
              onChange={handleChange}
              aria-label={`Message ${partnerName}`}
              onBlur={() => { if (!isAI) setTyping(false); }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  handleSubmit(e as unknown as React.FormEvent);
                }
              }}
              placeholder={consultantTopic ? `Ask ${partnerName} about ${consultantTopic}…` : `Message ${partnerName}…`}
              maxLength={4000}
              rows={1}
              className="min-w-0 flex-1 bg-white/5 border border-amber-500/20 rounded-2xl px-4 py-3 text-sm text-amber-50 placeholder:text-amber-100/30 resize-none overflow-hidden min-h-[48px] max-h-[120px] leading-snug focus:outline-none focus:border-amber-500/40 transition-all"
              style={{ height: "auto" }}
              ref={composerRef}
            />
            {isAI && (isSending || showStreaming) ? (
              <button
                type="button"
                aria-label="Stop generating"
                title="Stop generating"
                onClick={handleStopGeneration}
                className="w-12 h-12 rounded-full bg-rose-500/20 border border-rose-500/40 text-rose-300 hover:bg-rose-500/30 flex items-center justify-center active:scale-95 transition-all"
              >
                <Square size={16} fill="currentColor" />
              </button>
            ) : (
              <button
                type="submit"
                aria-label="Send message"
                disabled={(!input.trim() && !attachmentDraft.files.length) || attachmentDraft.busy || isSending || showStreaming || (needsRateConfirmation && !acceptedRate)}
                className="w-12 h-12 rounded-full bg-gradient-to-br from-amber-400 to-amber-600 text-white flex items-center justify-center shadow-lg shadow-amber-500/25 disabled:opacity-50 disabled:cursor-not-allowed active:scale-95 transition-all"
              >
                {isSending ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} className="ml-0.5" />}
              </button>
            )}
          </div>
        </form>
      </motion.div>

      <WalletGateDialog
        open={walletGate !== null}
        onOpenChange={(open) => { if (!open) setWalletGate(null); }}
        info={walletGate}
        resume={false}
      />

      {isAI && intake.open && (
        <BirthIntakeModal
          open
          onOpenChange={() => {}}
          consultantName={partnerName}
          existingProfile={intake.prefill}
          onSubmit={(data) => void intake.submit(data)}
          isLoading={intake.saving}
          error={intake.error}
          actionLabel="Save and begin reading"
        />
      )}

      {isAI && intake.transitioning && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-[#0a0a0f]/90 backdrop-blur-sm">
          <BrandLoader variant="chat-bubble" label="Preparing your reading room…" />
        </div>
      )}

      {/* Edit Birth Details Modal */}
      {isAI && showEditIntake && (
        <BirthIntakeModal
          open
          onOpenChange={setShowEditIntake}
          consultantName={partnerName}
          existingProfile={intake.prefill}
          privateKundali={authoritativePanel}
          onSubmit={handleEditIntakeSubmit}
          isLoading={intake.saving}
          error={intake.error}
          actionLabel="Update and recompute"
        />
      )}

      <ConfirmDialog
        open={showDeleteConfirm}
        onOpenChange={setShowDeleteConfirm}
        title="Delete Conversation"
        description="This will permanently delete this conversation and all messages. This action cannot be undone."
        confirmLabel="Delete"
        cancelLabel="Cancel"
        destructive
        onConfirm={handleDeleteConversation}
        loading={deleting}
      />

      <ConfirmDialog
        open={showClearConfirm}
        onOpenChange={setShowClearConfirm}
        title="Clear this conversation?"
        description="This will permanently remove the messages from this conversation. This action cannot be undone."
        confirmLabel="Clear Chat"
        cancelLabel="Cancel"
        destructive
        onConfirm={handleClearChat}
        loading={clearing}
      />

      <ConfirmDialog
        open={pendingDeleteMessageId !== null}
        onOpenChange={(open) => { if (!open) setPendingDeleteMessageId(null); }}
        title="Delete this message?"
        description="This will permanently remove this message from the conversation. This action cannot be undone."
        confirmLabel="Delete"
        cancelLabel="Cancel"
        destructive
        onConfirm={handleDeleteMessage}
        loading={deletingMessage}
      />
    </div>
  );
}
