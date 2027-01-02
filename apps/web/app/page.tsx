// ZEAL_PHASE1_V1
import { createAdminClient } from "@zeal/database/server";
import { normalizeMediaUrl } from "@/lib/storage";
import { hasFreshConsultantPresence } from "@/lib/services/human-directory-eligibility";
import { consultantPresenceCutoff } from "@/lib/services/consultant-presence";
import { HomeClient } from "./HomeClient";
import { HomeFooter } from "./HomeFooter";

export const revalidate = 60;

function warnOnQueryError(source: string, error: { code?: string } | null) {
  if (error) console.warn(`[home] ${source} query failed`, { code: error.code });
}

async function fetchHomeData() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || !process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    return {
      aiConsultants: [],
      experts: [],
      posts: [],
      refreshPosts: false,
      stats: { traditions: 0, consultants: 0, aiConsultants: 0 },
    };
  }

  const admin = createAdminClient();

  const expertRows = (withCount: boolean) => admin
    .from("Consultant")
    .select(`
      id, category, rating, "sparkScore", "perMinuteRate", specialties,
      languages, "totalConsultations",
      user:User!userId(id, name, username, avatar, is_online, lastSeenAt)
    `, withCount ? { count: "exact" } : undefined)
    .eq("status", "VERIFIED")
    .eq("isActive", true)
    .order("sparkScore", { ascending: false })
    .limit(24);

  const countExperts = () => admin.from("Consultant")
    .select("*", { count: "exact", head: true })
    .eq("status", "VERIFIED")
    .eq("isActive", true);

  async function loadExperts() {
    const result = await expertRows(true);
    if (!result.error && result.count !== null) return result;
    warnOnQueryError("experts with count", result.error);

    // Keep the rows and total independently recoverable when the combined
    // request fails or does not return a total.
    const [rows, total] = await Promise.all([
      result.error ? expertRows(false) : result,
      countExperts(),
    ]);
    warnOnQueryError("expert rows", rows.error);
    warnOnQueryError("expert count", total.error);
    return { data: rows.data, count: total.count };
  }

  const [aiRes, expertsRes, postsRes, catCountRes] =
    await Promise.all([
      admin
        .from("AIConsultant")
        .select("id, name, username, avatar, category, bio, rating, isPaid, perMinuteRate, specialties, isFeatured", { count: "exact" })
        .eq("isActive", true)
        .order("isFeatured", { ascending: false })
        .order("rating", { ascending: false })
        .limit(6),
      loadExperts(),
      admin
        .from("Post")
        .select(`
          id, content, "mediaUrls", "cheerCount", "commentCount", "createdAt",
          author:User!authorId(id, name, username, avatar)
        `)
        .eq("isFlagged", false)
        .eq("isArchived", false)
        .is("deletedAt", null)
        .order("createdAt", { ascending: false })
        .limit(12),
      admin
        .from("Category")
        .select("id", { count: "exact", head: true })
        .eq("is_active", true),
    ]);

  warnOnQueryError("AI consultants", aiRes.error);
  warnOnQueryError("posts", postsRes.error);
  warnOnQueryError("category count", catCountRes.error);

  const aiConsultants = aiRes.data ?? [];
  const cutoff = consultantPresenceCutoff();
  const experts = (expertsRes.data ?? []).map((ex: { user?: { is_online?: boolean | null; lastSeenAt?: string | null } | Array<{ is_online?: boolean | null; lastSeenAt?: string | null }> | null } & Record<string, unknown>) => {
    const u = Array.isArray(ex.user) ? ex.user[0] : ex.user;
    if (!u) return ex;
    return {
      ...ex,
      user: {
        ...u,
        is_online: hasFreshConsultantPresence(
          { is_online: u.is_online ?? null, lastSeenAt: (u as { lastSeenAt?: string | null }).lastSeenAt ?? null },
          cutoff,
        ),
      },
    };
  });
  const posts = (postsRes.data ?? [])
    .filter((p: { author?: unknown }) => Boolean(p.author))
    .map((p: { mediaUrls?: string[] | null }) =>
      Array.isArray(p.mediaUrls)
        ? { ...p, mediaUrls: p.mediaUrls.map((m) => normalizeMediaUrl(String(m))) }
        : p,
    );

  return {
    aiConsultants,
    experts,
    posts,
    refreshPosts: true,
    stats: {
      traditions: catCountRes.count ?? 0,
      consultants: expertsRes.count ?? 0,
      aiConsultants: aiRes.count ?? aiConsultants.length,
    },
  };
}

export default async function HomePage() {
  const data = await fetchHomeData();
  return <HomeClient {...data} footer={<HomeFooter />} />;
}
