// ═══════════════════════════════════════════════════════════════════════════════
// /explore — editorial discovery
// ═══════════════════════════════════════════════════════════════════════════════

import type { Metadata } from "next";
import { createServerClientFromCookies } from "@zeal/database/server";
import { Compass, ShieldCheck, Sparkles } from "lucide-react";
import { ConsultantDirectory } from "./ConsultantDirectory";
import { FreeServicesGrid } from "@/components/shared/FreeServicesGrid";
import { SEO } from "@/lib/seo/metadata";
import { loadLiveHumanDirectory } from "@/lib/services/live-human-directory";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export const metadata: Metadata = {
  title: SEO.explore.title,
  description: SEO.explore.description,
  keywords: SEO.explore.keywords,
};

interface MvRow {
  id: string; userId: string; name: string | null; username: string | null;
  avatar_url: string | null; is_online: boolean;
  category: string | null; perMinuteRate: number | null; rating: number | null;
  sparkScore: number | null; isVerified: boolean | null; isActive: boolean | null;
  specialties: string[] | null; languages: string[] | null; bio: string | null;
  totalConsultations: number | null; service_slugs: string[] | null;
  isAI: boolean | null;
}

async function loadDirectory(): Promise<{ rows: MvRow[]; total: number; error: string | null }> {
  try {
    const supabase = await createServerClientFromCookies();
    const { data, error } = await supabase.rpc("search_consultants", {
      p_filters: { limit: 24, sort: "relevance" },
    });
    if (error) {
      console.error("[explore/page] search_consultants failed", { code: error.code });
      const live = await loadLiveHumanDirectory({ limit: 24, offset: 0, online: false });
      return { rows: live.consultants, total: live.total, error: null };
    }
    const payload = (data ?? {}) as { consultants?: MvRow[]; total?: number };
    const rows = payload.consultants ?? [];
    return { rows, total: payload.total ?? rows.length, error: null };
  } catch (e) {
    console.error("[explore/page] loadDirectory error:", e);
    return { rows: [], total: 0, error: e instanceof Error ? e.message : "Failed to load" };
  }
}

export default async function ExplorePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const [{ rows: consultants, total, error }, sp] = await Promise.all([
    loadDirectory(),
    searchParams,
  ]);
  const onlineCount = consultants.filter((c) => c.is_online).length;

  return (
    <div className="min-h-screen-app bg-background text-foreground pb-24">
      {/* ─── Editorial hero ───────────────────────────────────────────────── */}
      <section className="relative overflow-hidden noise-overlay border-b border-[var(--color-luxury-glass-border)]">
        <div className="absolute -top-40 -left-40 w-[600px] h-[600px] bg-[var(--color-primary)]/[0.14] blur-[180px] rounded-full pointer-events-none" />
        <div className="absolute -bottom-40 -right-40 w-[600px] h-[600px] bg-[var(--color-luxury-gold)]/[0.10] blur-[180px] rounded-full pointer-events-none" />

        <div className="relative z-10 max-w-6xl mx-auto px-6 md:px-10 lg:px-16 py-14 md:py-20">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[var(--color-luxury-gold)]/[0.08] border border-[var(--color-luxury-gold)]/[0.20] text-[var(--color-luxury-gold)] text-[10px] font-black uppercase tracking-[0.25em] mb-6">
            <Compass size={12} /> Discovery
          </div>

          <h1 className="text-4xl md:text-6xl lg:text-7xl font-black tracking-[-0.03em] leading-[0.95] text-foreground max-w-3xl">
            Find your{" "}
            <span className="text-luxury-gradient">sanctuary.</span>
          </h1>

          <p className="mt-6 text-base md:text-lg text-muted-foreground max-w-2xl leading-relaxed">
            {total.toLocaleString("en-IN")} verified guides — har tradition, ek
            jagah.{" "}
            {onlineCount > 0 && (
              <span className="inline-flex items-center gap-1.5 text-emerald-400 font-bold">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                {onlineCount} abhi online
              </span>
            )}
          </p>

          {/* trust footer */}
          <div className="mt-8 flex items-center gap-4 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <ShieldCheck size={12} className="text-emerald-400" />
              Identity-verified
            </span>
            <span className="flex items-center gap-1.5">
              <Sparkles size={12} className="text-[var(--color-luxury-gold)]" />
              Escrow-protected
            </span>
          </div>
        </div>
      </section>

      {/* ─── Free AI services grid ──────────────────────────────────────── */}
      <div className="max-w-6xl mx-auto px-6 md:px-10 lg:px-16 pt-10">
        <FreeServicesGrid />
      </div>

      {/* ─── Client directory ────────────────────────────────────────────── */}
      <div id="consultants" className="scroll-mt-16 max-w-6xl mx-auto px-6 md:px-10 lg:px-16 py-10">
        <ConsultantDirectory
          initialConsultants={consultants}
          initialTotal={total}
          initialQuery={sp.q ?? ""}
          initialError={error}
        />
      </div>
    </div>
  );
}
