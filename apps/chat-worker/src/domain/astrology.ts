import { computeRashiChart, computeVimshottariDasha, computeWesternNatalChart, resolveLocalBirthTime, type LocalBirthTime } from "@zeal/astrology";
import { calendarDate } from "./result";

export { resolveLocalBirthTime };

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
