// apps/web/app/api/chat/[id]/read/route.ts
// POST → marks the conversation as read for the current user
// GET  → returns every participant's lastReadAt (drives "Seen" receipts)
import { NextResponse } from "next/server";
import {createServerClientFromCookies} from "@zeal/database/server";
import { isAiConversationId } from "@/lib/chat/worker";
import { isChatHistoryCursor, isChatRoomUuid } from "@/lib/chat/read-rpc";
import { messageTime } from "@/lib/chat/human-messages";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: conversationId } = await params;

  if (isAiConversationId(conversationId)) {
    return NextResponse.json({ participants: [] });
  }

  const supabase = await createServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isChatRoomUuid(conversationId)) return NextResponse.json({ error: "Invalid conversation ID" }, { status: 400 });
  const membership = await supabase.rpc("user_is_in_conversation", { p_conversation_id: conversationId });
  if (membership.error) return NextResponse.json({ error: "Could not check room access" }, { status: 503 });
  if (membership.data !== true) return NextResponse.json({ error: "Not a participant" }, { status: 403 });

  const { data, error } = await supabase
    .from("ConversationParticipant")
    .select("userId, lastReadAt")
    .eq("conversationId", conversationId);

  if (error) {
    return NextResponse.json({ error: "Could not load read status" }, { status: 503 });
  }
  return NextResponse.json({ participants: data ?? [] });
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: conversationId } = await params;

  // AI rooms live in the worker's D1 and have exactly one human participant, so
  // there is no unread state to record — and the Supabase update below would
  // fail on the uuid cast alone.
  if (isAiConversationId(conversationId)) {
    return NextResponse.json({ success: true });
  }

  const supabase = await createServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isChatRoomUuid(conversationId)) return NextResponse.json({ error: "Invalid conversation ID" }, { status: 400 });
  let readAt = new Date().toISOString();
  if (req.body) {
    const body = await req.json().catch(() => null) as { readAt?: unknown } | null;
    if (typeof body?.readAt !== "string" || !isChatHistoryCursor(body.readAt) || Date.parse(body.readAt) > Date.now()) {
      return NextResponse.json({ error: "Invalid read timestamp" }, { status: 400 });
    }
    readAt = body.readAt;
  }

  const { error, count } = await supabase
    .from("ConversationParticipant")
    .update({ lastReadAt: readAt }, { count: "exact" })
    .eq("conversationId", conversationId)
    .eq("userId", user.id)
    .or(`lastReadAt.is.null,lastReadAt.lt.${readAt}`);

  if (error) {
    return NextResponse.json({ error: "Could not save read status" }, { status: 503 });
  }
  if (!count) {
    const current = await supabase.from("ConversationParticipant").select("lastReadAt")
      .eq("conversationId", conversationId).eq("userId", user.id).maybeSingle();
    if (current.error) return NextResponse.json({ error: "Could not verify read status" }, { status: 503 });
    if (!current.data) return NextResponse.json({ error: "Not a participant" }, { status: 403 });
    if (!current.data.lastReadAt || messageTime(current.data.lastReadAt) < messageTime(readAt)) {
      return NextResponse.json({ error: "Read status was not saved" }, { status: 503 });
    }
  }
  return NextResponse.json({ success: true });
}
