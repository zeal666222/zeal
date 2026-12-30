import { NextResponse } from "next/server";
import { createAdminClient, createServerClientFromCookies } from "@zeal/database/server";

export const dynamic = "force-dynamic";

/**
 * P2 User-visible support access indicator.
 * Returns privacy-safe support-access history for the signed-in user ONLY.
 * Never exposes internal admin IDs, emails, or credentials.
 */
export async function GET() {
  const supabase = await createServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("ImpersonationSession")
    .select("id, mode, reason, status, created_at, expires_at, ended_at")
    .eq("target_id", user.id)
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) {
    return NextResponse.json(
      { active: false, sessions: [] },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  }

  const sessions = data ?? [];
  const active = sessions.some(
    (s: { status: string; expires_at: string }) =>
      s.status === "active" && new Date(s.expires_at).getTime() > Date.now(),
  );

  return NextResponse.json(
    { active, sessions },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
