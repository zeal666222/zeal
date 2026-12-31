// apps/web/app/api/chat/conversations/route.ts
// ═══════════════════════════════════════════════════════════════════════════════
// GET   → inbox: human rooms from Supabase + AI rooms from the zeal-chat worker
// POST  → open a room with a partner
//
// AI rooms are minted by the Cloudflare worker (`ai-<uuid>`) and live in its D1
// only — no Supabase read or write on that path, because the Conversation /
// ConversationParticipant tables are SELECT-only under RLS and their AI join
// compares a uuid column to a TEXT consultant slug. Both were 500ing the
// start-chat flow in production. Human rooms keep the existing RPC path.
// ═══════════════════════════════════════════════════════════════════════════════

import { NextResponse } from "next/server";
import { createServerClientFromCookies, createAdminClient } from "@zeal/database/server";
import { loadUserInbox } from "@/lib/chat/fetch-conversations";
import { AI_CONVERSATION_PREFIX, isHumanConversationId, openHumanConversation, readHumanConversationId } from "@/lib/chat/conversation-id";
import { resolveWorkerAuth } from "@/lib/auth/access-token";
import {
  createConversation,
  listConversations,
  WorkerError,
  type WorkerConversationSummary,
} from "@/lib/chat/worker";
import type { ConversationItem } from "@/hooks/useConversations";
import type { HumanInboxSummary } from "@/lib/chat/read-rpc";
import { humanChatMaintenanceResponse } from "@/lib/chat/maintenance";
import { requestTiming } from "@/lib/api/request-timing";

export const dynamic = "force-dynamic";

function workerItem(c: WorkerConversationSummary): ConversationItem {
  return {
    sessionId: c.conversationId,
    partnerId: c.consultantId ?? "",
    partnerName: c.consultantName ?? "AI Consultant",
    partnerAvatar: c.consultantAvatar,
    isOnline: true,
    isAI: true,
    title: c.title,
    isPinned: c.isPinned,
    isArchived: c.isArchived,
    lastMessage: c.lastMessageText,
    lastMessageTime: c.lastMessageAt ?? c.createdAt,
    lastMessageSenderId: null,
  };
}

function newestFirst(items: ConversationItem[]): ConversationItem[] {
  return items
    .map((item, i) => ({ item, i, t: Date.parse(item.lastMessageTime ?? "") || 0 }))
    .sort((a, b) => b.t - a.t || a.i - b.i)
    .map((e) => e.item);
}

async function loadWorkerInbox(accessToken: string | null, includeArchived: boolean): Promise<ConversationItem[]> {
  if (!accessToken && includeArchived) throw new Error("Worker auth unavailable");
  if (!accessToken) return [];
  try {
    const { conversations } = await listConversations(accessToken);
    return conversations.filter((item) => includeArchived || !item.isArchived).map(workerItem);
  } catch (err) {
    if (includeArchived) throw err;
    console.warn("[chat/conversations] worker inbox fetch failed:", errMessage(err));
    return [];
  }
}

export async function GET(req: Request) {
  const timing = requestTiming();
  const headers = { "Cache-Control": "private, no-store" };
  const params = new URL(req.url).searchParams;
  if (params.get("humanUnread") === "1") {
    const { supabase, user } = await timing.measure("auth", async () => {
      const supabase = await createServerClientFromCookies();
      const { data: { user } } = await supabase.auth.getUser();
      return { supabase, user };
    });
    if (!user) return timing.response(NextResponse.json({ error: "Unauthorized" }, { status: 401, headers }));
    const { data, error } = await timing.measure("db_unread", () => supabase.rpc("human_chat_inbox_summary"));
    if (error || !Array.isArray(data)) return timing.response(NextResponse.json({ error: "Unread count unavailable" }, { status: 503, headers }));
    const unreadCount = (data as HumanInboxSummary[]).reduce((total, item) => total + Number(item.unreadCount), 0);
    return timing.response(NextResponse.json({ unreadCount }, { headers }));
  }
  const auth = await timing.measure("auth", resolveWorkerAuth);
  if (!auth.userId) {
    return timing.response(NextResponse.json({ error: "Unauthorized" }, { status: 401, headers }));
  }

  try {
    const userId = auth.userId;
    const includeArchived = params.get("includeArchived") === "1";
    const [human, ai] = await Promise.allSettled([
      timing.measure("human_inbox", () => loadUserInbox(userId, includeArchived)),
      timing.measure("worker_inbox", () => loadWorkerInbox(auth.accessToken, includeArchived)),
    ]);
    if (human.status === "rejected" && (!includeArchived || ai.status === "rejected")) throw human.reason;
    const humanItems = human.status === "fulfilled" ? human.value.items : [];
    let aiItems = ai.status === "fulfilled" ? ai.value : [];
    const missingAiIds = [...new Set(
      aiItems
        .filter((item) => (!item.partnerName || item.partnerName === "AI Consultant") && item.partnerId)
        .map((item) => item.partnerId),
    )];
    if (missingAiIds.length > 0) {
      try {
        const admin = createAdminClient();
        const { data: supAi } = await admin
          .from("AIConsultant")
          .select("id, name, avatar")
          .in("id", missingAiIds);
        if (supAi && supAi.length > 0) {
          const byId = new Map(
            (supAi as Array<{ id: string; name: string | null; avatar: string | null }>).map((row) => [row.id, row]),
          );
          aiItems = aiItems.map((item) => {
            const match = byId.get(item.partnerId);
            if (!match) return item;
            return {
              ...item,
              partnerName: match.name ?? item.partnerName,
              partnerAvatar: item.partnerAvatar ?? match.avatar ?? null,
            };
          });
        }
      } catch {
        // Keep existing worker items if Supabase enrichment fails.
      }
    }
    const items = [...new Map([...humanItems, ...aiItems].map((item) => [item.sessionId, item])).values()];
    const inboxIncomplete = human.status === "rejected" || ai.status === "rejected";
    const archiveUnavailable = inboxIncomplete
      || (human.status === "fulfilled" && human.value.archiveUnavailable)
      || aiItems.some((item) => typeof item.isArchived !== "boolean");
    return timing.response(NextResponse.json({
      items: newestFirst(items),
      ...(includeArchived && archiveUnavailable ? { archiveUnavailable: true } : {}),
      ...(includeArchived && inboxIncomplete ? { inboxIncomplete: true } : {}),
    }, { headers }));
  } catch (err) {
    console.error("[chat/conversations] inbox fetch failed:", errMessage(err));
    return timing.response(NextResponse.json({ error: "Unable to load conversations" }, { status: 503, headers }));
  }
}

