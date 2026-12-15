// ZEAL_PHASE2_V1
// apps/web/app/api/chat/[id]/messages/route.ts
// GET  → paginated messages
// POST → insert + best-effort auto_start_chat_billing
//
// `ai-` rooms are Cloudflare worker rooms: their transcript lives in D1 and the
// human turn is written by the worker as part of the SSE stream, so this route
// only reads from the worker for them and refuses writes.
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient, createServerClientFromCookies } from "@zeal/database/server";
import { resolveWorkerAuth } from "@/lib/auth/access-token";
import { isAiConversationId, readMessages } from "@/lib/chat/worker";

import { findOwnChatMessage, isChatHistoryCursor, isChatRoomUuid, parseChatHistoryLimit, readChatHistoryPage, readHumanMessageInput } from "@/lib/chat/read-rpc";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: conversationId } = await params;
  const url = new URL(req.url);
  const limit = parseChatHistoryLimit(url.searchParams.get("limit"));

  const before = url.searchParams.get("before");
  const validCursor = before === null || isChatHistoryCursor(before);

  if (isAiConversationId(conversationId)) {
    const auth = await resolveWorkerAuth();
    if (!auth.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!isChatRoomUuid(conversationId.slice(3)) || limit === null || !validCursor) {
      return NextResponse.json({ error: "Invalid history parameters" }, { status: 400 });
    }
    if (!auth.accessToken) {
      return NextResponse.json(
        { error: "Session is warming up — please try again in a moment." },
        { status: 503 },
      );
    }
    try {
      const { messages } = await readMessages(auth.accessToken, conversationId, limit);
      return NextResponse.json({ messages });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to load";
      console.error("[chat/messages] worker history failed:", message);
      return NextResponse.json({ error: message }, { status: 502 });
    }
  }

  const supabase = await createServerClientFromCookies();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const beforeId = url.searchParams.get("beforeId");
  if (!isChatRoomUuid(conversationId) || limit === null || !validCursor ||
      (beforeId !== null && (!before || !isChatRoomUuid(beforeId)))) {
    return NextResponse.json({ error: "Invalid history parameters" }, { status: 400 });
  }

  const human = beforeId !== null || url.searchParams.get("human") === "1";
  const { data, error } = human
    ? await supabase.rpc("human_chat_history", { p_room: conversationId, p_before_at: before, p_before_id: beforeId, p_limit: limit })
    : await supabase.rpc("chat_read_history", { p_conversation_id: conversationId, p_before: before, p_limit: limit });
  const page = error ? null : readChatHistoryPage(data);
  if (!page) return NextResponse.json({ error: "Failed to load messages" }, { status: 500 });
  if (!page.isParticipant) {
    return NextResponse.json({ error: "Not a participant" }, { status: 403 });
  }
  return NextResponse.json({ messages: page.messages, hasMore: page.hasMore ?? page.messages.length === limit });
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: conversationId } = await params;

  if (isAiConversationId(conversationId)) {
    return NextResponse.json(
      { error: "AI transcripts are written by the chat worker — send through /api/chat/ai instead." },
      { status: 405 },
    );
  }

  const supabase = await createServerClientFromCookies();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (!isChatRoomUuid(conversationId)) {
    return NextResponse.json({ error: "Invalid conversation ID" }, { status: 400 });
  }

  let body: unknown;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const input = readHumanMessageInput(body);
  if (!input) return NextResponse.json({ error: "Invalid message" }, { status: 400 });
  const { content, messageId } = input;

  const { data: isParticipant, error: membershipError } = await supabase.rpc(
    "human_chat_room_access", { p_room: conversationId },
  );
  if (membershipError) {
    return NextResponse.json({ error: "Could not check room access. Please retry." }, { status: 503 });
  }
  if (isParticipant !== true) {
    return NextResponse.json({ error: "Not a participant" }, { status: 403 });
  }
  if (messageId) {
    const existing = await findOwnChatMessage(supabase, conversationId, messageId);
    if (existing.error) return NextResponse.json({ error: "Could not verify message status" }, { status: 503 });
    if (existing.data) return existing.data.content === content
      ? NextResponse.json({ message: existing.data })
      : NextResponse.json({ error: "Message ID already used" }, { status: 409 });
  }

  // ─── Billing gate ─────────────────────────────────────────────────────────
  // Resolve the per-minute session BEFORE persisting. A paid human chat with an
  // unfunded wallet must not be delivered for free: `auto_start_chat_billing`
  // returns a definitive insufficient balance. Infrastructure errors are
  // retryable and must be resolved before persisting the message.
  const { data: billingData, error: billingError } = await supabase.rpc(
    "auto_start_chat_billing", { p_conversation_id: conversationId, p_user_id: user.id },
  );
  const billing = billingData as Record<string, unknown> | null;
  if (billingError || !billing || (billing.success !== true && billing.error !== "insufficient_balance")) {
    return NextResponse.json({ error: "Chat is temporarily unavailable. Please retry." }, { status: 503 });
  }

  if (billing && billing.success === false && billing.error === "insufficient_balance") {
    return NextResponse.json(
      {
        error: "Insufficient wallet balance for this per-minute session.",
        code: "insufficient_balance",
        billing,
        required: billing.required,
        available: billing.available,
      },
      { status: 402 },
    );
  }

  const { data: message, error } = await createAdminClient().rpc("human_chat_store_message", {
    p_room: conversationId, p_sender: user.id, p_message: messageId ?? randomUUID(), p_content: content,
  });
  if (error) return NextResponse.json({ error: "Could not save message" }, { status: 503 });
  if (!message) return NextResponse.json({ error: "Could not confirm this message" }, { status: 409 });

  return NextResponse.json({ message, billing });
}
