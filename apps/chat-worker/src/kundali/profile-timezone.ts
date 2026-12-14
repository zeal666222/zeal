/**
 * Completes the IANA timezone of a saved birthplace that arrived without one.
 *
 * Onboarding and the web place picker send the place name and coordinates but no timezone, and
 * the Worker used to derive one only for the ~120 bundled gazetteer cities. Every other place
 * (Meerut, Bulandshahr, most of the world) was saved with timezone = null, so no chart could be
 * verified and Kundali requests failed with "I couldn't verify the chart input".
 *
 * Order: bundled gazetteer → GeoNames table in this Worker's D1 → the existing country rule
 * (single-zone country, or the nearest known city in the same country within 300 km).
 * Never a longitude band. Coordinates the seeker selected are kept; a named match is used only
 * when it lies near them.
 */
import type { Env } from "../env";
import type { SeekerProfileRow } from "../seeker-profile";
import { ianaZoneFor } from "./geo-timezone";
import { lookupGeoNamesPlace, type GeoPlace } from "./geonames";
import { resolveIntakePlace } from "./private-intake";

const NEAR_DEGREES = 0.5;
const near = (place: { latitude: number; longitude: number }, lat?: number | null, lng?: number | null) =>
  lat == null || lng == null || (Math.abs(place.latitude - lat) <= NEAR_DEGREES && Math.abs(place.longitude - lng) <= NEAR_DEGREES);

export async function resolveProfileTimezone(env: Pick<Env, "DB" | "AI_CHAT_GEOCODER">, pob: string,
  latitude?: number | null, longitude?: number | null): Promise<string | null> {
  const bundled = resolveIntakePlace(pob);
  if (bundled && near(bundled, latitude, longitude)) return bundled.timezone;
  const geo = await lookupGeoNamesPlace(env, pob);
  const candidates: GeoPlace[] = geo.kind === "found" ? [geo.place] : geo.kind === "ambiguous" ? geo.options : [];
  const match = latitude != null && longitude != null
    ? candidates.find((place) => near(place, latitude, longitude))
    : geo.kind === "found" ? geo.place : undefined;
  if (match) return match.timezone;
  if (latitude == null || longitude == null) return null;
  const country = pob.split(",").map((part) => part.trim()).filter(Boolean).at(-1);
  return ianaZoneFor(undefined, country, latitude, longitude);
}

/**
 * Resolves a birthplace saved as text only (the registration form sends no coordinates or zone).
 * Bundled gazetteer → GeoNames in this Worker's D1. Never guessed: an ambiguous name returns its
 * options for the seeker to choose, and an unknown one returns "none".
 */
export async function resolveSavedPlace(env: Pick<Env, "DB" | "AI_CHAT_GEOCODER">, pob: string): Promise<
  { kind: "found"; place: GeoPlace } | { kind: "ambiguous"; options: GeoPlace[] } | { kind: "none" }> {
  const bundled = resolveIntakePlace(pob);
  if (bundled) return { kind: "found", place: bundled };
  const geo = await lookupGeoNamesPlace(env, pob);
  return geo.kind === "found" || geo.kind === "ambiguous" ? geo : { kind: "none" };
}

/** True when a saved birthplace lacks the coordinates or zone that every chart needs. */
export const needsPlaceRepair = (profile: SeekerProfileRow | null | undefined): profile is SeekerProfileRow =>
  Boolean(profile?.pob && (profile.latitude == null || profile.longitude == null || !profile.timezone));
