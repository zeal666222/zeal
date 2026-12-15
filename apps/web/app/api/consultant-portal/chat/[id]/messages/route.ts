// apps/admin/app/api/consultant/chat/[id]/messages/route.ts
import {after, NextResponse} from "next/server";
import {createServerClientFromCookies, readVerifiedProfileRole} from "@zeal/database/server";
import {serverPublish} from "@/lib/realtime/server";

import { chatHistoryBoundary, chatHistorySlice, findOwnChatMessage, HUMAN_MESSAGE_FIELDS, isChatHistoryCursor, isChatRoomUuid, parseChatHistoryLimit, readChatHistoryPage, readHumanMessageInput } from "@/lib/chat/read-rpc";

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

  const { data, error } = await supabase.rpc("chat_read_history", {
    p_conversation_id: conversationId, p_limit: beforeId ? 200 : limit,
    ...(before ? { p_before: chatHistoryBoundary(before, beforeId) } : {}),
  });
  const page = error ? null : readChatHistoryPage(data);
  if (!page) return NextResponse.json({ error: "Failed to load messages" }, { status: 500 });
  if (!page.isParticipant) {
    return NextResponse.json({ error: "Not a participant" }, { status: 403 });
  }
  const slice = chatHistorySlice(page.messages, limit, before, beforeId);
  if (!slice) return NextResponse.json({ error: "History cursor cannot advance" }, { status: 409 });
  return NextResponse.json({
    hasMore: slice.hasMore,
    messages: slice.messages.map(({ id, conversationId, senderId, content, type, createdAt }) => ({
      id, conversationId, senderId, content, type, createdAt,
    })),
  });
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

  let body: unknown;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }

  const input = readHumanMessageInput(body);
  if (!input) return NextResponse.json({ error: "Invalid message" }, { status: 400 });
  const { content, messageId } = input;

  const { data: participant, error: membershipError } = await supabase
    .from("ConversationParticipant")
    .select("userId")
    .eq("conversationId", conversationId)
    .eq("userId", user.id)
    .maybeSingle();
  if (membershipError) return NextResponse.json({ error: "Could not verify room access" }, { status: 503 });
  if (!participant) return NextResponse.json({ error: "Not a participant" }, { status: 403 });
  if (messageId) {
    const existing = await findOwnChatMessage(supabase, conversationId, user.id, messageId);
    if (existing.error) return NextResponse.json({ error: "Could not verify message status" }, { status: 503 });
    if (existing.data) return existing.data.content === content
      ? NextResponse.json({ message: existing.data })
      : NextResponse.json({ error: "Message ID already used" }, { status: 409 });
  }

  const { data: message, error } = await supabase
    .from("Message")
    .insert({ ...(messageId ? { id: messageId } : {}), conversationId, senderId: user.id, content, type: "text" })
    .select(HUMAN_MESSAGE_FIELDS)
    .single();

  if (error?.code === "23505" && messageId) {
    const existing = await findOwnChatMessage(supabase, conversationId, user.id, messageId);
    if (existing.data?.content === content) return NextResponse.json({ message: existing.data });
    return NextResponse.json({ error: "Could not confirm this message" }, { status: 409 });
  }
  if (error) return NextResponse.json({ error: "Could not save message" }, { status: 503 });

  after(async () => {
    await serverPublish(`room:${conversationId.toLowerCase()}:messages`, "INSERT", { type: "INSERT", record: message });
  });
  return NextResponse.json({ message });
}
