import { NextResponse } from "next/server";
import { createServerClientFromCookies } from "@zeal/database/server";
import { isAiConversationId } from "@/lib/chat/conversation-id";
import { isChatRoomUuid } from "@/lib/chat/read-rpc";
import { humanChatMaintenanceResponse } from "@/lib/chat/maintenance";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (isAiConversationId(id)) return NextResponse.json({ participants: [] });

  const supabase = await createServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isChatRoomUuid(id)) return NextResponse.json({ error: "Invalid conversation ID" }, { status: 400 });

  const { data, error } = await supabase.rpc("human_chat_read_state", { p_room: id });
  if (error) return NextResponse.json({ error: "Could not load read status" }, { status: 503 });
  if (!Array.isArray(data)) return NextResponse.json({ error: "Not a participant" }, { status: 403 });
  return NextResponse.json({ participants: data });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (isAiConversationId(id)) return NextResponse.json({ success: true });

  const supabase = await createServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isChatRoomUuid(id)) return NextResponse.json({ error: "Invalid conversation ID" }, { status: 400 });

  const maintenance = humanChatMaintenanceResponse();
  if (maintenance) return maintenance;
  const body = await req.json().catch(() => null) as { messageId?: unknown } | null;
  if (typeof body?.messageId !== "string" || !isChatRoomUuid(body.messageId)) {
    return NextResponse.json({ error: "Invalid read cursor" }, { status: 400 });
  }
  const { data, error } = await supabase.rpc("human_chat_mark_read", { p_room: id, p_message: body.messageId });
  if (error) return NextResponse.json({ error: "Could not save read status" }, { status: 503 });
  if (data !== true) return NextResponse.json({ error: "Read cursor is unavailable" }, { status: 403 });
  return NextResponse.json({ success: true });
}
