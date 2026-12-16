"use server";
// ═══════════════════════════════════════════════════════════════════════════════
// Admin actions — canonical tables only
// ═══════════════════════════════════════════════════════════════════════════════
import { requireAdminAPI, logAdminAction } from "@/lib/auth/api-guard";

export async function getAdminMetrics() {
  try {
    const guard = await requireAdminAPI("SUPPORT");
    if (!guard.ok) return {userCount: 0, pendingAppsCount: 0, applications: [], auditLogs: [], error: "Forbidden access"};
    const { admin: supabase } = guard;

    const [usersRes, pendingRes, appsRes, auditRes] = await Promise.all([
      supabase.from("User").select("*", {count: "exact", head: true}),
      supabase.from("Consultant").select("id", {count: "exact", head: true}).eq("status", "PENDING"),
      supabase.from("Consultant")
        .select(`id, category, status, bio, "createdAt", user:User!userId(id, name, email, avatar)`)
        .order("createdAt", {ascending: false}).limit(100),
      supabase.from("AdminAuditLog").select("*").order("createdAt", {ascending: false}).limit(20),
    ]);

    return {
      userCount: usersRes.count ?? 0,
      pendingAppsCount: pendingRes.count ?? 0,
      applications: appsRes.data ?? [],
      auditLogs: auditRes.data ?? [],
      error: null,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load metrics.";
    return {userCount: 0, pendingAppsCount: 0, applications: [], auditLogs: [], error: message};
  }
}

export async function processApplicationAction(consultantId: string, approve: boolean) {
  return reviewConsultantApplication(consultantId, approve);
}

export async function reviewConsultantApplication(consultantId: string, approve: boolean) {
  const guard = await requireAdminAPI("ADMIN");
  if (!guard.ok) return { success: false, error: "Forbidden access" };
  const { admin, userId } = guard;
  const { data, error } = await admin.rpc("verify_consultant", {
    p_consultant_id: consultantId, p_admin_id: userId, p_action: approve ? "APPROVE" : "REJECT", p_reason: null,
  });
  if (data?.error === "not_pending") return { success: false, error: "This application is no longer awaiting review" };
  if (error || data?.success !== true) return { success: false, error: "Consultant review failed" };

  await logAdminAction(admin, {
    adminId: userId, action: approve ? "CONSULTANT_APPROVE" : "CONSULTANT_REJECT",
    targetType: "consultant", targetId: consultantId,
  });
  return { success: true };
}
