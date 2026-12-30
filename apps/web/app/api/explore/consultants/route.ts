import { NextResponse } from "next/server";
import { createAdminClient } from "@zeal/database/server";
import { loadLiveHumanDirectory } from "@/lib/services/live-human-directory";
import { filterDirectoryRows, searchEligibleDirectory } from "@/lib/services/human-directory-eligibility";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

interface SearchRow {
  id: string;
  userId: string;
  name: string | null;
  username: string | null;
  avatar_url: string | null;
  is_online: boolean | null;
  category: string | null;
  perMinuteRate: number | null;
  rating: number | null;
  sparkScore: number | null;
  isVerified: boolean | null;
  isActive: boolean | null;
  status: string | null;
  subdomain: string | null;
  subdomainActive: boolean | null;
  specialties: string[] | null;
  languages: string[] | null;
  bio: string | null;
  totalConsultations: number | null;
  service_slugs: string[] | null;
  category_ids: string[] | null;
  isAI: boolean | null;
}

const SEARCH_STOP_WORDS = new Set([
  "a", "an", "and", "are", "for", "find", "give", "guide", "guides",
  "i", "in", "me", "my", "of", "please", "the", "to", "want", "with",
]);

const SEARCH_CATEGORY_ALIASES: Record<string, string> = {
  astrology: "astrology",
  astrologer: "astrology",
  horoscope: "astrology",
  horoscopes: "astrology",
  jyotish: "astrology",
  jyotisha: "astrology",
  kundali: "astrology",
  kundli: "astrology",
  rashifal: "astrology",
  tarot: "tarot",
  numerology: "numerology",
  numerologist: "numerology",
  vedic: "astrology",
  palmistry: "palmistry",
  palmist: "palmistry",
  therapy: "therapy",
  therapist: "therapy",
  psychologist: "therapy",
  wellness: "wellness",
  coach: "life-coaching",
  coaching: "life-coaching",
  healer: "energy-healing",
  healing: "energy-healing",
  reiki: "energy-healing",
  meditation: "meditation",
  mindfulness: "meditation",
  yoga: "yoga",
  psychic: "psychic",
  clairvoyance: "clairvoyance",
  clairvoyant: "clairvoyance",
  dream: "dreams",
  dreams: "dreams",
  angel: "angels",
  angels: "angels",
  aura: "aura",
  relationship: "relationship-coaching",
  health: "health-coaching",
  business: "business-coaching",
};

const LEGACY_CATEGORY_VALUES: Record<string, string> = {
  astrology: "ASTROLOGER",
  tarot: "TAROT",
  numerology: "NUMEROLOGIST",
  palmistry: "PALMIST",
  therapy: "PSYCHOLOGIST",
  "spiritual-coaching": "SPIRITUAL_GUIDE",
  "life-coaching": "LIFE_COACH",
  yoga: "YOGA_INSTRUCTOR",
  "feng-shui": "VASTU",
  massage: "MASSAGE",
  psychic: "PSYCHIC",
  clairvoyance: "CLAIRVOYANT",
};

