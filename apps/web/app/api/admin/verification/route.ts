import { NextResponse } from "next/server";
import { requireAdminAPI, logAdminAction } from "@/lib/auth/api-guard";
import { withErrorHandler, AppError, ErrorCode } from "@/lib/errors";
import { safeQuery, isMissingFunctionError } from "@/lib/infra/guards";
import { sendAdminBus } from "@/lib/realtime/admin-bus";

export const dynamic = "force-dynamic";

export const GET = withErrorHandler(async () => {
  const guard = await requireAdminAPI("ADMIN");
  if (!guard.ok) return guard.response;
  const { admin } = guard;

  const consultants = await safeQuery<Array<{ userId: string }>>(
    admin.from("Consultant")
      .select(`id, "userId", category, specialties, languages, bio, "perMinuteRate", status, "createdAt", "verificationDocs", "yearsOfExperience", "areasOfExpertise", "introVideoUrl",
        user:User!userId(id, name, email, username, avatar)`)
      .eq("status", "PENDING")
      .order("createdAt", { ascending: true }),
    "admin.verification.pending",
  );

  if (!consultants?.length) return NextResponse.json({ consultants: [] });
  const { data: details, error } = await admin.from("ConsultantApplicationDetails")
    .select("userId, details").in("userId", consultants.map(row => row.userId));
  if (error) throw new AppError("Application details are temporarily unavailable.", 503, ErrorCode.INTERNAL_DATABASE);
  const byUser = new Map(details?.map((row: { userId: string; details: unknown }) => [row.userId, row.details]));
  return NextResponse.json({
    consultants: consultants.map(row => ({ ...row, application: byUser.get(row.userId) ?? null })),
  }, { headers: { "Cache-Control": "private, no-store" } });
});

export const POST = withErrorHandler(async (req: Request) => {
  const guard = await requireAdminAPI("ADMIN");
  if (!guard.ok) return guard.response;
  const { admin, userId: adminId } = guard;

  let body: { consultantId?: string; action?: string; reason?: string };
  try { body = await req.json(); } catch {
    throw new AppError("Invalid JSON", 400, ErrorCode.VALIDATION_INPUT);
  }

  const { consultantId, action, reason } = body;
  if (!consultantId || !action || !["APPROVE", "REJECT"].includes(action)) {
    throw new AppError("Missing consultantId or invalid action", 400, ErrorCode.VALIDATION_INPUT);
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(consultantId)) {
    throw new AppError("Missing consultantId or invalid action", 400, ErrorCode.VALIDATION_INPUT);
  }

  const { data, error } = await admin.rpc("verify_consultant", {
    p_consultant_id: consultantId, p_admin_id: adminId, p_action: action, p_reason: reason ?? null,
  });
  if (isMissingFunctionError(error)) {
    throw new AppError("Consultant review is temporarily unavailable", 503, ErrorCode.INTERNAL_DATABASE);
  }
  if (data?.error === "not_pending") {
    throw new AppError("This consultant is no longer awaiting review", 409, ErrorCode.VALIDATION_INPUT);
  }
  if (data?.error === "forbidden") {
    throw new AppError("Forbidden", 403, ErrorCode.AUTH_FORBIDDEN);
  }
  if (error || data?.success !== true) {
    throw new AppError("Consultant review failed", 500, ErrorCode.INTERNAL_DATABASE);
  }

  await logAdminAction(admin, {
    adminId, action: action === "APPROVE" ? "CONSULTANT_APPROVE" : "CONSULTANT_REJECT",
    targetType: "consultant", targetId: consultantId, metadata: { reason },
  });

  void sendAdminBus({
    kind: action === "APPROVE" ? "consultant_verified" : "consultant_rejected",
    label: `Consultant ${consultantId.slice(0, 8)} ${action === "APPROVE" ? "approved" : "rejected"}`,
    actor: adminId,
    meta: { consultantId, reason: reason ?? null },
  });

  return NextResponse.json({ success: true, action });
});
