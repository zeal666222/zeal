import { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ASTROLOGY_LEADERS_100, AstrologerLeader } from "@/lib/seo/masters-directory";
import { ArrowLeft, BookOpen, Sparkles, Star, Award, Compass, HeartHandshake } from "lucide-react";

export const dynamic = "force-dynamic";

const SITE_URL = "https://zealer.co.in";

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const master = ASTROLOGY_LEADERS_100.find((m) => m.slug === slug);
  if (!master) return { title: "Great Astrologers & Masters Directory | Zeal" };

  const title = `${master.name} — Life, Astrology Legacy & Modern Insights | Zeal`;
  const description = `Explore the astrological contributions and legacy of ${master.name} (${master.title}). Learn how classical and modern Jyotish principles inspire 24/7 spiritual intelligence on Zeal.`;
  const canonical = `${SITE_URL}/masters/${master.slug}`;

  const keywords = [
    master.name.toLowerCase(),
    `${master.name.toLowerCase()} astrology`,
    `${master.name.toLowerCase()} horoscope`,
    `${master.name.toLowerCase()} kundali`,
    `${master.name.toLowerCase()} books`,
    `${master.name.toLowerCase()} predictions`,
    `${master.tradition.toLowerCase()} masters`,
    "famous astrologers",
    "best astrologer biography",
  ];

  return {
    title,
    description,
    keywords: keywords.join(", "),
    alternates: { canonical },
    openGraph: {
      title,
      description,
      url: canonical,
      siteName: "Zeal",
      type: "article",
      images: [{ url: `${SITE_URL}/og-image.png`, width: 1200, height: 630, alt: `${master.name} — Zeal Masters Hub` }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [`${SITE_URL}/og-image.png`],
    },
  };
}

export default async function MasterBioPage({ params }: Props) {
  const { slug } = await params;
  const master = ASTROLOGY_LEADERS_100.find((m) => m.slug === slug);
  if (!master) notFound();

  const canonical = `${SITE_URL}/masters/${master.slug}`;

  const articleSchema = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: `${master.name}: Astrological Contributions & Historical Lineage`,
    description: `An educational biographical study on ${master.name}, exploring their tradition of ${master.tradition} and core astrological philosophies.`,
    url: canonical,
    author: {
      "@type": "Organization",
      name: "Zeal Astrological Research Department",
      url: SITE_URL,
    },
    publisher: {
      "@type": "Organization",
      name: "Zeal",
      url: SITE_URL,
      logo: `${SITE_URL}/icon-512.png`,
    },
  };

  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
      { "@type": "ListItem", position: 2, name: "Astrology Masters", item: `${SITE_URL}/masters` },
      { "@type": "ListItem", position: 3, name: master.name, item: canonical },
    ],
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-12">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(articleSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }} />

      <Link
        href="/services"
        className="inline-flex items-center gap-2 text-sm text-[var(--color-muted-foreground)] hover:text-[var(--color-primary)] mb-8"
      >
        <ArrowLeft size={14} /> Back to all services
      </Link>

      <div className="mb-10">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--color-primary)] mb-3">
          <BookOpen size={14} />
          <span>{master.tradition} · {master.era}</span>
        </div>
        <h1 className="text-3xl md:text-5xl font-black text-[var(--color-foreground)] tracking-tight">
          {master.name}
        </h1>
        <p className="text-lg font-medium text-[var(--color-foreground)]/80 mt-2">
          {master.title}
        </p>
      </div>

      {/* Main Study Cards */}
      <div className="space-y-8 mb-12">
        <div className="p-6 md:p-8 rounded-3xl bg-[var(--color-card)] border border-[var(--color-border)] shadow-sm">
          <h2 className="text-xl font-bold mb-4 flex items-center gap-2 text-[var(--color-foreground)]">
            <Award className="text-[var(--color-primary)]" size={20} /> Major Contributions to Astrological Science
          </h2>
          <ul className="space-y-3">
            {master.contributions.map((contribution, idx) => (
              <li key={idx} className="flex items-start gap-3 text-sm text-[var(--color-muted-foreground)]">
                <span className="w-5 h-5 rounded-full bg-[var(--color-primary)]/10 text-[var(--color-primary)] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                  {idx + 1}
                </span>
                <span>{contribution}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="p-6 md:p-8 rounded-3xl bg-[var(--color-card)] border border-[var(--color-border)] shadow-sm">
          <h2 className="text-xl font-bold mb-3 flex items-center gap-2 text-[var(--color-foreground)]">
            <Compass className="text-amber-500" size={20} /> Core Philosophy & Methodology
          </h2>
          <p className="text-sm leading-relaxed text-[var(--color-muted-foreground)]">
            {master.philosophicalFocus}
          </p>
        </div>

        <div className="p-6 md:p-8 rounded-3xl bg-[var(--color-primary)]/5 border border-[var(--color-primary)]/20 shadow-sm">
          <h2 className="text-xl font-bold mb-3 flex items-center gap-2 text-[var(--color-primary)]">
            <Sparkles size={20} /> How Zeal Synthesizes This Wisdom Today
          </h2>
          <p className="text-sm leading-relaxed text-[var(--color-foreground)]/90">
            {master.zealSynergy}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/services/kundali"
              className="px-4 py-2 rounded-xl bg-[var(--color-primary)] text-white text-xs font-bold hover:bg-[var(--color-primary-hover)] transition-all"
            >
              Generate Free Kundali Chart &rarr;
            </Link>
            <Link
              href="/ai-astrologers"
              className="px-4 py-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-card)] text-xs font-bold hover:border-[var(--color-primary)] transition-all"
            >
              Consult 24/7 AI Astrologers &rarr;
            </Link>
          </div>
        </div>
      </div>

      {/* Directory Interlinking Footer */}
      <div className="pt-8 border-t border-[var(--color-border)]">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--color-muted-foreground)] mb-4">
          Explore Other Classical & Modern Astrological Masters
        </h3>
        <div className="flex flex-wrap gap-2 text-xs">
          {ASTROLOGY_LEADERS_100.map((m) => (
            <Link
              key={m.slug}
              href={`/masters/${m.slug}`}
              className={`px-3 py-1.5 rounded-lg border ${m.slug === slug ? "border-[var(--color-primary)] text-[var(--color-primary)] font-bold" : "border-[var(--color-border)] text-[var(--color-muted-foreground)] hover:border-[var(--color-primary)]"}`}
            >
              {m.name}
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
