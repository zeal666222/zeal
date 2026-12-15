// ZEAL_FIX_PHASE2_EXPLORE
// Reads from the materialized view via search_consultants RPC.
// Falls back to the legacy path if the RPC isn't deployed yet.
import { NextResponse } from "next/server";
import { createAdminClient } from "@zeal/database/server";
import { loadLiveHumanDirectory } from "@/lib/services/live-human-directory";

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

interface RawLegacyRow {
  id: string;
  category: string | null;
  specialties: string[] | null;
  languages: string[] | null;
  bio: string | null;
  perMinuteRate: number | null;
  rating: number | null;
  totalConsultations: number | null;
  sparkScore: number | null;
  isActive: boolean | null;
  isVerified: boolean | null;
  subdomain: string | null;
  user:
    | {
        id: string;
        name: string | null;
        username: string | null;
        avatar_url: string | null;
        is_online: boolean | null;
      }
    | Array<{
        id: string;
        name: string | null;
        username: string | null;
        avatar_url: string | null;
        is_online: boolean | null;
      }>
    | null;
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

    const { data, error } = await admin.rpc("search_consultants", {
      p_filters: filters,
    });

    if (error && !category && !service && !search && !sort && !minRating && !maxRate) {
      return await liveHumans();
    }

    if (error) {
      const legacy = await admin
        .from("Consultant")
        .select(
          `id, category, specialties, languages, bio, "perMinuteRate",
           rating, "totalConsultations", "sparkScore", "isActive", "isVerified",
           subdomain, user:User!userId(id, name, username, avatar_url, is_online)`,
          { count: "exact" },
        )
        .eq("status", "VERIFIED")
        .eq("isActive", true)
        .order("sparkScore", { ascending: false })
        .range(
          Number(filters.offset),
          Number(filters.offset) + Number(filters.limit) - 1,
        );

      if (legacy.error) {
        console.error("[explore/consultants] search + legacy both failed:", error.message, legacy.error.message);
        return NextResponse.json(
          { success: false, error: "Directory temporarily unavailable." },
          { status: 503, headers: { "Cache-Control": "no-store, max-age=0" } },
        );
      }

      const rows = (legacy.data ?? []) as unknown as RawLegacyRow[];
      const consultants = rows.map((r) => {
        const u = Array.isArray(r.user) ? r.user[0] : r.user;
        return {
          id: r.id,
          userId: u?.id ?? "",
          name: u?.name ?? null,
          username: u?.username ?? null,
          avatar_url: u?.avatar_url ?? null,
          is_online: u?.is_online ?? false,
          category: r.category,
          perMinuteRate: r.perMinuteRate,
          rating: r.rating,
          sparkScore: r.sparkScore,
          isVerified: r.isVerified,
          isActive: r.isActive,
          status: "VERIFIED",
          subdomain: r.subdomain,
          subdomainActive: true,
          specialties: r.specialties,
          languages: r.languages,
          bio: r.bio,
          totalConsultations: r.totalConsultations,
          service_slugs: [],
          category_ids: [],
          isAI: false,
        } satisfies SearchRow;
      });

      return NextResponse.json({
        success: true,
        consultants,
        total: legacy.count ?? consultants.length,
        source: "fallback",
      }, {
        headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" },
      });
    }

    let payload = (data ?? {}) as {
      consultants?: SearchRow[];
      total?: number;
    };

    if (category && (payload.total ?? payload.consultants?.length ?? 0) === 0) {
      const legacyCategory = LEGACY_CATEGORY_VALUES[category.toLowerCase()];
      if (legacyCategory) {
        const categoryResult = await admin.rpc("search_consultants", {
          p_filters: { ...filters, category: legacyCategory },
        });
        if (categoryResult.error) {
          console.error("[explore/consultants] legacy category search failed:", categoryResult.error.message);
          return NextResponse.json(
            { success: false, error: "Directory temporarily unavailable." },
            { status: 503, headers: { "Cache-Control": "no-store, max-age=0" } },
          );
        }
        const categoryPayload = categoryResult.data as {
          consultants?: SearchRow[];
          total?: number;
        } | null;
        if ((categoryPayload?.total ?? categoryPayload?.consultants?.length ?? 0) > 0) {
          payload = categoryPayload ?? {};
        }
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

        const allMatches = [...matches.values()];
        const offset = Number(filters.offset);
        const limit = Number(filters.limit);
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
      source: "mv",
    }, {
      headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" },
    });
  } catch (err) {
    console.error("[explore/consultants] unexpected:", err);
    return NextResponse.json(
      { success: false, error: "Failed to load consultants." },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
