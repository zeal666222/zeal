/**
 * Worldwide birthplace resolution from the GeoNames "cities" export stored in D1
 * (migrations/013_geonames_places.sql, loaded by release/d1-013-geonames).
 *
 * - No third-party request at lookup time: the place text never leaves Zeal's D1.
 * - The IANA timezone comes from the GeoNames row, not from a longitude estimate.
 * - Ambiguous names (Springfield, Hyderabad PK/IN without the bundled entry) return
 *   options instead of a guess, unless one place clearly dominates.
 * - One bounded, indexed query per lookup (≤ 12 keys, LIMIT 60) plus a per-isolate cache,
 *   which keeps D1 rows read small. A missing or partial import returns "unavailable".
 *
 * Place data © GeoNames (https://www.geonames.org), licensed under CC BY 4.0.
 */
import type { Env } from "../env";

export const GEONAMES_ATTRIBUTION = "Place data © GeoNames (geonames.org), CC BY 4.0";

export type GeoPlace = { pob: string; latitude: number; longitude: number; timezone: string };
export type GeoLookup =
  | { kind: "found"; place: GeoPlace }
  | { kind: "ambiguous"; options: GeoPlace[] }
  | { kind: "none" }
  | { kind: "unavailable" };

type Row = {
  key: string; id: number; name: string; admin1_code: string; admin1_name: string; country_code: string;
  country_name: string; latitude: number; longitude: number; timezone: string; population: number;
};

export const geoNamesEnabled = (env: Pick<Env, "AI_CHAT_GEOCODER">) => env.AI_CHAT_GEOCODER === "geonames";

/** Must stay identical to normalizeKey() in release/d1-013-geonames/build-import.mjs. */
export function geoKey(value: string) {
  return value.normalize("NFKD").replace(/[̀-ͯ]/gu, "").toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").replace(/\s+/gu, " ").trim();
}

// Hints people write after a city name. Values are normalized admin1 or country names.
const REGION_ALIASES: Record<string, string[]> = {
  up: ["uttar pradesh"], "उत्तर प्रदेश": ["uttar pradesh"], यूपी: ["uttar pradesh"],
  mp: ["madhya pradesh"], "मध्य प्रदेश": ["madhya pradesh"], ap: ["andhra pradesh"], hp: ["himachal pradesh"],
  uk: ["united kingdom", "uttarakhand"], uttaranchal: ["uttarakhand"], tn: ["tamil nadu"], wb: ["west bengal"],
  mh: ["maharashtra"], महाराष्ट्र: ["maharashtra"], ka: ["karnataka"], kl: ["kerala"], gj: ["gujarat"],
  rj: ["rajasthan"], राजस्थान: ["rajasthan"], pb: ["punjab"], hr: ["haryana"], br: ["bihar"], बिहार: ["bihar"],
  od: ["odisha"], orissa: ["odisha"], jh: ["jharkhand"], cg: ["chhattisgarh"], ct: ["chhattisgarh"],
  ts: ["telangana"], tg: ["telangana"], as: ["assam"], ga: ["goa"], dl: ["delhi"], ncr: ["delhi"],
  दिल्ली: ["delhi"], "new delhi": ["delhi"], jk: ["jammu and kashmir"], "j k": ["jammu and kashmir"],
  india: ["india"], bharat: ["india"], भारत: ["india"], hindustan: ["india"],
  usa: ["united states"], us: ["united states"], america: ["united states"], "united states of america": ["united states"],
  england: ["united kingdom", "england"], scotland: ["united kingdom", "scotland"], wales: ["united kingdom", "wales"],
  britain: ["united kingdom"], "great britain": ["united kingdom"], "northern ireland": ["united kingdom"],
  uae: ["united arab emirates"], emirates: ["united arab emirates"],
};
const FILLER = /\b(?:district|distt|dist|city|town|village|zila|jila|tehsil|state|province|pradesh state|near)\b|ज़िला|जिला|शहर/gu;

const cache = new Map<string, { at: number; value: GeoLookup }>();
const CACHE_TTL_MS = 24 * 60 * 60_000;
const CACHE_MAX = 1000;

