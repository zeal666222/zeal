import {getUserId} from "@/lib/auth";
import { NextResponse } from "next/server";
import {createServerClientFromCookies} from "@zeal/database/server";
import {withErrorHandler, AppError, ErrorCode, HTTP_STATUS} from "@/lib/errors";
import { resolveEffectiveUser } from "@/lib/auth/impersonation-server";

export const dynamic = "force-dynamic";

export const GET = withErrorHandler(async (req: Request) => {
  const supabase = await createServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new AppError("Unauthorized", HTTP_STATUS.UNAUTHORIZED, ErrorCode.AUTH_UNAUTHORIZED);
  const callerRole = (user.app_metadata as { role?: string } | undefined)?.role ?? null;
  const identity = await resolveEffectiveUser(user.id, callerRole);
  if (identity.status === "unavailable") {
    return NextResponse.json(
      { error: "Impersonation service unavailable" },
      { status: 503, headers: { "Cache-Control": "private, no-store" } },
    );
  }
  const userId = identity.effectiveUserId;

  const url = new URL(req.url);
  const rawLimit = Number(url.searchParams.get("limit"));
  const rawOffset = Number(url.searchParams.get("offset"));
  const limit = Number.isFinite(rawLimit) && rawLimit > 0
    ? Math.min(Math.trunc(rawLimit), 200)
    : 50;
  const offset = Number.isFinite(rawOffset) && rawOffset >= 0
    ? Math.trunc(rawOffset)
    : 0;
  const type = url.searchParams.get("type");

  const { data: wallet } = await supabase
    .from("Wallet").select("id").eq("userId", userId).maybeSingle();

  if (!wallet) throw new AppError("Wallet not found", HTTP_STATUS.NOT_FOUND);

  let q = supabase
    .from("Transaction")
    .select("*", { count: "exact" })
    .eq("walletId", wallet.id)
    .order("createdAt", { ascending: false })
    .range(offset, offset + limit - 1);

  if (type) q = q.eq("type", type);

  const { data, count, error } = await q;
  if (error) throw new AppError(error.message, 500, "INTERNAL_SERVER_ERROR" as never);

  return NextResponse.json(
    { transactions: data ?? [], total: count ?? 0 },
    { headers: { "Cache-Control": "private, no-store" } },
  );
});
