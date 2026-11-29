import type { Metadata } from "next";
import { createAdminClient } from "@zeal/database/server";
import { PersonSchema, BreadcrumbSchema } from "@/components/seo/StructuredData";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const SITE_URL = "https://zealer.co.in";

interface AiConsultantRow {
  id: string;
  name: string;
  username: string | null;
  avatar: string | null;
  category: string;
  bio: string | null;
  rating: number;
  totalConsultations: number;
  specialties: string[] | null;
  experience: number;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const admin = createAdminClient();
  const { data } = await admin
    .from("AIConsultant")
    .select("id, name, username, bio, category, rating, totalConsultations, specialties")
    .eq("id", id)
    .maybeSingle();

  if (!data) return {};

  const cleanCategory = data.category.replace(/_/g, " ");
  const slug = data.username || data.id || id;
  const canonical = `${SITE_URL}/ai-astrologers/${slug}`;
  const title = `${data.name} — Free 24/7 AI ${cleanCategory} & Spiritual Guide | Zeal`;
  const description =
    data.bio ||
    `Chat with ${data.name}, an expert AI ${cleanCategory} on Zeal. Instant answers for birth charts, tarot spreads, remedies, love & career. Free 24/7 online consultation.`;

  const keywords = [
    data.name.toLowerCase(),
    `ai ${cleanCategory.toLowerCase()}`,
    `chat with ${data.name.toLowerCase()}`,
    "free ai astrologer",
    "online spiritual guide",
    ...(data.specialties || []).map((s: string) => s.toLowerCase()),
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
      type: "profile",
      images: [{ url: `${SITE_URL}/og-image.png`, width: 1200, height: 630, alt: `${data.name} AI Consultant` }],
    },
    twitter: { card: "summary_large_image", title, description, images: [`${SITE_URL}/og-image.png`] },
  };
}

export default async function AiConsultantDetailLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const admin = createAdminClient();
  const { data } = await admin
    .from("AIConsultant")
    .select("id, name, username, avatar, category, bio, rating, totalConsultations, specialties, experience")
    .eq("id", id)
    .maybeSingle();

  const slug = data?.username || data?.id || id;

  return (
    <>
      <BreadcrumbSchema
        items={[
          { name: "Home", url: "/" },
          { name: "AI Astrologers", url: "/ai-astrologers" },
          { name: data?.name || "Consultant", url: `/ai-astrologers/${slug}` },
        ]}
      />
      {data && (
        <PersonSchema
          name={data.name}
          description={data.bio || `${data.name}, AI ${data.category.replace(/_/g, " ")} consultant on Zeal`}
          url={`/ai-astrologers/${slug}`}
          image={data.avatar || undefined}
          jobTitle={`AI ${data.category.replace(/_/g, " ")}`}
          knowsAbout={data.specialties || undefined}
          rating={
            data.rating > 0
              ? { value: data.rating, count: data.totalConsultations }
              : undefined
          }
        />
      )}
      {children}
    </>
  );
}
