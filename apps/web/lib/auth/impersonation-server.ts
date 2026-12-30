// ═══════════════════════════════════════════════════════════════════════════════
// AUDIT-17 Phase 4.3: Server-Side Impersonation Identity Resolver
//
// Authority rules:
// - Caller MUST first authenticate the original administrator via server session.
// - Never trusts client-supplied target user IDs or localStorage.
// - Reads exclusively from public."ImpersonationSession" via service_role.
// - Distinguishes active, none, expired, revoked, and unavailable states.
// ═══════════════════════════════════════════════════════════════════════════════

import { createAdminClient } from "@zeal/database/server";

export const IMPERSONATION_IDLE_TIMEOUT_MS = 10 * 60 * 1000; // 10 minutes idle timeout

export type ResolvedImpersonation =
  | { active: false; status: "none" | "expired" | "revoked" | "unavailable" }
  | {
      active: true;
      status: "active";
      sessionId: string;
      adminId: string;
      targetId: string;
      targetType: "user" | "consultant" | "ai";
      mode: "readonly" | "full";
      reason: string;
      expiresAt: string;
    };

export async function resolveActiveImpersonation(
  authenticatedAdminId: string,
): Promise<ResolvedImpersonation> {
  if (!authenticatedAdminId) return { active: false, status: "none" };

  try {
    const admin = createAdminClient();
    const { data: session, error } = await admin
      .from("ImpersonationSession")
      .select("id, admin_id, target_id, target_type, reason, mode, status, expires_at, last_activity_at")
      .eq("admin_id", authenticatedAdminId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) return { active: false, status: "unavailable" };
    if (!session) return { active: false, status: "none" };
    if (session.status === "revoked" || session.status === "stopped") {
      return { active: false, status: "revoked" };
    }
    if (session.status === "expired") {
      return { active: false, status: "expired" };
    }

    if (new Date(session.expires_at).getTime() <= Date.now()) {
      await admin
        .from("ImpersonationSession")
        .update({
          status: "expired",
          ended_at: new Date().toISOString(),
          termination_reason: "expired",
        })
        .eq("id", session.id)
        .eq("admin_id", authenticatedAdminId);
      return { active: false, status: "expired" };
    }

    const lastActivityMs = session.last_activity_at
      ? new Date(session.last_activity_at).getTime()
      : Date.now();
    if (Date.now() - lastActivityMs > IMPERSONATION_IDLE_TIMEOUT_MS) {
      await admin
        .from("ImpersonationSession")
        .update({
          status: "expired",
          ended_at: new Date().toISOString(),
          termination_reason: "idle_timeout",
        })
        .eq("id", session.id)
        .eq("admin_id", authenticatedAdminId);
      return { active: false, status: "expired" };
    }

    // Best-effort heartbeat update to keep active sessions alive until hard expiry.
    void admin
      .from("ImpersonationSession")
      .update({ last_activity_at: new Date().toISOString() })
      .eq("id", session.id)
      .eq("admin_id", authenticatedAdminId);

    return {
      active: true,
      status: "active",
      sessionId: session.id,
      adminId: session.admin_id,
      targetId: session.target_id,
      targetType: session.target_type as "user" | "consultant" | "ai",
      mode: session.mode === "full" ? "full" : "readonly",
      reason: session.reason,
      expiresAt: session.expires_at,
    };
  } catch {
    return { active: false, status: "unavailable" };
  }
}

export interface EffectiveIdentity {
  effectiveUserId: string;
  impersonating: boolean;
  adminId: string | null;
  sessionId?: string;
  targetType?: "user" | "consultant" | "ai";
  mode?: "readonly" | "full";
  status: "active" | "none" | "expired" | "revoked" | "unavailable";
}

/**
 * Returns true when a read-only impersonation session attempts a state-changing HTTP method.
 */
export function isReadOnlyMutationBlocked(
  identity: Pick<EffectiveIdentity, "impersonating" | "mode">,
  method: string,
): boolean {
  if (!identity.impersonating || identity.mode !== "readonly") return false;
  const upper = method.toUpperCase();
  return upper === "POST" || upper === "PUT" || upper === "PATCH" || upper === "DELETE";
}

/**
 * Centralized 1-line helper for impersonation-enabled user/consultant routes.
 * - Normal users/consultants incur ZERO database queries.
 * - Only an authenticated SUPER_ADMIN can resolve an active server-side session.
 * - Fails closed to the caller's own identity on none/expired/revoked/unavailable.
 */
export async function resolveEffectiveUser(
  authenticatedUserId: string,
  authenticatedRole?: string | null,
): Promise<EffectiveIdentity> {
  if (!authenticatedUserId || authenticatedRole !== "SUPER_ADMIN") {
    return {
      effectiveUserId: authenticatedUserId,
      impersonating: false,
      adminId: null,
      status: "none",
    };
  }

  const resolved = await resolveActiveImpersonation(authenticatedUserId);
  if (!resolved.active) {
    return {
      effectiveUserId: authenticatedUserId,
      impersonating: false,
      adminId: null,
      status: resolved.status,
    };
  }

  return {
    effectiveUserId: resolved.targetId,
    impersonating: true,
    adminId: authenticatedUserId,
    sessionId: resolved.sessionId,
    targetType: resolved.targetType,
    mode: resolved.mode,
    status: "active",
  };
}
