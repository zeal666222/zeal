// ═══════════════════════════════════════════════════════════════════════════════
// /explore — editorial discovery
// ═══════════════════════════════════════════════════════════════════════════════

import type { Metadata } from "next";
import { Suspense } from "react";
import { createAdminClient } from "@zeal/database/server";
import { Compass, ShieldCheck, Sparkles } from "lucide-react";
import { ConsultantDirectory } from "./ConsultantDirectory";
import { FreeServicesGrid } from "@/components/shared/FreeServicesGrid";
import { SEO } from "@/lib/seo/metadata";
import { loadLiveHumanDirectory } from "@/lib/services/live-human-directory";
import { searchEligibleDirectory } from "@/lib/services/human-directory-eligibility";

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
  isAI: boolean | null; status?: string | null;
}

async function loadDirectory(): Promise<{ rows: MvRow[]; total: number; error: string | null }> {
  try {
    const admin = createAdminClient();
    const { consultants, total } = await searchEligibleDirectory<MvRow>(admin, { sort: "relevance" }, 24, 0)
      .catch(() => loadLiveHumanDirectory({ limit: 24, offset: 0, online: false }));
    return { rows: consultants, total, error: null };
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
  const directory = loadDirectory();
  const { q } = await searchParams;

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

          {/* The streamed online badge can take a second line on narrow screens. */}
          <p className="mt-6 min-h-8 max-[480px]:min-h-14 text-base md:text-lg text-muted-foreground max-w-2xl leading-relaxed">
            <Suspense fallback="Verified guides — har tradition, ek jagah.">
              <DirectorySummary directory={directory} />
            </Suspense>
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
        <Suspense fallback={<p role="status" className="text-muted-foreground">Loading consultants…</p>}>
          <LiveDirectory directory={directory} query={q ?? ""} />
        </Suspense>
      </div>
    </div>
  );
}

async function DirectorySummary({ directory }: { directory: ReturnType<typeof loadDirectory> }) {
  const { total, rows } = await directory;
  const onlineCount = rows.filter((consultant) => consultant.is_online).length;
  return <>
    {total.toLocaleString("en-IN")} verified guides — har tradition, ek jagah.{" "}
    {onlineCount > 0 && <span className="inline-flex items-center gap-1.5 text-emerald-400 font-bold">
      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
      {onlineCount} abhi online
    </span>}
  </>;
}

async function LiveDirectory({ directory, query }: { directory: ReturnType<typeof loadDirectory>; query: string }) {
  const { rows, total, error } = await directory;
  return <ConsultantDirectory initialConsultants={rows} initialTotal={total} initialQuery={query} initialError={error} />;
}
