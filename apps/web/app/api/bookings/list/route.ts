import { NextResponse } from "next/server";
import { createServerClientFromCookies } from "@zeal/database/server";
import { resolveEffectiveUser } from "@/lib/auth/impersonation-server";

export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = await createServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const callerRole = (user.app_metadata as { role?: string } | undefined)?.role ?? null;
  const identity = await resolveEffectiveUser(user.id, callerRole);
  if (identity.status === "unavailable") {
    return NextResponse.json({ error: "Impersonation service unavailable" }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
  }

  const { data, error } = await supabase
    .from("Booking")
    .select(`
      id, "scheduledAt", "durationMinutes", status, amount,
      consultant:Consultant!consultantId(
        user:User!userId(name, username, avatar)
      )
    `)
    .eq("userId", identity.effectiveUserId)
    .order("scheduledAt", { ascending: false })
    .limit(50);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ bookings: data ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
}
