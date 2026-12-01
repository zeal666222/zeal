import { NextResponse } from "next/server";
import { createAdminClient, createServerClientFromCookies } from "@zeal/database/server";
import { decideBooking } from "@/lib/booking/decision";
import { isHumanConversationId } from "@/lib/chat/conversation-id";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isHumanConversationId(id)) return NextResponse.json({ error: "Invalid booking ID" }, { status: 400 });
  return decideBooking(createAdminClient(), { id, actorId: user.id, action: "CANCEL" });
}
