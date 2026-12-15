import { NextResponse } from "next/server";
import { createAdminClient, createServerClientFromCookies } from "@zeal/database/server";
import { billingLimiter, checkRateLimit } from "@/lib/rate-limit";
import { isChatRoomUuid } from "@/lib/chat/read-rpc";
import { humanChatMaintenanceResponse } from "@/lib/chat/maintenance";
import { z } from "zod";

const bodySchema = z.object({ sessionId: z.string().uuid(), action: z.enum(["heartbeat", "pause", "resume", "end"]) });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const maintenance = humanChatMaintenanceResponse();
  if (maintenance) return maintenance;
  const input = bodySchema.safeParse(await req.json().catch(() => null));
  if (!isChatRoomUuid(id) || !input.success) return NextResponse.json({ error: "Invalid billing request" }, { status: 400 });
  const limit = await checkRateLimit(billingLimiter, `human-chat:${user.id}`);
  if (!limit.ok) return NextResponse.json({ error: "Please wait before retrying billing" }, { status: 429, headers: limit.headers });
  const { data, error } = await createAdminClient().rpc("human_chat_paid_control", {
    p_room: id, p_actor: user.id, p_session: input.data.sessionId, p_action: input.data.action,
  });
  if (error || !data) return NextResponse.json({ error: "Billing is temporarily unavailable" }, { status: 503 });
  if (data.error === "forbidden") return NextResponse.json({ error: "Billing session unavailable" }, { status: 404 });
  return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
}