export async function POST(req: Request) {
  const auth = await resolveWorkerAuth();
  if (!auth.userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const supabaseCheck = await createServerClientFromCookies();
  const { data: { user: authUser } } = await supabaseCheck.auth.getUser();
  const callerRole = (authUser?.app_metadata as { role?: string } | undefined)?.role ?? null;
  if (callerRole === "SUPER_ADMIN") {
    const { resolveEffectiveUser, isReadOnlyMutationBlocked } = await import("@/lib/auth/impersonation-server");
    const identity = await resolveEffectiveUser(auth.userId, callerRole);
    if (identity.status === "unavailable") {
      return NextResponse.json({ error: "Impersonation service unavailable" }, { status: 503 });
    }
    if (isReadOnlyMutationBlocked(identity, "POST")) {
      return NextResponse.json(
        { error: "Read-only impersonation cannot modify data", code: "IMPERSONATION_READ_ONLY" },
        { status: 403 },
      );
    }
  }
  const userId = auth.userId;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }
  const { partnerId, isAI: requestedAI } = body as { partnerId?: unknown; isAI?: unknown };
  if (typeof partnerId !== "string" || !partnerId.trim() || partnerId.toLowerCase() === userId.toLowerCase()) {
    return NextResponse.json({ error: "Invalid partnerId" }, { status: 400 });
  }

  // A non-uuid partner can only be an AI consultant slug — the human RPC is
  // declared (uuid, uuid) and would reject it at the database.
  const isAI = requestedAI === true || !isHumanConversationId(partnerId);

  if (isAI) {
    if (!auth.accessToken) {
      console.error("[chat/conversations] Signed-in user has no worker access token");
      return NextResponse.json(
        { error: "Session is warming up — please try again in a moment." },
        { status: 503 },
      );
    }
    try {
      const result = await createConversation(auth.accessToken, partnerId);
      const conversationId = result?.conversationId;
      if (typeof conversationId !== "string" || !conversationId.startsWith(AI_CONVERSATION_PREFIX)
        || !isHumanConversationId(conversationId.slice(AI_CONVERSATION_PREFIX.length))) {
        console.error("[chat/conversations] worker returned an invalid room ID");
        return NextResponse.json({ error: "Chat is temporarily unavailable. Please try again." }, { status: 502 });
      }
      return NextResponse.json({ conversationId, isAI: true });
    } catch (err) {
      const upstreamStatus = err instanceof WorkerError ? err.status : null;
      console.error("[chat/conversations] worker create failed:", upstreamStatus ?? "transport or response error");
      if (upstreamStatus === 401) {
        return NextResponse.json({ error: "Chat could not verify your session. Please try again." }, { status: 503 });
      }
      if (upstreamStatus === 404) {
        return NextResponse.json({ error: "This astrologer is unavailable for chat." }, { status: 404 });
      }
      const status = upstreamStatus === null ? 502 : workerStatus(upstreamStatus);
      const error = status === 429 ? "Too many chat requests. Please try again shortly."
        : "Chat is temporarily unavailable. Please try again.";
      return NextResponse.json({ error }, { status });
    }
  }

  const maintenance = humanChatMaintenanceResponse();
  if (maintenance) return maintenance;
  const supabase = await createServerClientFromCookies();
  const { data, error } = await openHumanConversation(supabase, userId, partnerId);

  if (error) {
    console.error("[chat/conversations] human create failed:", error.code);
    return NextResponse.json({ error: "Conversation could not be created. Please try again." }, { status: 503 });
  }

  const conversationId = readHumanConversationId(data);
  if (!conversationId) {
    return NextResponse.json({ error: "Conversation could not be created" }, { status: 500 });
  }
  return NextResponse.json({ conversationId, isAI: false });
}

/** The worker's own 4xx (no such consultant, paid room, rate-limited) is the caller's answer. */
function workerStatus(status: number): number {
  return status === 503 || (status >= 400 && status < 500) ? status : 502;
}

function errMessage(err: unknown): string {
  return err instanceof Error ? err.message : "Failed";
}
