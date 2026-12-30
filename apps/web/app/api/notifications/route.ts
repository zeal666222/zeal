import { NextResponse } from "next/server";
import { createServerClientFromCookies } from "@zeal/database/server";
import { withErrorHandler, AppError, ErrorCode } from "@/lib/errors";
import { resolveEffectiveUser, isReadOnlyMutationBlocked } from "@/lib/auth/impersonation-server";

export const dynamic = "force-dynamic";

export const GET = withErrorHandler(async (req: Request) => {
  const supabase = await createServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new AppError("Unauthorized", 401, ErrorCode.AUTH_UNAUTHORIZED);
  const callerRole = (user.app_metadata as { role?: string } | undefined)?.role ?? null;
  const identity = await resolveEffectiveUser(user.id, callerRole);
  if (identity.status === "unavailable") {
    return NextResponse.json({ error: "Impersonation service unavailable" }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
  }
  const userId = identity.effectiveUserId;

  const url = new URL(req.url);
  const limit = parseInt(url.searchParams.get("limit") || "50");

  const { data, error } = await supabase
    .from("Notification")
    .select("*")
    .eq("userId", userId)
    .order("createdAt", { ascending: false })
    .limit(limit);

  if (error) throw new AppError(error.message, 500, ErrorCode.INTERNAL_SERVER);

  const { count } = await supabase
    .from("Notification")
    .select("*", { count: "exact", head: true })
    .eq("userId", userId)
    .eq("read", false);

  return NextResponse.json(
    { items: data || [], total: data?.length || 0, unreadCount: count || 0 },
    { headers: { "Cache-Control": "private, no-store" } },
  );
});

export const PUT = withErrorHandler(async () => {
  const supabase = await createServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new AppError("Unauthorized", 401, ErrorCode.AUTH_UNAUTHORIZED);
  const callerRole = (user.app_metadata as { role?: string } | undefined)?.role ?? null;
  const identity = await resolveEffectiveUser(user.id, callerRole);
  if (identity.status === "unavailable") {
    return NextResponse.json({ error: "Impersonation service unavailable" }, { status: 503 });
  }
  if (isReadOnlyMutationBlocked(identity, "PUT")) {
    return NextResponse.json(
      { error: "Read-only impersonation cannot modify data", code: "IMPERSONATION_READ_ONLY" },
      { status: 403 },
    );
  }
  const { error } = await supabase
    .from("Notification")
    .update({ read: true })
    .eq("userId", identity.effectiveUserId)
    .eq("read", false);
  if (error) throw new AppError(error.message, 500, ErrorCode.INTERNAL_SERVER);
  return NextResponse.json({ success: true });
});
