import { NextResponse } from "next/server";
import { requireUserAPI } from "@/lib/auth/api-guard";
import { withErrorHandler } from "@/lib/errors";
import { safeQueryOne } from "@/lib/infra/guards";
import {
  hasConsultantAuthAccount, hasFreshConsultantPresence, HUMAN_CONSULTANT_ROLE, isEligibleHumanConsultant,
} from "./human-directory-eligibility";

export function consultantVisibilityHandler(directoryCheck: "in_public_directory" | "in_directory_mv") {
  return withErrorHandler(async () => {
    const guard = await requireUserAPI();
    if (!guard.ok) return guard.response;
    const { userId, admin } = guard;

    const [user, consultant] = await Promise.all([
      safeQueryOne<{ id: string; email: string; role: string; is_online: boolean; lastSeenAt: string | null }>(
        admin.from("User").select("id, email, role, is_online, lastSeenAt").eq("id", userId).maybeSingle(),
        "visibility.user",
      ),
      safeQueryOne<{
        id: string; status: string; isActive: boolean; isVerified: boolean;
        subdomainActive: boolean; subdomain: string | null; category: string;
        bio: string | null; perMinuteRate: number; specialties: string[] | null;
        languages: string[] | null; rating: number; sparkScore: number;
      }>(
        admin.from("Consultant")
          .select(`id, status, isActive, isVerified, subdomainActive, subdomain,
                   category, bio, perMinuteRate, specialties, languages, rating, sparkScore`)
          .eq("userId", userId)
          .maybeSingle(),
        "visibility.consultant",
      ),
    ]);

    if (!user) {
      return NextResponse.json({ success: false, error: "no_user_row" }, { status: 404 });
    }

    if (!consultant) {
      return NextResponse.json({
        success: false, error: "no_consultant_row",
        user: { role: user.role, is_online: user.is_online },
      });
    }

    const eligible = guard.role === HUMAN_CONSULTANT_ROLE &&
      isEligibleHumanConsultant(consultant.status, consultant.isActive, user.role);
    const [services, listed] = await Promise.all([
      admin.from("ConsultantService")
        .select("service_id, service:Service!inner(id)", { count: "exact", head: true })
        .eq("consultant_id", consultant.id)
        .eq("isActive", true)
        .eq("service.is_active", true),
      // Normal cookie and bearer sessions already verified the Auth identity.
      eligible && (!guard.isImpersonating || hasConsultantAuthAccount(admin, userId)),
    ]);
    if (services.error) console.error("[consultant-visibility] Service lookup failed", { code: services.error.code });
    const serviceCount = services.error ? null : services.count ?? null;
    const online = hasFreshConsultantPresence(user);

    const bioLength = (consultant.bio ?? "").length;
    const specCount = (consultant.specialties ?? []).length;
    const langCount = (consultant.languages ?? []).length;

    return NextResponse.json({
      success: true,
      user: { id: user.id, email: user.email, role: user.role, is_online: online, lastSeenAt: user.lastSeenAt },
      consultant: {
        id: consultant.id, status: consultant.status, isActive: consultant.isActive,
        isVerified: consultant.isVerified, subdomainActive: consultant.subdomainActive,
        subdomain: consultant.subdomain, category: consultant.category,
        bio_length: bioLength, perMinuteRate: consultant.perMinuteRate,
        specialties_count: specCount, languages_count: langCount,
        rating: consultant.rating, sparkScore: consultant.sparkScore,
      },
      checks: {
        role_is_client_admin: user.role === "CLIENT_ADMIN",
        consultant_verified: consultant.status === "VERIFIED",
        consultant_active: consultant.isActive,
        consultant_verified_flag: consultant.isVerified,
        [directoryCheck]: listed,
        ...(serviceCount === null ? {} : { has_services: serviceCount > 0 }),
        has_bio: bioLength >= 20, has_specialties: specCount > 0,
        has_subdomain: consultant.subdomain !== null,
      },
      service_count: serviceCount,
      ...(serviceCount === null ? { service_error: "service_status_unavailable" } : {}),
      can_accept_human_chat: listed && online,
      public_url: consultant.subdomain ? `https://${consultant.subdomain}.zealer.co.in` : null,
      profile_url: `/consultant/${consultant.id}`,
    });
  });
}
