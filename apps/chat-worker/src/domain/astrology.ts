import { computeRashiChart, computeVimshottariDasha, computeWesternNatalChart } from "@zeal/astrology";
import { calendarDate, type CalculationResult } from "./result";

interface LocalBirthTime {
  date?: string;
  time?: string;
  zone?: string;
  precision?: "exact" | "approximate" | "unknown";
  fold?: "earlier" | "later";
}

const HOUR = 3_600_000;

// Derive distinct offsets around the instant, then round-trip each candidate.
// The ±36h window covers the offsets and DST/date-line changes used by tzdb.
export function resolveLocalBirthTime(input: LocalBirthTime): CalculationResult<{
  utc: string; offsetSeconds: number; zone: string; convention: "gregorian-iana-v1";
}> {
  if (input.precision === "approximate" || input.precision === "unknown") return { status: "uncertain", reason: "birth-time-uncertain" };
  if (!input.date || !input.time || !input.zone) return { status: "missing", reason: "date-time-zone-required" };
  const day = calendarDate(input.date);
  if (!day || !/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/u.test(input.time)) {
    return { status: "invalid", reason: "invalid-calendar-date-or-clock" };
  }
  if (!/^(?:UTC|[A-Za-z_+-]+(?:\/[A-Za-z0-9_+.-]+)+)$/u.test(input.zone) ||
      (input.fold !== undefined && input.fold !== "earlier" && input.fold !== "later")) {
    return { status: "invalid", reason: "invalid-zone-or-fold" };
  }
  let clock: Intl.DateTimeFormat;
  try {
    clock = new Intl.DateTimeFormat("en-GB", {
      timeZone: input.zone, calendar: "gregory", numberingSystem: "latn", hourCycle: "h23",
      year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
    });
  } catch (error) {
    return error instanceof RangeError ? { status: "invalid", reason: "unknown-iana-zone" }
      : { status: "failed", reason: "timezone-runtime-unavailable" };
  }
  try {
    const wall = Date.parse(input.date + "T" + (input.time.length === 5 ? input.time + ":00" : input.time) + "Z");
    const local = (timestamp: number) => {
      const parts = Object.fromEntries(clock.formatToParts(new Date(timestamp)).map(({ type, value }) => [type, value]));
      return Date.parse(parts.year.padStart(4, "0") + "-" + parts.month + "-" + parts.day
        + "T" + parts.hour + ":" + parts.minute + ":" + parts.second + "Z");
    };
    const offsets = new Set<number>();
    for (let hours = -36; hours <= 36; hours += 6) {
      const sample = wall + hours * HOUR;
      offsets.add(local(sample) - sample);
    }
    if ([...offsets].some((offset) => !Number.isFinite(offset))) return { status: "failed", reason: "timezone-runtime-unavailable" };
    const candidates = [...offsets].map((offset) => wall - offset)
      .filter((utc) => local(utc) === wall).sort((a, b) => a - b);
    if (!candidates.length) return { status: "invalid", reason: "nonexistent-local-time" };
    if (candidates.length > 1 && !input.fold) return { status: "uncertain", reason: "ambiguous-local-time" };
    const utc = input.fold === "later" ? candidates.at(-1)! : candidates[0]!;
    return { status: "verified", value: {
      utc: new Date(utc).toISOString(), zone: clock.resolvedOptions().timeZone,
      offsetSeconds: (wall - utc) / 1000, convention: "gregorian-iana-v1",
    } };
  } catch {
    return { status: "failed", reason: "timezone-runtime-unavailable" };
  }
}

interface LocalChartInput extends LocalBirthTime {
  latitude?: number;
  longitude?: number;
  method: string;
  asOf?: string;
}

export function calculateLocalAstrology(input: LocalChartInput) {
  if (input.method !== "vedic-lahiri" && input.method !== "western-tropical" && input.method !== "vimshottari") {
    return { status: "unsupported", reason: "chart-convention-not-implemented" } as const;
  }
  const instant = resolveLocalBirthTime(input);
  if (instant.status !== "verified") return instant;
  if (input.latitude === undefined || input.longitude === undefined) {
    return { status: "missing", reason: "coordinates-required" } as const;
  }
  if (!Number.isFinite(input.latitude) || !Number.isFinite(input.longitude)
      || Math.abs(input.latitude) > 90 || Math.abs(input.longitude) > 180) {
    return { status: "invalid", reason: "invalid-coordinates" } as const;
  }
  if (Math.abs(input.latitude) >= 66 || instant.value.utc < "1900-" || instant.value.utc >= "2101-") {
    return { status: "unsupported", reason: "outside-reviewed-chart-range" } as const;
  }
  const utc = new Date(instant.value.utc);
  const birth = {
    birthDate: instant.value.utc.slice(0, 10), birthTime: instant.value.utc.slice(11, 16), timezone: "UTC",
    birthPlace: { lat: input.latitude, lng: input.longitude },
  };
  try {
    const western = input.method === "western-tropical";
    const conventions = {
      engine: "Zeal astrology / Astronomy Engine", version: "9f-v1",
      zodiac: western ? "tropical" : "sidereal", ayanamsa: western ? null : "Lahiri",
      houses: "whole-sign", frame: "geocentric ecliptic of date",
    };
    if (input.method === "vimshottari") {
      const { allMahardashas } = computeVimshottariDasha(birth, utc);
      if (allMahardashas.length !== 9 || allMahardashas.some(({ durationYears }) => !Number.isFinite(durationYears))) {
        return { status: "failed", reason: "incomplete-period-sequence" } as const;
      }
      const periods = allMahardashas.map(({ planet, startDate, endDate, durationYears }) =>
        ({ planet, startDate, endDate, durationYears }));
      const asOf = input.asOf;
      if (asOf !== undefined && !calendarDate(asOf)) return { status: "invalid", reason: "invalid-as-of-date" } as const;
      if (asOf && periods.some((period, index) => index > 0 && period.startDate === asOf)) {
        return { status: "uncertain", reason: "transition-day-needs-finer-provenance" } as const;
      }
      const active = asOf === undefined ? undefined
        : periods.find(({ startDate, endDate }) => startDate <= asOf && asOf < endDate)?.planet;
      if (asOf && !active) return { status: "unsupported", reason: "outside-computed-sequence" } as const;
      return { status: "verified", value: { kind: "dasha", conventions: {
        ...conventions, yearDays: 365.25, labelResolution: "UTC calendar date",
      }, periods, active } } as const;
    }
    const chart = western ? computeWesternNatalChart(birth, "whole-sign", utc) : computeRashiChart(birth, utc);
    // The engine's nodes are convention-dependent formulae. This interface only
    // releases the seven shared ephemeris bodies with a known local computation.
    const bodies = new Set(["Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn"]);
    const planets = chart.planets.filter(({ planet }) => bodies.has(planet)).map(({ planet, absoluteDegree, house, sign, nakshatra, nakshatraPada }) =>
      ({ planet, longitude: absoluteDegree, house, sign, nakshatra, nakshatraPada }));
    if (planets.length !== 7 || chart.houses.length !== 12 || !Number.isFinite(chart.ascendant.degree)
      || planets.some(({ longitude, house }) => !Number.isFinite(longitude) || !(house >= 1 && house <= 12))) {
      return { status: "failed", reason: "incomplete-ephemeris" } as const;
    }
    return { status: "verified", value: { kind: "chart", conventions, planets, houses: chart.houses,
      ascendant: chart.ascendant, ayanamsaDegrees: "ayanamsa" in chart ? chart.ayanamsa : null } } as const;
  } catch {
    return { status: "failed", reason: "local-engine-unavailable" } as const;
  }
}
