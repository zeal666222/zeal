import { GAZETTEER } from "@zeal/astrology";

// ISO 3166-1 alpha-2 → IANA zone for countries that use one civil zone nationwide.
const SINGLE_ZONE: Record<string, string> = {
  in: "Asia/Kolkata", np: "Asia/Kathmandu", lk: "Asia/Colombo", bd: "Asia/Dhaka", pk: "Asia/Karachi", bt: "Asia/Thimphu",
  mv: "Indian/Maldives", af: "Asia/Kabul", ae: "Asia/Dubai", sa: "Asia/Riyadh", qa: "Asia/Qatar", kw: "Asia/Kuwait",
  bh: "Asia/Bahrain", om: "Asia/Muscat", ir: "Asia/Tehran", iq: "Asia/Baghdad", jo: "Asia/Amman", lb: "Asia/Beirut",
  il: "Asia/Jerusalem", tr: "Europe/Istanbul", cn: "Asia/Shanghai", hk: "Asia/Hong_Kong", tw: "Asia/Taipei",
  jp: "Asia/Tokyo", kr: "Asia/Seoul", sg: "Asia/Singapore", my: "Asia/Kuala_Lumpur", th: "Asia/Bangkok",
  vn: "Asia/Ho_Chi_Minh", ph: "Asia/Manila", mm: "Asia/Yangon", kh: "Asia/Phnom_Penh",
  gb: "Europe/London", ie: "Europe/Dublin", fr: "Europe/Paris", de: "Europe/Berlin", it: "Europe/Rome",
  nl: "Europe/Amsterdam", be: "Europe/Brussels", ch: "Europe/Zurich", at: "Europe/Vienna", se: "Europe/Stockholm",
  no: "Europe/Oslo", dk: "Europe/Copenhagen", fi: "Europe/Helsinki", pl: "Europe/Warsaw", cz: "Europe/Prague",
  gr: "Europe/Athens", hu: "Europe/Budapest", ro: "Europe/Bucharest", ua: "Europe/Kyiv",
  eg: "Africa/Cairo", ng: "Africa/Lagos", ke: "Africa/Nairobi", za: "Africa/Johannesburg", gh: "Africa/Accra",
  et: "Africa/Addis_Ababa", tz: "Africa/Dar_es_Salaam", ug: "Africa/Kampala", ma: "Africa/Casablanca",
  nz: "Pacific/Auckland", fj: "Pacific/Fiji", ar: "America/Argentina/Buenos_Aires", co: "America/Bogota",
  pe: "America/Lima", ve: "America/Caracas", jm: "America/Jamaica", tt: "America/Port_of_Spain",
};

const COUNTRY_CODES: Record<string, string> = {
  india: "in", usa: "us", "united states": "us", "united kingdom": "gb", uae: "ae", canada: "ca", australia: "au",
  russia: "ru", brazil: "br", mexico: "mx", indonesia: "id", spain: "es", portugal: "pt", chile: "cl", kazakhstan: "kz",
};

const validZone = (zone: string) => {
  try { new Intl.DateTimeFormat("en", { timeZone: zone }); return true; } catch { return false; }
};

function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number) {
  const rad = Math.PI / 180;
  const a = Math.sin((lat2 - lat1) * rad / 2) ** 2
    + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin((lng2 - lng1) * rad / 2) ** 2;
  return 12_742 * Math.asin(Math.sqrt(a));
}

/**
 * A civil IANA zone for a geocoded place, or null when it cannot be known reliably.
 * Never falls back to a longitude band (Etc/GMT±n): that ignores daylight saving and
 * political zones and would silently shift the ascendant.
 */
export function ianaZoneFor(countryCode: string | undefined, country: string | undefined, lat: number, lng: number) {
  const code = (countryCode?.toLowerCase() || COUNTRY_CODES[country?.toLowerCase().trim() ?? ""] || "").slice(0, 2);
  if (!code) return null;
  const single = SINGLE_ZONE[code];
  if (single) return validZone(single) ? single : null;
  // Multi-zone countries: borrow the zone of the nearest known city in the same country, if close.
  const sameCountry = GAZETTEER.filter((entry) => (COUNTRY_CODES[entry.country.toLowerCase()] ?? "") === code);
  let best: { tz: string; km: number } | null = null;
  for (const entry of sameCountry) {
    const km = distanceKm(lat, lng, entry.lat, entry.lng);
    if (!best || km < best.km) best = { tz: entry.tz, km };
  }
  return best && best.km <= 300 && validZone(best.tz) ? best.tz : null;
}
