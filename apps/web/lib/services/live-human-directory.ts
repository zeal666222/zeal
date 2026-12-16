import "server-only";
import { createAdminClient } from "@zeal/database/server";
import { consultantPresenceCutoff } from "./consultant-presence";
import {
  collectDirectoryPage, hasConsultantAuthAccount, hasFreshConsultantPresence, HUMAN_CONSULTANT_ROLE,
  isEligibleHumanConsultant,
} from "./human-directory-eligibility";

interface PublicUser {
  name: string | null;
  username: string | null;
  avatar: string | null;
  avatar_url: string | null;
  is_online: boolean | null;
  lastSeenAt: string | null;
  role: string | null;
}

interface PublicConsultant {
  id: string;
  userId: string;
  status: string;
  isActive: boolean;
  isVerified: boolean | null;
  category: string | null;
  perMinuteRate: number | null;
  rating: number | null;
  sparkScore: number | null;
  specialties: string[] | null;
  languages: string[] | null;
  bio: string | null;
  totalConsultations: number | null;
  user: PublicUser | PublicUser[] | null;
}

export async function loadLiveHumanDirectory({ limit, offset, online, service, category }: {
  limit: number;
  offset: number;
  online: boolean;
  service?: string;
  category?: string;
}) {
  const cutoff = consultantPresenceCutoff();
  const admin = createAdminClient();
  let query = admin.from("Consultant")
    .select(`id, userId, status, isActive, isVerified, category, perMinuteRate, rating,
      sparkScore, specialties, languages, bio, totalConsultations,
      user:User!userId!inner(name, username, avatar, avatar_url, is_online, lastSeenAt, role)
      ${service ? ", tags:ConsultantService!inner(service:Service!inner(slug))" : ""}`, { count: "exact" })
    .eq("status", "VERIFIED")
    .eq("isActive", true)
    .eq("user.role", HUMAN_CONSULTANT_ROLE);
  if (service) query = query.eq("tags.service.slug", service)
    .eq("tags.isActive", true).eq("tags.service.is_active", true);
  if (category) query = query.eq("category", category);
  if (online) query = query.eq("user.is_online", true).gte("user.lastSeenAt", cutoff);
  const ordered = query.order("sparkScore", { ascending: false, nullsFirst: false }).order("id");

  type Candidate = PublicConsultant & { tags?: unknown };
  const page = await collectDirectoryPage(async (start, size) => {
    const { data, count, error } = await ordered.range(start, start + size - 1);
    if (error) {
      console.error("[live-human-directory] Cannot load consultants", { code: error.code });
      throw new Error("Directory temporarily unavailable.");
    }
    return { rows: (data ?? []) as Candidate[], total: count };
  }, async (rows) => {
    const checks = await Promise.all(rows.map(async (row) => {
      const profile = Array.isArray(row.user) ? row.user[0] : row.user;
      return profile && isEligibleHumanConsultant(row.status, row.isActive, profile.role) &&
        (!online || hasFreshConsultantPresence(profile, cutoff)) && await hasConsultantAuthAccount(admin, row.userId);
    }));
    return rows.filter((_, index) => checks[index]);
  }, offset, limit);
  const consultants = page.consultants.map(({ user, tags: _tags, ...consultant }) => {
    const profile = Array.isArray(user) ? user[0] : user;
    return {
      ...consultant,
      name: profile?.name ?? profile?.username ?? null,
      username: profile?.username ?? null,
      avatar_url: profile?.avatar ?? profile?.avatar_url ?? null,
      is_online: profile ? hasFreshConsultantPresence(profile, cutoff) : false,
      service_slugs: null,
      isAI: false as const,
    };
  });

  return { consultants, total: page.total };
}
