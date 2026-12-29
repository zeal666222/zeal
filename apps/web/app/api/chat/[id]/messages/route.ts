// ZEAL_PHASE2_V1
// apps/web/app/api/chat/[id]/messages/route.ts
// GET  → paginated messages
// POST → atomically send a Human Chat message with any uploaded attachments
//
// `ai-` rooms are Cloudflare worker rooms: their transcript lives in D1 and the
// human turn is written by the worker as part of the SSE stream, so this route
// only reads from the worker for them and refuses writes.
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient, createServerClientFromCookies } from "@zeal/database/server";
import { resolveWorkerAuth } from "@/lib/auth/access-token";
import { fetchChatWorker, isAiConversationId, readMessages } from "@/lib/chat/worker";
import { withChatAttachments } from "@/lib/chat/attachment-storage";
import { humanChatMaintenanceResponse } from "@/lib/chat/maintenance";

import { isChatHistoryCursor, isChatRoomUuid, parseChatHistoryLimit, readChatHistoryPage, readHumanMessageInput } from "@/lib/chat/read-rpc";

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
  const messages = human ? await withChatAttachments(supabase, conversationId, page.messages) : page.messages;
  if (!messages) return NextResponse.json({ error: "Failed to load attachments" }, { status: 503 });
  return NextResponse.json({ messages, hasMore: page.hasMore ?? page.messages.length === limit },
    { headers: { "Cache-Control": "private, no-store" } });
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
  const maintenance = humanChatMaintenanceResponse();
  if (maintenance) return maintenance;

  let body: unknown;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const input = readHumanMessageInput(body);
  if (!input) return NextResponse.json({ error: "Invalid message" }, { status: 400 });
  const { content, messageId, attachmentIds } = input;

  const accepted = (body as { acceptedRatePaise?: unknown }).acceptedRatePaise ?? null;
  if (accepted !== null && (typeof accepted !== "number" || !Number.isInteger(accepted) || accepted < 1 || accepted > 2147483647)) {
    return NextResponse.json({ error: "Invalid accepted chat rate" }, { status: 400 });
  }
  const { data, error } = await createAdminClient().rpc("human_chat_send_with_attachments", {
    p_room: conversationId, p_actor: user.id, p_message: messageId ?? randomUUID(), p_content: content,
    p_accepted_rate_paise: accepted, p_customer: true, p_attachments: attachmentIds,
  });
  if (error || !data) return NextResponse.json({ error: "Could not save message. Please retry." }, { status: 503 });
  if (data.error === "forbidden") return NextResponse.json({ error: "Not a participant" }, { status: 403 });
  if (data.error === "attachments_unavailable") return NextResponse.json({
    error: "An attachment expired or could not be saved. Remove it and add it again.",
  }, { status: 409 });
  if (data.error === "insufficient_balance") {
    return NextResponse.json(
      {
        error: "Insufficient wallet balance for this per-minute session.",
        code: "insufficient_balance",
        billing: { ...data, success: false },
      },
      { status: 402 },
    );
  }
  if (data.error === "resume_required") return NextResponse.json({
    error: "Resume billing before sending another message.", billing: { ...data.billing, success: false, error: data.error },
  }, { status: 409 });
  if (data.error === "rate_confirmation_required") return NextResponse.json({
    error: "Confirm the current chat rate before sending. Refresh if the displayed rate has changed.", rate: data.rate,
  }, { status: 409 });
  if (data.error || !data.message) return NextResponse.json({ error: data.error === "active_session_exists"
    ? "End your other paid chat before starting this one."
    : data.error === "message_conflict" ? "Could not confirm this message." : "Paid chat is currently unavailable." }, { status: 409 });
  return NextResponse.json({ message: data.message, billing: data.billing });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: conversationId } = await params;

  if (!isAiConversationId(conversationId) || !isChatRoomUuid(conversationId.slice(3))) {
    return NextResponse.json({ error: "Invalid conversation ID" }, { status: 400 });
  }

  const auth = await resolveWorkerAuth();
  if (!auth.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!auth.accessToken) {
    return NextResponse.json({ error: "Worker auth failed" }, { status: 503 });
  }

  const workerRes = await fetchChatWorker(`/api/conversations/${conversationId}/messages`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${auth.accessToken}` },
  });
  if (!workerRes.ok) {
    const text = await workerRes.text().catch(() => "");
    return NextResponse.json({ error: text || "Could not clear conversation" }, { status: workerRes.status });
  }
  const data = await workerRes.json().catch(() => ({ success: true }));
  return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
}
