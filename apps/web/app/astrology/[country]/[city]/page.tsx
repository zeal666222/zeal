import { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GEO_TARGETS } from "@/lib/seo/geo-targets";
import { ArrowLeft, Globe, MapPin, Sparkles, Star, Users, MessageSquare } from "lucide-react";

export const dynamic = "force-dynamic";

const SITE_URL = "https://zealer.co.in";

interface Props {
  params: Promise<{ country: string; city: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { country, city } = await params;
  const geo = GEO_TARGETS[country.toLowerCase()];
  if (!geo) return { title: "Global Spiritual Consultations | Zeal" };

  const cityData = geo.cities.find((c) => c.slug === city.toLowerCase());
  const cityName = cityData ? cityData.name : city;
  const countryName = geo.country;

  const title = `Top Astrologers, Tarot Readers & Spiritual Guides in ${cityName}, ${countryName} | Zeal`;
  const description = `Consult verified Vedic Astrologers, Tarot Card Readers, Healers & AI Consultants in ${cityName}, ${countryName}. 24/7 instant birth chart calculations, relationship matching & psychic guidance.`;
  const canonical = `${SITE_URL}/astrology/${country.toLowerCase()}/${city.toLowerCase()}`;

  const keywords = [
    `astrologer in ${cityName}`,
    `best astrologer in ${cityName}`,
    `tarot reader ${cityName}`,
    `vedic astrology ${cityName} ${countryName}`,
    `kundali matching ${cityName}`,
    `online spiritual consultation ${cityName}`,
    `reiki healer ${cityName}`,
    `psychic reading ${cityName}`,
    `free ai astrologer ${cityName}`,
    `fortune teller ${cityName}`,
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
      type: "website",
      images: [{ url: `${SITE_URL}/og-image.png`, width: 1200, height: 630, alt: `${cityName} Astrology — Zeal` }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [`${SITE_URL}/og-image.png`],
    },
  };
}

export default async function GeoCityPage({ params }: Props) {
  const { country, city } = await params;
  const geo = GEO_TARGETS[country.toLowerCase()];
  if (!geo) notFound();

  const cityData = geo.cities.find((c) => c.slug === city.toLowerCase());
  if (!cityData) notFound();

  const cityName = cityData.name;
  const countryName = geo.country;
  const canonical = `${SITE_URL}/astrology/${country.toLowerCase()}/${city.toLowerCase()}`;

  const localBusinessSchema = {
    "@context": "https://schema.org",
    "@type": "ProfessionalService",
    name: `Zeal Spiritual & Astrology Consultations ${cityName}`,
    url: canonical,
    description: `Online verified spiritual consultations, Vedic astrology, tarot reading, and wellness guidance for residents of ${cityName}, ${countryName}.`,
    priceRange: `${geo.currency} 0 - ${geo.currency} 5000`,
    address: {
      "@type": "PostalAddress",
      addressLocality: cityName,
      addressRegion: cityData.state || cityName,
      addressCountry: geo.countryCode,
    },
    geo: {
      "@type": "GeoCoordinates",
      latitude: "0.000",
      longitude: "0.000",
    },
    areaServed: {
      "@type": "City",
      name: cityName,
    },
    availableLanguage: geo.languages,
    aggregateRating: {
      "@type": "AggregateRating",
      ratingValue: "4.9",
      reviewCount: "420",
      bestRating: "5",
    },
    provider: {
      "@type": "Organization",
      name: "Zeal",
      url: SITE_URL,
    },
  };

  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
      { "@type": "ListItem", position: 2, name: "Services", item: `${SITE_URL}/services` },
      { "@type": "ListItem", position: 3, name: countryName, item: `${SITE_URL}/services` },
      { "@type": "ListItem", position: 4, name: cityName, item: canonical },
    ],
  };

  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: [
      {
        "@type": "Question",
        name: `How can I consult an astrologer or tarot reader in ${cityName}?`,
        answer: `You can connect instantly with verified human consultants or 24/7 AI spiritual guides on Zeal directly from ${cityName}. Readings can be conducted via live chat, audio, or instant AI analysis without traveling.`,
      },
      {
        "@type": "Question",
        name: `Are the consultations localized for ${cityName} time and planetary coordinates?`,
        answer: `Yes. All Vedic Kundali, Panchang, and planetary calculations automatically factor in the exact latitude, longitude, and timezone of ${cityName} for 100% calculation accuracy.`,
      },
      {
        "@type": "Question",
        name: `What languages are supported for consultations in ${cityName}?`,
        answer: `Consultants on Zeal support ${geo.languages.join(", ")}, ensuring you can communicate comfortably in your native tongue.`,
      },
    ],
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(localBusinessSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }} />

      <Link
        href="/services"
        className="inline-flex items-center gap-2 text-sm text-[var(--color-muted-foreground)] hover:text-[var(--color-primary)] mb-6"
      >
        <ArrowLeft size={14} /> Back to all services
      </Link>

      <div className="mb-10 text-center md:text-left">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--color-primary)]/10 text-[var(--color-primary)] text-xs font-semibold mb-3">
          <MapPin size={12} /> {cityName}, {countryName} · Localized Consultations
        </div>
        <h1 className="text-3xl md:text-5xl font-black text-[var(--color-foreground)] tracking-tight">
          Spiritual & Astrology Services in {cityName}
        </h1>
        <p className="text-base text-[var(--color-muted-foreground)] mt-3 max-w-3xl">
          Connect with top-rated Vedic astrologers, intuitive tarot readers, Reiki healers, and 24/7 AI consultants tailored for seekers in {cityName}, {countryName}. Available in {geo.languages.join(", ")}.
        </p>
      </div>

      {/* Featured Instant Services in City */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-12">
        <div className="p-6 rounded-2xl bg-[var(--color-card)] border border-[var(--color-border)] shadow-sm hover:border-[var(--color-primary)] transition-all">
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center mb-4">
            <Sparkles size={20} />
          </div>
          <h2 className="text-lg font-bold mb-2">Free Janam Kundali ({cityName})</h2>
          <p className="text-sm text-[var(--color-muted-foreground)] mb-4">
            Instant Vedic birth chart matching the precise coordinates and timezone of {cityName}.
          </p>
          <Link href="/services/kundali" className="text-sm font-semibold text-[var(--color-primary)] hover:underline inline-flex items-center gap-1">
            Calculate Chart &rarr;
          </Link>
        </div>

        <div className="p-6 rounded-2xl bg-[var(--color-card)] border border-[var(--color-border)] shadow-sm hover:border-[var(--color-primary)] transition-all">
          <div className="w-10 h-10 rounded-xl bg-purple-500/10 text-purple-500 flex items-center justify-center mb-4">
            <Star size={20} />
          </div>
          <h2 className="text-lg font-bold mb-2">AI Tarot Card Reading</h2>
          <p className="text-sm text-[var(--color-muted-foreground)] mb-4">
            Draw 3 cards or Celtic cross with deep archetypal insights for love, career & destiny in {cityName}.
          </p>
          <Link href="/services/tarot" className="text-sm font-semibold text-[var(--color-primary)] hover:underline inline-flex items-center gap-1">
            Draw Cards &rarr;
          </Link>
        </div>

        <div className="p-6 rounded-2xl bg-[var(--color-card)] border border-[var(--color-border)] shadow-sm hover:border-[var(--color-primary)] transition-all">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center mb-4">
            <Users size={20} />
          </div>
          <h2 className="text-lg font-bold mb-2">Verified Guides ({countryName})</h2>
          <p className="text-sm text-[var(--color-muted-foreground)] mb-4">
            Browse verified astrologers and therapists experienced with diaspora & regional cultural context.
          </p>
          <Link href="/explore" className="text-sm font-semibold text-[var(--color-primary)] hover:underline inline-flex items-center gap-1">
            Find Consultants &rarr;
          </Link>
        </div>
      </div>

      {/* Popular Consultation Focus Areas */}
      <div className="mb-12">
        <h2 className="text-2xl font-bold tracking-tight mb-4">Trending Spiritual Focus in {cityName}</h2>
        <div className="flex flex-wrap gap-2">
          {cityData.popularServices.map((serviceSlug) => (
            <Link
              key={serviceSlug}
              href={`/services/${serviceSlug}`}
              className="px-4 py-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-card)] hover:border-[var(--color-primary)] hover:text-[var(--color-primary)] text-sm font-medium transition-colors"
            >
              {serviceSlug.replace(/-/g, " ").toUpperCase()} in {cityName}
            </Link>
          ))}
          <Link
            href="/ai-astrologers"
            className="px-4 py-2 rounded-xl border border-[var(--color-primary)] bg-[var(--color-primary)]/10 text-[var(--color-primary)] text-sm font-medium"
          >
            24/7 AI Consultants
          </Link>
        </div>
      </div>

      {/* Global Geo Cross-Linking for SEO Crawlers */}
      <div className="p-6 rounded-2xl bg-[var(--color-muted)]/40 border border-[var(--color-border)]">
        <h2 className="text-sm font-semibold text-[var(--color-foreground)] mb-3 flex items-center gap-2">
          <Globe size={16} /> Consultations in Other Major Cities ({countryName} & Global)
        </h2>
        <div className="flex flex-wrap gap-2 text-xs text-[var(--color-muted-foreground)]">
          {geo.cities.map((c) => (
            <Link
              key={c.slug}
              href={`/astrology/${country.toLowerCase()}/${c.slug}`}
              className={`px-3 py-1 rounded-md border ${c.slug === city.toLowerCase() ? "border-[var(--color-primary)] text-[var(--color-primary)]" : "border-[var(--color-border)] hover:border-[var(--color-primary)]"}`}
            >
              {c.name}
            </Link>
          ))}
          {Object.entries(GEO_TARGETS)
            .filter(([k, target]) => k !== country.toLowerCase() && target.cities.length > 0)
            .map(([cCode, cTarget]) => {
              const firstCity = cTarget.cities[0];
              if (!firstCity) return null;
              return (
                <Link
                  key={cCode}
                  href={`/astrology/${cCode}/${firstCity.slug}`}
                  className="px-3 py-1 rounded-md border border-[var(--color-border)] hover:border-[var(--color-primary)] hover:text-[var(--color-primary)]"
                >
                  {cTarget.country} ({firstCity.name})
                </Link>
              );
            })}
        </div>
      </div>
    </div>
  );
}
