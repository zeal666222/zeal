import "server-only";
import { createAdminClient } from "@zeal/database/server";
import { consultantPresenceCutoff } from "./consultant-presence";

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

export async function loadLiveHumanDirectory({ limit, offset, online, service }: {
  limit: number;
  offset: number;
  online: boolean;
  service?: string;
}) {
  const cutoff = consultantPresenceCutoff();
  let query = createAdminClient().from("Consultant")
    .select(`id, userId, status, isActive, isVerified, category, perMinuteRate, rating,
      sparkScore, specialties, languages, bio, totalConsultations,
      user:User!userId!inner(name, username, avatar, avatar_url, is_online, lastSeenAt, role)
      ${service ? ", tags:ConsultantService!inner(service:Service!inner(slug))" : ""}`, { count: "exact" })
    .eq("status", "VERIFIED")
    .eq("isActive", true)
    .eq("user.role", "CLIENT_ADMIN");
  if (service) query = query.eq("tags.service.slug", service);
  if (online) query = query.eq("user.is_online", true).gte("user.lastSeenAt", cutoff);

  const { data, count, error } = await query
    .order("sparkScore", { ascending: false, nullsFirst: false })
    .order("id")
    .range(offset, offset + limit - 1);
  if (error) {
    console.error("[live-human-directory] Cannot load consultants", { code: error.code });
    throw new Error("Directory temporarily unavailable.");
  }

  const consultants = ((data ?? []) as (PublicConsultant & { tags?: unknown })[]).map(({ user, tags: _tags, ...consultant }) => {
    const profile = Array.isArray(user) ? user[0] : user;
    return {
      ...consultant,
      name: profile?.name ?? profile?.username ?? null,
      username: profile?.username ?? null,
      avatar_url: profile?.avatar ?? profile?.avatar_url ?? null,
      is_online: profile?.role === "CLIENT_ADMIN" && profile.is_online === true &&
        Date.parse(profile.lastSeenAt ?? "") >= Date.parse(cutoff),
      service_slugs: null,
      isAI: false as const,
    };
  });

  return { consultants, total: count ?? consultants.length };
}
