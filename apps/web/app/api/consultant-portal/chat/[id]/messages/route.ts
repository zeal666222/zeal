// apps/admin/app/api/consultant/chat/[id]/messages/route.ts
import { randomUUID } from "node:crypto";
import {NextResponse} from "next/server";
import {createAdminClient, createServerClientFromCookies, readVerifiedProfileRole} from "@zeal/database/server";

import { isChatHistoryCursor, isChatRoomUuid, parseChatHistoryLimit, readChatHistoryPage, readHumanMessageInput } from "@/lib/chat/read-rpc";
import { withChatAttachments } from "@/lib/chat/attachment-storage";
import { humanChatMaintenanceResponse } from "@/lib/chat/maintenance";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: conversationId } = await params;
  const url = new URL(req.url);
  const limit = parseChatHistoryLimit(url.searchParams.get("limit"));
  const before = url.searchParams.get("before");
  const beforeId = url.searchParams.get("beforeId");

  const supabase = await createServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (!isChatRoomUuid(conversationId) || limit === null || (before !== null && !isChatHistoryCursor(before)) ||
      (beforeId !== null && (!before || !isChatRoomUuid(beforeId)))) {
    return NextResponse.json({ error: "Invalid history parameters" }, { status: 400 });
  }

  const human = beforeId !== null || url.searchParams.get("human") === "1";
  const { data, error } = human
    ? await supabase.rpc("human_chat_history", { p_room: conversationId, p_before_at: before, p_before_id: beforeId, p_limit: limit })
    : await supabase.rpc("chat_read_history", { p_conversation_id: conversationId, p_limit: limit, ...(before ? { p_before: before } : {}) });
  const page = error ? null : readChatHistoryPage(data);
  if (!page) return NextResponse.json({ error: "Failed to load messages" }, { status: 500 });
  if (!page.isParticipant) {
    return NextResponse.json({ error: "Not a participant" }, { status: 403 });
  }
  const rows = page.messages.map(({ id, conversationId, senderId, content, type, createdAt }) => ({
    id, conversationId, senderId, content, type, createdAt,
  }));
  const messages = human ? await withChatAttachments(supabase, conversationId, page.messages) : rows;
  if (!messages) return NextResponse.json({ error: "Failed to load attachments" }, { status: 503 });
  return NextResponse.json({
    hasMore: page.hasMore ?? page.messages.length === limit,
    messages,
  }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: conversationId } = await params;
  const supabase = await createServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (await readVerifiedProfileRole(user) !== "CLIENT_ADMIN") {
    return NextResponse.json({ error: "Consultant access required" }, { status: 403 });
  }

  if (!isChatRoomUuid(conversationId)) return NextResponse.json({ error: "Invalid conversation ID" }, { status: 400 });
  const maintenance = humanChatMaintenanceResponse();
  if (maintenance) return maintenance;

  let body: unknown;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }

  const input = readHumanMessageInput(body);
  if (!input) return NextResponse.json({ error: "Invalid message" }, { status: 400 });
  const { content, messageId, attachmentIds } = input;

  const { data: participant, error: membershipError } = await supabase.rpc("human_chat_room_access", { p_room: conversationId });
  if (membershipError) return NextResponse.json({ error: "Could not verify room access" }, { status: 503 });
  if (!participant) return NextResponse.json({ error: "Not a participant" }, { status: 403 });
  const { data, error } = await createAdminClient().rpc("human_chat_send_with_attachments", {
    p_room: conversationId, p_actor: user.id, p_message: messageId ?? randomUUID(), p_content: content,
    p_accepted_rate_paise: null, p_customer: false, p_attachments: attachmentIds,
  });
  if (error) return NextResponse.json({ error: "Could not save message" }, { status: 503 });
  if (data?.error === "forbidden") return NextResponse.json({ error: "Not a participant" }, { status: 403 });
  if (!data?.message) return NextResponse.json({ error: data?.error === "attachments_unavailable"
    ? "An attachment expired or could not be saved. Remove it and add it again."
    : "Could not confirm this message" }, { status: 409 });
  return NextResponse.json({ message: data.message });
}
