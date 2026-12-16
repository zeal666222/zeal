// apps/admin/app/api/consultant/chat/conversations/route.ts
import {NextResponse} from "next/server";
import {getSession} from "@zeal/database/session";
import {fetchConsultantConversations} from "@/lib/admin/chat/fetch-conversations";

export const dynamic = "force-dynamic";

export async function GET() {
  const { user, role, supabase } = await getSession();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (role !== "CLIENT_ADMIN") return NextResponse.json({ error: "Consultant access required" }, { status: 403 });

  try {
    const items = await fetchConsultantConversations(supabase);
    return NextResponse.json({ items });
  } catch {
    return NextResponse.json({ error: "Could not load conversations" }, { status: 503 });
  }
}