function getSearchTerms(query: string): string[] {
  return [...new Set(
    query.toLowerCase().split(/[^a-z0-9]+/).filter((term) =>
      term.length >= 3 && !SEARCH_STOP_WORDS.has(term),
    ),
  )].slice(0, 5);
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const limitParam = Number(url.searchParams.get("limit") ?? 40);
    const offsetParam = Number(url.searchParams.get("offset") ?? 0);
    const limit = Number.isSafeInteger(limitParam) ? Math.min(Math.max(limitParam, 1), 100) : 40;
    const offset = Number.isSafeInteger(offsetParam) ? Math.max(offsetParam, 0) : 0;
    const online = url.searchParams.get("online") === "true";
    const service = url.searchParams.get("service");
    const liveHumans = async () => NextResponse.json({
      success: true, ...await loadLiveHumanDirectory({ limit, offset, online, service: service ?? undefined }), source: "live-human",
    }, { headers: { "Cache-Control": "no-store" } });
    if (url.searchParams.get("human") === "true") return await liveHumans();

    const admin = createAdminClient();

    const filters: Record<string, unknown> = {};
    const category = url.searchParams.get("category");
    const search = url.searchParams.get("q");
    const sort = url.searchParams.get("sort");
    const minRating = url.searchParams.get("minRating");
    const maxRate = url.searchParams.get("maxRate");

    if (category) filters.category = category;
    if (service) filters.service = service;
    if (search) filters.q = search;
    if (sort) filters.sort = sort;
    if (minRating) filters.minRating = Number(minRating);
    if (maxRate) filters.maxRate = Number(maxRate);
    if (url.searchParams.get("online") === "true") filters.online = true;

    filters.limit = limit;
    filters.offset = offset;

    let payload;
    try {
      payload = await searchEligibleDirectory<SearchRow>(admin, filters, limit, offset);
    } catch (error) {
      if (!category && !service && !search && !sort && !minRating && !maxRate) return await liveHumans();
      throw error;
    }

    if (category && (payload.total ?? payload.consultants?.length ?? 0) === 0) {
      const legacyCategory = LEGACY_CATEGORY_VALUES[category.toLowerCase()];
      if (legacyCategory) {
        const categoryPayload = await searchEligibleDirectory<SearchRow>(
          admin, { ...filters, category: legacyCategory }, limit, offset,
        );
        if (categoryPayload.total > 0) payload = categoryPayload;
      }
    }

    if (search?.trim() && (payload.total ?? payload.consultants?.length ?? 0) === 0) {
      const terms = getSearchTerms(search);
      const normalizedSearch = search.trim().toLowerCase();
      const shouldSearchTerms =
        terms.length > 0 && (terms.length > 1 || terms[0] !== normalizedSearch);
      if (terms.length > 0) {
        const categoryIds = category
          ? []
          : [...new Set(
              terms
                .map((term) => SEARCH_CATEGORY_ALIASES[term])
                .filter((categoryId): categoryId is string => Boolean(categoryId)),
            )];
        const textResults = shouldSearchTerms
          ? await Promise.all(terms.map((term) =>
              admin.rpc("search_consultants", {
                p_filters: { ...filters, q: term, limit: 100, offset: 0 },
              }),
            ))
          : [];
        const failedTextSearch = textResults.find((result) => result.error);
        if (failedTextSearch?.error) {
          console.error("[explore/consultants] token search failed:", failedTextSearch.error.message);
          return NextResponse.json(
            { success: false, error: "Directory temporarily unavailable." },
            { status: 503, headers: { "Cache-Control": "no-store, max-age=0" } },
          );
        }
        const matches = new Map<string, SearchRow>();
        for (const result of textResults) {
          const termPayload = result.data as { consultants?: SearchRow[] } | null;
          for (const consultant of termPayload?.consultants ?? []) {
            if (!matches.has(consultant.id)) matches.set(consultant.id, consultant);
          }
        }

        if (matches.size === 0 && terms.some((t) => ["islamic", "muslim", "christian", "vedic"].includes(t))) {
          const { data: fullData } = await admin.rpc("search_consultants", {
            p_filters: { ...filters, q: null, category: null, limit: 100, offset: 0 },
          });
          const fullRows = ((fullData as { consultants?: SearchRow[] } | null)?.consultants ?? []);
          const TRADITION_KEYWORDS: Record<string, string[]> = {
            islamic: ["islam", "islamic", "muslim", "sufi", "arabic", "quran", "istikhara", "ruqyah", "fatima", "zara", "aisha", "omar", "ali", "tariq", "amira", "yasmin", "imran"],
            muslim: ["islam", "islamic", "muslim", "sufi", "arabic", "quran", "istikhara", "ruqyah", "fatima", "zara", "aisha", "omar", "ali", "tariq", "amira", "yasmin", "imran"],
            christian: ["christian", "biblical", "bible", "prayer", "angel", "jesus", "faith", "grace", "pastor", "spiritual", "mary", "joseph", "david", "john", "peter", "esther", "elijah", "ruth"],
            vedic: ["vedic", "jyotish", "jyotisha", "kundali", "kundli", "hindu", "sanskrit", "nakshatra", "vastu", "rashifal", "panchang"],
          };
          const wanted = [...new Set(terms.flatMap((t) => TRADITION_KEYWORDS[t] ?? [t]))];
          for (const c of fullRows) {
            const hay = [
              c.name ?? "",
              c.bio ?? "",
              c.category ?? "",
              ...(c.specialties ?? []),
              ...(c.languages ?? []),
              ...(c.service_slugs ?? []),
            ].join(" ").toLowerCase();
            if (wanted.some((kw) => hay.includes(kw))) {
              matches.set(c.id, c);
            }
          }
        }

        if (matches.size === 0 && categoryIds.length > 0) {
          const categoryResults = await Promise.all(categoryIds.map((categoryId) =>
            admin.rpc("search_consultants", {
              p_filters: {
                ...filters,
                q: null,
                category: categoryId,
                limit: 100,
                offset: 0,
              },
            }),
          ));
          const failedCategorySearch = categoryResults.find((result) => result.error);
          if (failedCategorySearch?.error) {
            console.error("[explore/consultants] category search failed:", failedCategorySearch.error.message);
            return NextResponse.json(
              { success: false, error: "Directory temporarily unavailable." },
              { status: 503, headers: { "Cache-Control": "no-store, max-age=0" } },
            );
          }
          for (const result of categoryResults) {
            const categoryPayload = result.data as { consultants?: SearchRow[] } | null;
            for (const consultant of categoryPayload?.consultants ?? []) {
              if (!matches.has(consultant.id)) matches.set(consultant.id, consultant);
            }
          }
        }

        const allMatches = await filterDirectoryRows(admin, [...matches.values()], online, service ?? undefined);
        payload = {
          consultants: allMatches.slice(offset, offset + limit),
          total: allMatches.length,
        };
      }
    }

    return NextResponse.json({
      success: true,
      consultants: payload.consultants ?? [],
      total: payload.total ?? 0,
      source: "live",
    }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("[explore/consultants] unexpected:", err);
    return NextResponse.json(
      { success: false, error: "Failed to load consultants." },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
