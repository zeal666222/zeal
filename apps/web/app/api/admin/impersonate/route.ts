import { NextResponse } from "next/server";
import { requireAdminAPI, logAdminAction, hasAPIScope, type GuardSuccess } from "@/lib/auth/api-guard";
import { getSession } from "@/lib/auth/dal";
import { withErrorHandler, AppError, ErrorCode } from "@/lib/errors";
import { safeQueryOne } from "@/lib/infra/guards";
import { z } from "zod";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const BodySchema = z.object({
  targetUserId: z.string().min(1).optional(),
  targetId: z.string().min(1).optional(),
  targetType: z.enum(["user", "consultant", "ai"]).default("user"),
  reason: z.string().trim().min(5, "Reason must be at least 5 characters").max(300),
  ticketRef: z.string().trim().max(80).optional(),
  mode: z.enum(["readonly", "full"]).default("readonly"),
});

// AUDIT-17E: Server-authoritative impersonation session status (+ ?history=1).
export const GET = withErrorHandler(async (req: Request) => {
  const guard = await requireAdminAPI("SUPER_ADMIN");
  if (!guard.ok) return guard.response;
  const { admin, userId: adminId } = guard;

  const url = new URL(req.url);
  if (url.searchParams.get("history") === "1") {
    const { data: history, error: histErr } = await admin
      .from("ImpersonationSession")
      .select("id, admin_id, target_id, target_type, reason, ticket_ref, mode, status, created_at, expires_at, ended_at, termination_reason")
      .order("created_at", { ascending: false })
      .limit(25);
    if (histErr) {
      return NextResponse.json(
        { history: [] },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    }
    return NextResponse.json(
      { history: history ?? [] },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  }

  const { data: session, error } = await admin
    .from("ImpersonationSession")
    .select("id, target_id, target_type, reason, mode, status, created_at, expires_at")
    .eq("admin_id", adminId)
    .eq("status", "active")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error || !session) {
    return NextResponse.json(
      { active: false, session: null },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  }

  if (new Date(session.expires_at).getTime() <= Date.now()) {
    await admin
      .from("ImpersonationSession")
      .update({ status: "expired", ended_at: new Date().toISOString(), termination_reason: "expired" })
      .eq("id", session.id)
      .eq("admin_id", adminId);
    return NextResponse.json(
      { active: false, session: null },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  }

  return NextResponse.json(
    { active: true, session },
    { headers: { "Cache-Control": "private, no-store" } },
  );
});

export const POST = withErrorHandler(async (req: Request) => {
  const guard = await requireAdminAPI("SUPER_ADMIN");
  if (!guard.ok) return guard.response;
  // Impersonation is the highest-privilege action in the panel. An API key
  // without the dedicated scope cannot open a session as another identity,
  // even if it authenticates as a SUPER_ADMIN user record.
  if (!hasAPIScope(guard as GuardSuccess, "impersonate:session")) {
    throw new AppError("API key missing scope impersonate:session", 403, ErrorCode.AUTH_FORBIDDEN);
  }
  const session = await getSession();
  if (session.kind === "authenticated" && session.mfaRequired && session.aal !== "aal2") {
    throw new AppError("Two-factor verification required before starting impersonation.", 403, ErrorCode.AUTH_FORBIDDEN);
  }
  const { admin, userId: adminId } = guard;

  let body: unknown;
  try { body = await req.json(); } catch {
    throw new AppError("Invalid JSON", 400, ErrorCode.VALIDATION_INPUT);
  }

  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) {
    const msg = parsed.error.issues[0]?.message ?? "Invalid impersonation payload";
    throw new AppError(msg, 400, ErrorCode.VALIDATION_INPUT);
  }

  const { targetType, mode, reason, ticketRef } = parsed.data;
  const targetId = parsed.data.targetUserId ?? parsed.data.targetId;
  if (!targetId) throw new AppError("targetUserId or targetId is required", 400, ErrorCode.VALIDATION_INPUT);
  // AI consultants are keyed by a TEXT slug (`ai-astro-arjun`), not a User uuid;
  // only a user or human-consultant target has to be a uuid.
  if (targetType !== "ai" && !UUID_RE.test(targetId)) {
    throw new AppError("targetUserId/targetId must be a valid user id", 400, ErrorCode.VALIDATION_INPUT);
  }
  if (targetId === adminId && targetType !== "ai") {
    throw new AppError("Cannot impersonate yourself", 400, ErrorCode.AUTH_FORBIDDEN);
  }

  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

  if (targetType === "ai") {
    // AI consultants are rows of `AIConsultant` keyed by a TEXT slug and have no
    // `userId` — they are not User records, so there is no auth user to assume.
    const consultant = await safeQueryOne<{
      id: string; name: string; category: string; model: string | null; isPaid: boolean;
    }>(
      admin.from("AIConsultant").select("id, name, category, model, isPaid").eq("id", targetId).maybeSingle(),
      "impersonate.ai-consultant",
    );
    if (!consultant) throw new AppError("AI consultant not found", 404, ErrorCode.NOT_FOUND);

    await logAdminAction(admin, {
      adminId, action: "IMPERSONATE_AI_START", targetType: "ai_consultant", targetId,
      metadata: { startedAt: new Date().toISOString(), expiresAt, consultantName: consultant.name },
    });

    return NextResponse.json({
      success: true, targetType: "ai", targetId, targetUserId: consultant.id,
      targetName: consultant.name, targetEmail: null, expiresAt,
    });
  }

  const target = await safeQueryOne<{ id: string; email: string; name: string | null; username: string | null; role: string }>(
    admin.from("User").select("id, email, name, username, role").eq("id", targetId).maybeSingle(),
    "impersonate.user",
  );
  if (!target) throw new AppError("Target user not found", 404, ErrorCode.NOT_FOUND);
  if (target.role === "SUPER_ADMIN") {
    throw new AppError("Cannot impersonate another SUPER_ADMIN", 403, ErrorCode.AUTH_FORBIDDEN);
  }

  // Close any prior active session for this admin so two active sessions cannot coexist.
  await admin
    .from("ImpersonationSession")
    .update({
      status: "stopped",
      ended_at: new Date().toISOString(),
      termination_reason: "superseded",
    })
    .eq("admin_id", adminId)
    .eq("status", "active");

  const { data: created, error: insertErr } = await admin
    .from("ImpersonationSession")
    .insert({
      admin_id: adminId,
      target_id: targetId,
      target_type: targetType,
      reason,
      ticket_ref: ticketRef || null,
      mode,
      status: "active",
      expires_at: expiresAt,
    })
    .select("id")
    .maybeSingle();

  if (insertErr || !created?.id) {
    throw new AppError(
      insertErr?.message
        ? `Failed to persist impersonation session: ${insertErr.message}`
        : "Failed to persist impersonation session",
      500,
    );
  }
  const sessionId = created.id;

  await logAdminAction(admin, {
    adminId, action: targetType === "consultant" ? "IMPERSONATE_CONSULTANT_START" : "IMPERSONATE_START",
    targetType, targetId, metadata: { startedAt: new Date().toISOString(), expiresAt, reason, ticketRef: ticketRef || null, mode, sessionId, targetEmail: target.email },
  });

  return NextResponse.json({
    success: true, sessionId, mode, targetType, targetUserId: targetId, targetEmail: target.email,
    targetName: target.name ?? target.username, expiresAt,
  });
});

// SA-11: Audit-only termination event. Because ZEAL impersonation uses a
// client-held context (localStorage["zeal-impersonate"]) rather than a
// persistent server-side session row, DELETE records termination in
// AdminAuditLog without pretending to revoke a server session.
const StopSchema = z.object({
  targetId: z.string().min(1).max(200).optional(),
  targetType: z.enum(["user", "consultant", "ai"]).default("user"),
});

export const DELETE = withErrorHandler(async (req: Request) => {
  const guard = await requireAdminAPI("SUPER_ADMIN");
  if (!guard.ok) return guard.response;
  const { admin, userId: adminId } = guard;

  // P1: Remote per-ID session revocation for Super Admins.
  const url = new URL(req.url);
  const revokeSessionId = url.searchParams.get("sessionId")?.trim();
  if (revokeSessionId) {
    if (!UUID_RE.test(revokeSessionId)) {
      throw new AppError("Invalid sessionId", 400, ErrorCode.VALIDATION_INPUT);
    }
    const { error: revErr } = await admin
      .from("ImpersonationSession")
      .update({
        status: "revoked",
        ended_at: new Date().toISOString(),
        termination_reason: "remote_admin_revoke",
      })
      .eq("id", revokeSessionId)
      .eq("status", "active");
    if (revErr) {
      throw new AppError("Failed to revoke session", 500);
    }
    await logAdminAction(admin, {
      adminId,
      action: "IMPERSONATE_REVOKE",
      targetType: "impersonation_session",
      targetId: revokeSessionId,
      metadata: { revokedAt: new Date().toISOString() },
    });
    return NextResponse.json({ success: true, action: "IMPERSONATE_REVOKE", sessionId: revokeSessionId });
  }

  let body: unknown = {};
  try {
    const text = await req.text();
    if (text.trim()) body = JSON.parse(text);
  } catch {
    throw new AppError("Invalid JSON", 400, ErrorCode.VALIDATION_INPUT);
  }

  const parsed = StopSchema.safeParse(body);
  if (!parsed.success) {
    throw new AppError("Invalid stop payload", 400, ErrorCode.VALIDATION_INPUT);
  }

  const { targetType, targetId } = parsed.data;
  const action =
    targetType === "ai"
      ? "IMPERSONATE_AI_STOP"
      : targetType === "consultant"
        ? "IMPERSONATE_CONSULTANT_STOP"
        : "IMPERSONATE_STOP";

  try {
    await admin
      .from("ImpersonationSession")
      .update({
        status: "stopped",
        ended_at: new Date().toISOString(),
        termination_reason: "admin_stop",
      })
      .eq("admin_id", adminId)
      .eq("status", "active");
  } catch {
    // Non-fatal if migration 20261230000100_impersonation_sessions.sql is not yet applied.
  }

  await logAdminAction(admin, {
    adminId,
    action,
    targetType: targetType === "ai" ? "ai_consultant" : targetType,
    targetId: targetId ?? "unknown",
    metadata: { stoppedAt: new Date().toISOString() },
  });

  return NextResponse.json({ success: true, action });
});
