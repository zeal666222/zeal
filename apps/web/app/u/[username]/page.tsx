// ═══════════════════════════════════════════════════════════════════════════════
// /u/[username] — public Instagram-style profile
// ═══════════════════════════════════════════════════════════════════════════════

import { notFound } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { createAdminClient, getUserId } from "@zeal/database/server";
import { Check, Flame, Heart, MapPin, Link as LinkIcon, Sparkles } from "lucide-react";
import { PostGrid } from "@/components/profile/PostGrid";
import { PublicProfileActions } from "./PublicProfileActions";
import { ProfileUnavailable } from "./RetryButton";
import { ProfileSparkCounter } from "@/components/profile/ProfileSparkCounter";
import { getImageUrl } from "@/lib/storage/r2";
import { PersonSchema } from "@/components/seo/StructuredData";

export const dynamic = "force-dynamic";
export const revalidate = 0;

interface ProfileUser {
  id: string;
  name: string | null;
  username: string | null;
  avatar: string | null;
  bio: string | null;
  website: string | null;
  location: string | null;
  role: string;
  isVerified: boolean | null;
  is_online: boolean | null;
  sparks: number | null;
}
interface Stats {
  posts: number; cheers: number; comments: number;
  followers: number; following: number;
}
interface ProfilePayload {
  user?: ProfileUser;
  stats?: Stats;
  isConsultant?: boolean;
}