function validZone(zone: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

function label(row: Row) {
  return [...new Set([row.name, row.admin1_name, row.country_name].filter(Boolean))].join(", ").slice(0, 120);
}

const toPlace = (row: Row): GeoPlace => ({ pob: label(row), latitude: row.latitude, longitude: row.longitude, timezone: row.timezone });

/** Splits "Meerut, UP" / "Springfield Illinois USA" into (city key, region hint) pairs, longest city first. */
export function geoCandidates(text: string) {
  const parts = text.normalize("NFKC").split(/[,،、।]/u).map((part) => geoKey(part)).filter(Boolean);
  if (!parts.length) return [];
  if (parts.length > 1) {
    const hint = parts.slice(1).join(" ");
    const words = parts[0]!.split(" ");
    return words.map((_, index) => {
      const cut = words.length - index;
      return { key: words.slice(0, cut).join(" "), hint: [words.slice(cut).join(" "), hint].filter(Boolean).join(" ") };
    }).slice(0, 6);
  }
  const words = parts[0]!.split(" ").slice(0, 8);
  return words.map((_, index) => {
    const cut = words.length - index;
    return { key: words.slice(0, cut).join(" "), hint: words.slice(cut).join(" ") };
  }).slice(0, 6);
}

/** True when every word of the hint names this place's region or country (or is filler). */
export function hintMatches(row: Pick<Row, "admin1_code" | "admin1_name" | "country_code" | "country_name">, hint: string) {
  let rest = ` ${hint.replace(FILLER, " ")} `;
  if (!rest.trim()) return true;
  const accepted = new Set([geoKey(row.admin1_name), geoKey(row.country_name), row.country_code.toLowerCase()]);
  if (/^[A-Za-z]{2,3}$/u.test(row.admin1_code)) accepted.add(row.admin1_code.toLowerCase());
  const phrases = [...accepted, ...Object.entries(REGION_ALIASES)
    .filter(([, targets]) => targets.some((target) => accepted.has(target))).map(([alias]) => alias)]
    .filter(Boolean).sort((a, b) => b.length - a.length);
  for (const phrase of phrases) rest = rest.split(` ${phrase} `).join(" ");
  return !rest.trim();
}

/** Picks a result from rows already restricted to one key and a consistent hint. */
export function decide(rows: Row[]): GeoLookup {
  const distinct = new Map<string, Row>();
  for (const row of rows) {
    if (!Number.isFinite(row.latitude) || !Number.isFinite(row.longitude) || !validZone(row.timezone)) continue;
    const id = `${row.name}|${row.admin1_name}|${row.country_code}`.toLowerCase();
    const prior = distinct.get(id);
    if (!prior || row.population > prior.population) distinct.set(id, row);
  }
  const ranked = [...distinct.values()].sort((a, b) => b.population - a.population);
  const [top, second] = ranked;
  if (!top) return { kind: "none" };
  if (!second || top.population >= 100_000 && top.population >= second.population * 10) return { kind: "found", place: toPlace(top) };
  return { kind: "ambiguous", options: ranked.slice(0, 4).map(toPlace) };
}

export async function lookupGeoNamesPlace(env: Pick<Env, "DB" | "AI_CHAT_GEOCODER">, text: string): Promise<GeoLookup> {
  if (!geoNamesEnabled(env)) return { kind: "unavailable" };
  const candidates = geoCandidates(text).filter(({ key }) => key.length >= 2 && key.length <= 80);
  if (!candidates.length) return { kind: "none" };
  const cacheKey = candidates[0]!.key + "|" + candidates[0]!.hint;
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.value;
  const keys = [...new Set(candidates.map(({ key }) => key))].slice(0, 12);
  let rows: Row[];
  try {
    const result = await env.DB.prepare(
      `SELECT n.key AS key, p.id, p.name, p.admin1_code, p.admin1_name, p.country_code, p.country_name,
         p.latitude, p.longitude, p.timezone, p.population
       FROM geo_place_name n JOIN geo_place p ON p.id = n.place_id
       WHERE n.key IN (${keys.map(() => "?").join(", ")})
         AND EXISTS (SELECT 1 FROM geo_dataset WHERE status = 'complete')
       ORDER BY p.population DESC LIMIT 60`,
    ).bind(...keys).all<Row>();
    rows = result.results ?? [];
  } catch {
    return { kind: "unavailable" };
  }
  let value: GeoLookup = { kind: "none" };
  for (const { key, hint } of candidates) {
    const matched = rows.filter((row) => row.key === key);
    if (!matched.length) continue;
    const consistent = matched.filter((row) => hintMatches(row, hint));
    if (consistent.length) {
      value = decide(consistent);
      break;
    }
  }
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
  cache.set(cacheKey, { at: Date.now(), value });
  return value;
}
