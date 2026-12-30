import { NextResponse } from "next/server";
import { requireAdminAPI, logAdminAction } from "@/lib/auth/api-guard";
import { withErrorHandler, AppError, ErrorCode } from "@/lib/errors";
import { z } from "zod";

export const dynamic = "force-dynamic";

const CreateSchema = z.object({
  targetId: z.string().min(1).max(200),
  targetType: z.enum(["user", "consultant", "ai"]).default("user"),
  reason: z.string().trim().min(5, "Reason must be at least 5 characters").max(300),
  ticketRef: z.string().trim().max(80).optional(),
  mode: z.enum(["readonly", "full"]).default("readonly"),
});

const DecisionSchema = z.object({
  id: z.string().uuid(),
  decision: z.enum(["approved", "rejected"]),
});

export const GET = withErrorHandler(async () => {
  const guard = await requireAdminAPI("SUPER_ADMIN");
  if (!guard.ok) return guard.response;
  const { admin } = guard;

  const { data, error } = await admin
    .from("ImpersonationApproval")
    .select("id, requester_id, approver_id, target_id, target_type, reason, ticket_ref, mode, status, created_at, decided_at, expires_at")
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    return NextResponse.json({ approvals: [] }, { headers: { "Cache-Control": "private, no-store" } });
  }
  return NextResponse.json({ approvals: data ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
});

export const POST = withErrorHandler(async (req: Request) => {
  const guard = await requireAdminAPI("SUPER_ADMIN");
  if (!guard.ok) return guard.response;
  const { admin, userId: requesterId } = guard;

  let body: unknown;
  try { body = await req.json(); } catch {
    throw new AppError("Invalid JSON", 400, ErrorCode.VALIDATION_INPUT);
  }
  const parsed = CreateSchema.safeParse(body);
  if (!parsed.success) {
    throw new AppError("Invalid approval request", 400, ErrorCode.VALIDATION_INPUT);
  }

  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  const { targetId, targetType, reason, ticketRef, mode } = parsed.data;

  const { data, error } = await admin
    .from("ImpersonationApproval")
    .insert({
      requester_id: requesterId,
      target_id: targetId,
      target_type: targetType,
      reason,
      ticket_ref: ticketRef || null,
      mode,
      status: "pending",
      expires_at: expiresAt,
    })
    .select("id, status, expires_at")
    .single();

  if (error) throw new AppError("Failed to create approval request", 500);

  await logAdminAction(admin, {
    adminId: requesterId,
    action: "IMPERSONATE_APPROVAL_REQUESTED",
    targetType: "impersonation_approval",
    targetId: data.id,
    metadata: { targetId, targetType, mode, reason, ticketRef: ticketRef || null },
  });

  return NextResponse.json({ approval: data }, { status: 201 });
});

export const PATCH = withErrorHandler(async (req: Request) => {
  const guard = await requireAdminAPI("SUPER_ADMIN");
  if (!guard.ok) return guard.response;
  const { admin, userId: approverId } = guard;

  let body: unknown;
  try { body = await req.json(); } catch {
    throw new AppError("Invalid JSON", 400, ErrorCode.VALIDATION_INPUT);
  }
  const parsed = DecisionSchema.safeParse(body);
  if (!parsed.success) {
    throw new AppError("Invalid decision payload", 400, ErrorCode.VALIDATION_INPUT);
  }

  const { data: existing, error: fetchErr } = await admin
    .from("ImpersonationApproval")
    .select("id, requester_id, status, expires_at")
    .eq("id", parsed.data.id)
    .maybeSingle();

  if (fetchErr || !existing) {
    throw new AppError("Approval request not found", 404, ErrorCode.NOT_FOUND);
  }
  if (existing.requester_id === approverId) {
    throw new AppError("Requester cannot approve or reject their own request", 403, ErrorCode.AUTH_FORBIDDEN);
  }
  if (existing.status !== "pending") {
    throw new AppError("Approval request is no longer pending", 409, ErrorCode.VALIDATION_INPUT);
  }
  if (new Date(existing.expires_at).getTime() <= Date.now()) {
    await admin
      .from("ImpersonationApproval")
      .update({ status: "expired", decided_at: new Date().toISOString() })
      .eq("id", existing.id);
    throw new AppError("Approval request has expired", 410, ErrorCode.VALIDATION_INPUT);
  }

  const { error: updErr } = await admin
    .from("ImpersonationApproval")
    .update({
      approver_id: approverId,
      status: parsed.data.decision,
      decided_at: new Date().toISOString(),
    })
    .eq("id", existing.id)
    .eq("status", "pending");

  if (updErr) throw new AppError("Failed to record decision", 500);

  await logAdminAction(admin, {
    adminId: approverId,
    action: parsed.data.decision === "approved" ? "IMPERSONATE_APPROVAL_APPROVED" : "IMPERSONATE_APPROVAL_REJECTED",
    targetType: "impersonation_approval",
    targetId: existing.id,
    metadata: { requesterId: existing.requester_id, decision: parsed.data.decision },
  });

  return NextResponse.json({ success: true, id: existing.id, status: parsed.data.decision });
});
