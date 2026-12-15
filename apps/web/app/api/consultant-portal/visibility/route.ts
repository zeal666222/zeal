import { NextResponse } from "next/server";
import { requireUserAPI } from "@/lib/auth/api-guard";
import { withErrorHandler } from "@/lib/errors";
import { safeQueryOne } from "@/lib/infra/guards";
import { consultantPresenceCutoff } from "@/lib/services/consultant-presence";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const GET = withErrorHandler(async () => {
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

  const services = await admin.from("ConsultantService")
    .select("service_id", { count: "exact", head: true })
    .eq("consultant_id", consultant.id);
  const serviceCount = services.error ? null : services.count ?? 0;
  const listed = guard.role === "CLIENT_ADMIN" && consultant.status === "VERIFIED" && consultant.isActive === true;
  const online = user.is_online === true &&
    Date.parse(user.lastSeenAt ?? "") >= Date.parse(consultantPresenceCutoff());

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
      in_public_directory: listed,
      ...(serviceCount === null ? {} : { has_services: serviceCount > 0 }),
      has_bio: bioLength >= 20, has_specialties: specCount > 0,
      has_subdomain: consultant.subdomain !== null,
    },
    service_count: serviceCount,
    can_accept_human_chat: listed && guard.role === "CLIENT_ADMIN" && online,
    public_url: consultant.subdomain ? `https://${consultant.subdomain}.zealer.co.in` : null,
    profile_url: `/consultant/${consultant.id}`,
  });
});
