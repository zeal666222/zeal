import { NextResponse } from "next/server";
import { requireUserAPI } from "@/lib/auth/api-guard";
import { createAdminClient } from "@zeal/database/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const guard = await requireUserAPI();
  if (!guard.ok) return guard.response;
  const admin = createAdminClient();

  const { data: consultant } = await admin
    .from("Consultant")
    .select("id")
    .eq("userId", guard.userId)
    .maybeSingle();

  if (!consultant?.id) {
    return NextResponse.json({ views7d: 0, views30d: 0 });
  }

  const since7d = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const since30d = new Date(Date.now() - 30 * 86_400_000).toISOString();

  const [last7d, last30d] = await Promise.all([
    admin
      .from("ProfileViewEvent")
      .select("id", { count: "exact", head: true })
      .eq("consultantId", consultant.id)
      .gte("viewedAt", since7d),
    admin
      .from("ProfileViewEvent")
      .select("id", { count: "exact", head: true })
      .eq("consultantId", consultant.id)
      .gte("viewedAt", since30d),
  ]);

  if (last7d.error || last30d.error) {
    return NextResponse.json({ views7d: 0, views30d: 0, migrationPending: true });
  }

  return NextResponse.json({
    views7d: last7d.count ?? 0,
    views30d: last30d.count ?? 0,
  });
}
