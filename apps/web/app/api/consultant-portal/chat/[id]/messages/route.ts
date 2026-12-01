// apps/admin/app/api/consultant/chat/[id]/messages/route.ts
import {NextResponse} from "next/server";
import {createServerClientFromCookies} from "@zeal/database/server";

import { isChatRoomUuid, parseChatHistoryLimit, readChatHistoryPage } from "@/lib/chat/read-rpc";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: conversationId } = await params;
  const url = new URL(req.url);
  const limit = parseChatHistoryLimit(url.searchParams.get("limit"));

  const supabase = await createServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (!isChatRoomUuid(conversationId) || limit === null) {
    return NextResponse.json({ error: "Invalid history parameters" }, { status: 400 });
  }

  const { data, error } = await supabase.rpc("chat_read_history", {
    p_conversation_id: conversationId, p_limit: limit,
  });
  const page = error ? null : readChatHistoryPage(data);
  if (!page) return NextResponse.json({ error: "Failed to load messages" }, { status: 500 });
  if (!page.isParticipant) {
    return NextResponse.json({ error: "Not a participant" }, { status: 403 });
  }
  return NextResponse.json({
    messages: page.messages.map(({ id, conversationId, senderId, content, type, createdAt }) => ({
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

  let body: { content?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }

  const content = (body.content || "").trim();
  if (!content) return NextResponse.json({ error: "Empty content" }, { status: 400 });
  if (content.length > 4000) return NextResponse.json({ error: "Too long" }, { status: 400 });

  const { data: participant } = await supabase
    .from("ConversationParticipant")
    .select("userId")
    .eq("conversationId", conversationId)
    .eq("userId", user.id)
    .maybeSingle();
  if (!participant) return NextResponse.json({ error: "Not a participant" }, { status: 403 });

  const { data: message, error } = await supabase
    .from("Message")
    .insert({ conversationId, senderId: user.id, content, type: "text" })
    .select("id, conversationId, senderId, content, type, createdAt")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ message });
}
