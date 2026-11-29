import { createAdminClient } from "@zeal/database/server";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Flame, Radio, Sparkles, Star } from "lucide-react";
import { CATEGORY_ID_TO_NAME, CATEGORY_ID_TO_PRISMA } from "@/lib/services/slug";
import { CategoryHubClient } from "./CategoryHubClient";
import { SEO, SERVICE_FAQS } from "@/lib/seo/metadata";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

const SITE_URL = "https://zealer.co.in";

interface Props { params: Promise<{ category: string }>; }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { category } = await params;
  const name = CATEGORY_ID_TO_NAME[category] ?? category;
  const seo = (SEO as Record<string, { title?: string; description?: string; keywords?: string[] }>)[category];

  const title = seo?.title ?? `${name} Consultation Online — Verified Experts | Zeal`;
  const description =
    seo?.description ??
    `Connect with verified ${name} experts on Zeal. Get personalized online consultations, AI-powered insights & expert guidance. Book a session today.`;
  const keywords = seo?.keywords ?? [name.toLowerCase(), `${name.toLowerCase()} online`, `${name.toLowerCase()} India`, "spiritual consultation"];

  const pageUrl = `${SITE_URL}/services/${category}`;

  return {
    title,
    description,
    keywords: keywords.join(", "),
    alternates: { canonical: pageUrl },
    openGraph: {
      title,
      description,
      url: pageUrl,
      siteName: "Zeal",
      type: "website",
      images: [{ url: `${SITE_URL}/og-image.png`, width: 1200, height: 630, alt: `${name} — Zeal` }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [`${SITE_URL}/og-image.png`],
    },
  };
}

export default async function CategoryPage({ params }: Props) {
  const { category } = await params;
  const name = CATEGORY_ID_TO_NAME[category];
  const prismaCat = CATEGORY_ID_TO_PRISMA[category];
  if (!name || !prismaCat) notFound();

  const admin = createAdminClient();

  const [humansRes, aiRes] = await Promise.all([
    admin
      .from("Consultant")
      .select(`
        id, category, specialties, languages, bio, "perMinuteRate", rating,
        "totalConsultations", "sparkScore", "isActive", "isVerified", subdomain,
        user:User!userId(id, name, username, avatar, is_online)
      `)
      .eq("category", prismaCat)
      .eq("status", "VERIFIED")
      .eq("isActive", true)
      .order("sparkScore", { ascending: false })
      .limit(40),
    admin
      .from("AIConsultant")
      .select("*")
      .eq("isActive", true)
      .ilike("category", `%${prismaCat}%`)
      .limit(10),
  ]);

  const humans = humansRes.data ?? [];
  const ai = aiRes.data ?? [];

  const pageUrl = `${SITE_URL}/services/${category}`;
  const seo = (SEO as Record<string, { title?: string; description?: string; keywords?: string[] }>)[category];
  const pageDescription = seo?.description ?? `Connect with verified ${name} experts on Zeal. Book online consultations today.`;

  const serviceSchema = {
    "@context": "https://schema.org",
    "@type": "Service",
    name,
    description: pageDescription,
    provider: {
      "@type": "Organization",
      name: "Zeal",
      url: SITE_URL,
    },
    url: pageUrl,
    areaServed: "IN",
    availableChannel: {
      "@type": "ServiceChannel",
      serviceUrl: pageUrl,
      serviceType: "Online",
    },
    aggregateRating: humans.length > 0 ? {
      "@type": "AggregateRating",
      ratingValue: "4.8",
      reviewCount: humans.reduce((s: number, h: { totalConsultations?: number }) => s + (h.totalConsultations || 0), 0) || 50,
      bestRating: "5",
    } : undefined,
  };

  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
      { "@type": "ListItem", position: 2, name: "Services", item: `${SITE_URL}/services` },
      { "@type": "ListItem", position: 3, name, item: pageUrl },
    ],
  };

  const faqs = SERVICE_FAQS[category];
  const faqSchema = faqs && faqs.length > 0 ? {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.question,
      acceptedAnswer: { "@type": "Answer", text: f.answer },
    })),
  } : null;

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      {/* Structured Data */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(serviceSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }} />
      {faqSchema && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }} />}

      <Link
        href="/services"
        className="inline-flex items-center gap-2 text-sm text-[var(--color-muted-foreground)] hover:text-[var(--color-primary)] mb-6"
      >
        <ArrowLeft size={14} /> All categories
      </Link>

      <div className="mb-8">
        <nav aria-label="Breadcrumb" className="text-xs text-[var(--color-muted-foreground)] mb-3">
          <Link href="/" className="hover:text-[var(--color-primary)]">Home</Link>
          {" / "}
          <Link href="/services" className="hover:text-[var(--color-primary)]">Services</Link>
          {" / "}
          <span>{name}</span>
        </nav>
        <h1 className="text-3xl md:text-5xl font-black text-[var(--color-foreground)] tracking-tight">
          {name}
        </h1>
        <p className="text-sm text-[var(--color-muted-foreground)] mt-2">
          {humans.length} verified guide{humans.length !== 1 ? "s" : ""} · {ai.length} AI consultant{ai.length !== 1 ? "s" : ""}
        </p>
      </div>

      <CategoryHubClient
        categoryId={category}
        categoryName={name}
        initialHumans={humans as never[]}
        initialAi={ai as never[]}
      />

      {/* Internal linking footer */}
      <div className="mt-12 pt-8 border-t border-[var(--color-border)]">
        <h2 className="text-sm font-semibold text-[var(--color-muted-foreground)] mb-3">Explore More Services</h2>
        <div className="flex flex-wrap gap-2">
          {[
            { label: "Tarot Reading", href: "/services/tarot" },
            { label: "Daily Horoscope", href: "/services/horoscope" },
            { label: "Kundali Chart", href: "/services/kundali" },
            { label: "Numerology", href: "/services/numerology" },
            { label: "Palmistry", href: "/services/palmistry" },
            { label: "Dream Analysis", href: "/services/dream" },
            { label: "Panchang", href: "/services/panchang" },
            { label: "All Services", href: "/services" },
          ]
            .filter((l) => !l.href.includes(category))
            .map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="text-xs px-3 py-1 rounded-full border border-[var(--color-border)] text-[var(--color-muted-foreground)] hover:text-[var(--color-primary)] hover:border-[var(--color-primary)] transition-colors"
              >
                {link.label}
              </Link>
            ))}
        </div>
      </div>
    </div>
  );
}
