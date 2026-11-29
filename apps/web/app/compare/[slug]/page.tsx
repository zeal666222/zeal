import { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { COMPETITORS, CompetitorData } from "@/lib/seo/competitor-matrix";
import { ArrowLeft, CheckCircle2, XCircle, Sparkles, Star, ShieldCheck, Zap, HeartHandshake } from "lucide-react";

export const dynamic = "force-dynamic";

const SITE_URL = "https://zealer.co.in";

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const competitor = Object.values(COMPETITORS).find((c) => c.slug === slug);
  if (!competitor) return { title: "Best Free Astrology Apps & Alternatives | Zeal" };

  const title = `Best Free ${competitor.name} Alternative in 2026 — 24/7 AI Astrology & Zero Wait | Zeal`;
  const description = `Looking for free apps like ${competitor.name}? Discover Zeal: 100% Free AI Astrologers, free Janam Kundali, 36 Guna Milan, and verified consultants with zero recharge walls.`;
  const canonical = `${SITE_URL}/compare/${competitor.slug}`;

  return {
    title,
    description,
    keywords: [
      ...competitor.targetQueries,
      `free ${competitor.name.toLowerCase()} alternative`,
      `better than ${competitor.name.toLowerCase()}`,
      "best free astrology app",
      "free ai astrologer",
      "free birth chart reading",
    ].join(", "),
    alternates: { canonical },
    openGraph: {
      title,
      description,
      url: canonical,
      siteName: "Zeal",
      type: "article",
      images: [{ url: `${SITE_URL}/og-image.png`, width: 1200, height: 630, alt: `${competitor.name} Alternative — Zeal` }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [`${SITE_URL}/og-image.png`],
    },
  };
}

export default async function CompetitorComparePage({ params }: Props) {
  const { slug } = await params;
  const competitor = Object.values(COMPETITORS).find((c) => c.slug === slug);
  if (!competitor) notFound();

  const canonical = `${SITE_URL}/compare/${competitor.slug}`;

  const articleSchema = {
    "@context": "https://schema.org",
    "@type": "TechArticle",
    headline: `Why Seekers are Choosing Zeal as the Best Free ${competitor.name} Alternative`,
    description: `A detailed comparison of spiritual consultation platforms: comparing ${competitor.name} vs Zeal on pricing, free tools, AI consultation, and service variety.`,
    url: canonical,
    author: {
      "@type": "Organization",
      name: "Zeal Editorial Team",
      url: SITE_URL,
    },
    publisher: {
      "@type": "Organization",
      name: "Zeal",
      url: SITE_URL,
      logo: `${SITE_URL}/icon-512.png`,
    },
  };

  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: [
      {
        "@type": "Question",
        name: `Why is Zeal a better free alternative to ${competitor.name}?`,
        answer: `Unlike ${competitor.name}, which requires costly per-minute wallet recharges, Zeal provides 38 specialized AI Astrologers, Janam Kundali calculations, and 36 Guna Milan 100% free with zero paywalls.`,
      },
      {
        "@type": "Question",
        name: `Can I get free astrology predictions on Zeal without adding money to a wallet?`,
        answer: `Yes. All core calculation tools (Kundali, Horoscope, Tarot, Panchang, Numerology, Palmistry, and Dream Interpretation) are completely free on Zeal forever.`,
      },
      {
        "@type": "Question",
        name: `What services does Zeal offer that ${competitor.name} does not?`,
        answer: `Beyond classical Vedic astrology, Zeal integrates 37+ holistic wellness modalities including licensed online therapy, CBT, distance Reiki healing, Tibetan sound healing, shadow work, and executive life coaching.`,
      },
    ],
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-12">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(articleSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }} />

      <Link
        href="/services"
        className="inline-flex items-center gap-2 text-sm text-[var(--color-muted-foreground)] hover:text-[var(--color-primary)] mb-8"
      >
        <ArrowLeft size={14} /> Back to all services
      </Link>

      {/* Hero Header */}
      <div className="mb-12 text-center md:text-left">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--color-primary)]/10 text-[var(--color-primary)] text-xs font-bold mb-4">
          <Zap size={13} /> Platform Comparison 2026
        </div>
        <h1 className="text-3xl md:text-5xl font-black text-[var(--color-foreground)] tracking-tight">
          Looking for a Free <span className="text-[var(--color-primary)]">{competitor.name}</span> Alternative?
        </h1>
        <p className="text-base text-[var(--color-muted-foreground)] mt-4 max-w-2xl">
          Discover why thousands of astrology seekers are switching from {competitor.name} to Zeal for instant 24/7 free AI readings, ad-free birth charts, and verified spiritual guidance.
        </p>
      </div>

      {/* Comparison Matrix Table */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-16">
        {/* Zeal Card (Winner) */}
        <div className="p-8 rounded-3xl bg-[var(--color-card)] border-2 border-[var(--color-primary)] shadow-lg relative">
          <div className="absolute -top-3.5 right-6 px-3 py-0.5 rounded-full bg-[var(--color-primary)] text-white text-xs font-bold">
            RECOMMENDED CHOICE
          </div>
          <div className="flex items-center gap-2 mb-4">
            <Sparkles className="text-[var(--color-primary)]" size={24} />
            <h2 className="text-2xl font-black text-[var(--color-foreground)]">Zeal (zealer.co.in)</h2>
          </div>
          <p className="text-xs text-[var(--color-muted-foreground)] mb-6">
            Sovereign AI Astrology & Spiritual Consultation Platform
          </p>

          <ul className="space-y-3.5 text-sm">
            {competitor.prosZeal.map((pro) => (
              <li key={pro} className="flex items-start gap-2.5 text-[var(--color-foreground)]">
                <CheckCircle2 size={18} className="text-emerald-500 shrink-0 mt-0.5" />
                <span>{pro}</span>
              </li>
            ))}
          </ul>

          <div className="mt-8 pt-6 border-t border-[var(--color-border)]">
            <Link
              href="/ai-astrologers"
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-6 rounded-xl bg-[var(--color-primary)] text-white font-bold text-sm shadow hover:bg-[var(--color-primary-hover)] transition-all"
            >
              Start Free AI Astrology Chat Now &rarr;
            </Link>
          </div>
        </div>

        {/* Competitor Card */}
        <div className="p-8 rounded-3xl bg-[var(--color-card)]/50 border border-[var(--color-border)]">
          <h2 className="text-2xl font-bold text-[var(--color-muted-foreground)] mb-1">{competitor.name}</h2>
          <p className="text-xs text-[var(--color-muted-foreground)] mb-6">Traditional Astrology App Model</p>

          <ul className="space-y-3.5 text-sm">
            {competitor.consCompetitor.map((con) => (
              <li key={con} className="flex items-start gap-2.5 text-[var(--color-muted-foreground)]">
                <XCircle size={18} className="text-red-500 shrink-0 mt-0.5" />
                <span>{con}</span>
              </li>
            ))}
          </ul>

          <div className="mt-8 pt-6 border-t border-[var(--color-border)] text-xs text-[var(--color-muted-foreground)]">
            <strong>Typical Cost:</strong> {competitor.pricingComparison}
          </div>
        </div>
      </div>

      {/* Free Services You Get on Zeal */}
      <div className="mb-16 p-8 rounded-3xl bg-[var(--color-muted)]/30 border border-[var(--color-border)]">
        <h2 className="text-xl font-bold mb-4">100% Free Tools Available Right Now on Zeal</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
          <Link href="/services/kundali" className="p-3 rounded-xl bg-[var(--color-card)] border border-[var(--color-border)] hover:border-[var(--color-primary)] font-semibold transition-colors">
            ★ Free Janam Kundali
          </Link>
          <Link href="/services/milan" className="p-3 rounded-xl bg-[var(--color-card)] border border-[var(--color-border)] hover:border-[var(--color-primary)] font-semibold transition-colors">
            ★ 36 Guna Matchmaking
          </Link>
          <Link href="/services/tarot" className="p-3 rounded-xl bg-[var(--color-card)] border border-[var(--color-border)] hover:border-[var(--color-primary)] font-semibold transition-colors">
            ★ AI Tarot Card Reading
          </Link>
          <Link href="/services/horoscope" className="p-3 rounded-xl bg-[var(--color-card)] border border-[var(--color-border)] hover:border-[var(--color-primary)] font-semibold transition-colors">
            ★ Daily Rashifal Today
          </Link>
          <Link href="/services/numerology" className="p-3 rounded-xl bg-[var(--color-card)] border border-[var(--color-border)] hover:border-[var(--color-primary)] font-semibold transition-colors">
            ★ Life Path Calculator
          </Link>
          <Link href="/services/palmistry" className="p-3 rounded-xl bg-[var(--color-card)] border border-[var(--color-border)] hover:border-[var(--color-primary)] font-semibold transition-colors">
            ★ AI Palmistry Scanner
          </Link>
          <Link href="/services/panchang" className="p-3 rounded-xl bg-[var(--color-card)] border border-[var(--color-border)] hover:border-[var(--color-primary)] font-semibold transition-colors">
            ★ Tithi & Rahu Kaal
          </Link>
          <Link href="/services/dream" className="p-3 rounded-xl bg-[var(--color-card)] border border-[var(--color-border)] hover:border-[var(--color-primary)] font-semibold transition-colors">
            ★ Dream Interpretation
          </Link>
        </div>
      </div>

      {/* Competitor Cross-Links for Spider Crawlers */}
      <div className="pt-8 border-t border-[var(--color-border)]">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--color-muted-foreground)] mb-4">
          Compare Other Platforms
        </h3>
        <div className="flex flex-wrap gap-2 text-xs">
          {Object.values(COMPETITORS).map((c) => (
            <Link
              key={c.slug}
              href={`/compare/${c.slug}`}
              className={`px-3 py-1.5 rounded-lg border ${c.slug === slug ? "border-[var(--color-primary)] text-[var(--color-primary)] font-bold" : "border-[var(--color-border)] text-[var(--color-muted-foreground)] hover:border-[var(--color-primary)]"}`}
            >
              {c.name} Alternative
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
