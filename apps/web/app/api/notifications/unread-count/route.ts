import { NextResponse } from "next/server";
import { createServerClientFromCookies } from "@zeal/database/server";
import { withErrorHandler } from "@/lib/errors";
import { resolveEffectiveUser } from "@/lib/auth/impersonation-server";

export const dynamic = "force-dynamic";

export const GET = withErrorHandler(async () => {
  const supabase = await createServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ count: 0 });
  const callerRole = (user.app_metadata as { role?: string } | undefined)?.role ?? null;
  const identity = await resolveEffectiveUser(user.id, callerRole);
  if (identity.status === "unavailable") {
    return NextResponse.json({ error: "Impersonation service unavailable" }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
  }

  const { count } = await supabase
    .from("Notification")
    .select("*", { count: "exact", head: true })
    .eq("userId", identity.effectiveUserId)
    .eq("read", false);

  return NextResponse.json({ count: count ?? 0 }, {
    headers: { "Cache-Control": "private, no-store" },
  });
});
