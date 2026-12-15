import { NextResponse } from "next/server";
import { requireUserAPI } from "@/lib/auth/api-guard";
import { withErrorHandler, AppError, ErrorCode } from "@/lib/errors";
import { safeQueryOne } from "@/lib/infra/guards";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const POST = withErrorHandler(async () => {
  const guard = await requireUserAPI();
  if (!guard.ok) return guard.response;
  const { userId, admin, role, isImpersonatingAI } = guard;
  if (role !== "CLIENT_ADMIN" || isImpersonatingAI) {
    throw new AppError("Consultant access required.", 403, ErrorCode.AUTH_FORBIDDEN);
  }

  const consultant = await safeQueryOne<{ id: string }>(
    admin.from("Consultant").select("id").eq("userId", userId)
      .eq("status", "VERIFIED").eq("isActive", true).maybeSingle(),
    "heartbeat.consultant",
  );
  if (!consultant) return NextResponse.json({ ok: true, is_online: false });

  const at = new Date().toISOString();
  const row = await safeQueryOne<{ id: string }>(
    admin.from("User")
      .update({ lastSeenAt: at })
      .eq("id", userId).eq("is_online", true).select("id").maybeSingle(),
    "heartbeat.update",
  );

  return NextResponse.json({ ok: true, at, is_online: Boolean(row) });
});

export const GET = withErrorHandler(async () => {
  const guard = await requireUserAPI();
  if (!guard.ok) return guard.response;
  const { userId, admin } = guard;

  const row = await safeQueryOne<{ lastSeenAt: string | null; is_online: boolean }>(
    admin.from("User").select("lastSeenAt, is_online").eq("id", userId).maybeSingle(),
    "heartbeat.read",
  );

  return NextResponse.json({ ok: true, ...(row ?? {}) });
});