export default async function PublicProfilePage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  const admin = createAdminClient();

  const { data: userRow } = await admin
    .from("User")
    .select("id")
    .eq("username", username.toLowerCase())
    .maybeSingle();

  const userId = (userRow as { id?: string } | null)?.id;
  if (!userId) notFound();

  const [{ data: raw, error: statsError }, viewerId] = await Promise.all([
    admin.rpc("get_profile_stats", { p_user_id: userId }),
    getUserId(),
  ]);

  let payload = (raw ?? {}) as ProfilePayload;
  let profile = payload.user;

  if (statsError || !profile) {
    if (statsError) {
      console.warn("[u/[username]] get_profile_stats failed, falling back to basic profile:", statsError.code, statsError.message);
    }
    const { data: fallbackUser } = await admin
      .from("User")
      .select('id, name, username, avatar, bio, website, location, role, "isVerified", is_online, sparks')
      .eq("id", userId)
      .maybeSingle();

    if (!fallbackUser) {
      return (
        <div className="min-h-screen-app bg-background flex items-center justify-center p-6">
          <div className="max-w-sm w-full">
            <ProfileUnavailable />
            <div className="text-center">
              <Link
                href="/explore"
                className="text-xs font-bold text-muted-foreground hover:text-foreground transition-colors"
              >
                ← Back to Explore
              </Link>
            </div>
          </div>
        </div>
      );
    }
    profile = fallbackUser as ProfileUser;
    payload = {
      user: profile,
      stats: { posts: 0, cheers: 0, comments: 0, followers: 0, following: 0 },
      isConsultant: false,
    };
  }

  const isSelf = viewerId !== null && viewerId === userId;

  const stats = payload.stats;
  const displayName = profile.name || profile.username || "Seeker";
  const initial = displayName.charAt(0).toUpperCase();
  const isConsultant = payload.isConsultant === true;

  return (
    <div className="min-h-screen-app bg-background pb-24">
      <PersonSchema
        name={displayName}
        description={profile.bio || `${displayName} on Zeal`}
        url={`/u/${profile.username}`}
        image={profile.avatar ? getImageUrl(profile.avatar, "avatar-md") : undefined}
        jobTitle={isConsultant ? "Spiritual Consultant" : undefined}
        knowsAbout={isConsultant ? ["Astrology", "Tarot", "Spiritual Consultation"] : undefined}
        address={profile.location || undefined}
      />
      {/* ─── Cover banner ────────────────────────────────────────────────── */}
      <div className="relative h-40 md:h-56 overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-[var(--color-primary)]/[0.18] via-[var(--color-surface)] to-[var(--color-luxury-gold)]/[0.15]" />
        <div className="absolute -top-40 -left-40 w-[500px] h-[500px] bg-[var(--color-primary)]/[0.22] blur-[160px] rounded-full" />
        <div className="absolute -bottom-40 -right-40 w-[500px] h-[500px] bg-[var(--color-luxury-gold)]/[0.16] blur-[160px] rounded-full" />
        <div className="absolute inset-0 noise-overlay opacity-60" />
      </div>

      <div className="max-w-5xl mx-auto px-4 relative -mt-16 md:-mt-20 z-10">
        {/* ─── Avatar + identity ─────────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row items-center sm:items-end gap-5 mb-8">
          <div className="relative">
            <div
              aria-hidden
              className="absolute -inset-1 rounded-full bg-gradient-to-br from-[var(--color-luxury-gold)]/40 via-[var(--color-primary)]/30 to-transparent blur-md"
            />
            <div className="relative w-28 h-28 md:w-36 md:h-36 rounded-full ring-4 ring-background overflow-hidden bg-gradient-to-br from-[var(--color-primary)] to-[var(--color-primary-hover)] flex items-center justify-center text-white font-black text-4xl">
              {profile.avatar ? (
                <Image src={getImageUrl(profile.avatar, "avatar-md")} alt="" fill sizes="128px" className="object-cover" />
              ) : (
                initial
              )}
            </div>
            {profile.is_online && (
              <span className="absolute bottom-2 right-2 w-5 h-5 rounded-full bg-emerald-500 border-4 border-background animate-pulse" />
            )}
          </div>

          <div className="flex-1 min-w-0 text-center sm:text-left pb-2">
            <div className="flex items-center gap-2 justify-center sm:justify-start flex-wrap">
              <h1 className="text-2xl md:text-3xl font-black text-foreground truncate">
                {displayName}
              </h1>
              {profile.isVerified && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--color-primary)]/15 border border-[var(--color-primary)]/30 text-[var(--color-primary)] text-[10px] font-black uppercase tracking-widest">
                  <Check size={10} /> Verified
                </span>
              )}
              {isConsultant && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--color-luxury-gold)]/15 border border-[var(--color-luxury-gold)]/30 text-[var(--color-luxury-gold)] text-[10px] font-black uppercase tracking-widest">
                  <Sparkles size={10} /> Consultant
                </span>
              )}
            </div>
            {profile.username && (
              <p className="mt-1 text-sm text-muted-foreground font-mono">@{profile.username}</p>
            )}
            <div className="mt-4 flex flex-wrap items-center gap-3 justify-center sm:justify-start">
              <PublicProfileActions userId={profile.id} isSelf={isSelf} />
              <ProfileSparkCounter userId={profile.id} initialSparks={profile.sparks ?? 0} />
            </div>
          </div>
        </div>

        {/* ─── Stats row ─────────────────────────────────────────────────── */}
        {stats && (
          <div className="grid grid-cols-5 gap-2 md:gap-3 mb-6 max-w-2xl">
            <Stat label="Posts" value={stats.posts} />
            <Stat label="Followers" value={stats.followers} />
            <Stat label="Following" value={stats.following} />
            <Stat label="Cheers" value={stats.cheers} icon={<Heart size={12} className="text-rose-400" />} />
            <Stat label="Sparks" value={profile.sparks ?? 0} icon={<Flame size={12} className="text-orange-400" />} highlight />
          </div>
        )}

        {/* ─── Bio + meta ────────────────────────────────────────────────── */}
        {(profile.bio || profile.location || profile.website) && (
          <div className="rounded-3xl border border-border bg-surface p-5 md:p-6 mb-8 max-w-2xl">
            {profile.bio && (
              <p className="text-sm text-foreground leading-relaxed whitespace-pre-wrap break-words">
                {profile.bio}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-4 mt-4 text-xs text-muted-foreground">
              {profile.location && (
                <span className="flex items-center gap-1.5">
                  <MapPin size={12} /> {profile.location}
                </span>
              )}
              {profile.website && (
                <a
                  href={profile.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 text-[var(--color-primary)] hover:underline truncate max-w-[240px]"
                >
                  <LinkIcon size={12} /> {profile.website}
                </a>
              )}
            </div>
          </div>
        )}

        {/* ─── Posts grid ────────────────────────────────────────────────── */}
        <div className="border-t border-border pt-6">
          <PostGrid userId={profile.id} />
        </div>

        <div className="mt-10 text-center">
          <Link
            href="/explore"
            className="text-xs font-bold text-muted-foreground hover:text-foreground transition-colors"
          >
            ← Back to Explore
          </Link>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, icon, highlight }: { label: string; value: number; icon?: React.ReactNode; highlight?: boolean }) {
  return (
    <div className={`rounded-2xl border p-3 md:p-4 ${highlight ? "border-orange-400/30 bg-orange-500/[0.06]" : "border-border bg-surface"}`}>
      <div className="flex items-center gap-1">
        {icon}
        <p className="text-[9px] md:text-[10px] uppercase tracking-widest text-muted-foreground font-black">
          {label}
        </p>
      </div>
      <p className={`text-lg md:text-2xl font-black font-mono mt-1 tabular-nums ${highlight ? "text-orange-400" : "text-foreground"}`}>
        {value >= 1000 ? `${(value / 1000).toFixed(1)}k` : value.toLocaleString("en-IN")}
      </p>
    </div>
  );
}
