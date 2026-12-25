import { HouseSystemUnavailableError, computeDivisionalChart, computeNavamsaChart, computePanchanga, computeRashiChart, computeTransit,
  computeVimshottariDasha, computeWesternNatalChart, computeWesternTransit, resolveLocalBirthTime, ZODIAC_SIGNS } from "@zeal/astrology";
import type { NatalChart, PrivateChartFacts, PrivateKundaliChart } from "@zeal/astrology/types";
import type { Env } from "../env";
import { CALCULATED_CHART, birthProfileMatches, readSeekerProfile, type SeekerProfileRow } from "../seeker-profile";
import { resolvePrivateBirth } from "./service";
import { hasWesternPrivateChartTool, privateToolkitEnabled } from "./private-intake";
import { hasDualTraditionChart, usesPlacidusHouses, type ChartTradition } from "./chart-tradition";

const signExists = (sign: string) => ZODIAC_SIGNS.some((value) => value === sign);

function chartFacts(chart: NatalChart, count: number): PrivateChartFacts | null {
  if (!signExists(chart.ascendant.sign) || !Number.isFinite(chart.ascendant.degree)
    || (chart.type === "vedic" && !Number.isFinite(chart.ayanamsa)) || chart.houses.length !== 12 || chart.planets.length !== count
    || new Set(chart.houses.map(({ house }) => house)).size !== 12
    || new Set(chart.planets.map(({ planet }) => planet)).size !== count
    || chart.houses.some(({ house, sign }) => !Number.isInteger(house) || house < 1 || house > 12 || !signExists(sign))
    || chart.planets.some(({ house, sign, signIndex, degree, minute, second }) => !Number.isInteger(house) || house < 1 || house > 12
      || ZODIAC_SIGNS[signIndex] !== sign || !Number.isFinite(degree) || degree < 0 || degree >= 30
      || !Number.isInteger(minute) || minute < 0 || minute >= 60
      || !Number.isInteger(second) || second < 0 || second >= 60)) return null;
  return {
    ascendantSign: chart.ascendant.sign,
    ascendantDegree: Math.round((((chart.ascendant.degree % 30) + 30) % 30) * 100) / 100,
    houses: chart.houses.map(({ house, sign }) => ({ house, sign })),
    planets: chart.planets.map(({ planet, sign, signIndex, house, degree, minute, second, isRetrograde }) =>
      ({ planet, sign, signIndex, house, degree, minute, second, isRetrograde })),
  };
}

export const PRIVATE_VARGAS = [2, 3, 7, 10, 12] as const;

export async function buildPrivateKundali(env: Env, userId: string, row: SeekerProfileRow | null, consultantId = "",
  transitDate?: string, excludedDivisions: readonly number[] = [], tradition?: ChartTradition): Promise<PrivateKundaliChart | null> {
  if (!row || row.user_id !== userId || row.consultant_consent === 0 || !row.pob) return null;
  const resolved = resolvePrivateBirth(row);
  if (!resolved) return null;
  const { birthData, resolvedUtc } = resolved;
  const extended = privateToolkitEnabled(env);
  // A dual-tradition room calculates only the tradition the turn asked for (Western by default), each as its own snapshot.
  const dual = hasDualTraditionChart(consultantId) && privateToolkitEnabled(env);
  const western = dual ? tradition !== "vedic" : hasWesternPrivateChartTool(env, consultantId);
  if ((western || dual) && row.consultant_consent !== 1) return null;

  try {
    // Placidus where the room advertises it; inside the polar circles it is undefined, so that birth is calculated and
    // labelled whole-sign (never whole-sign cusps under the Placidus name).
    let placidus = western && usesPlacidusHouses(consultantId);
    let natal;
    try {
      natal = western ? computeWesternNatalChart(birthData, placidus ? "placidus" : "whole-sign", resolvedUtc) : computeRashiChart(birthData, resolvedUtc);
    } catch (error) {
      if (!(placidus && error instanceof HouseSystemUnavailableError)) throw error;
      placidus = false;
      natal = computeWesternNatalChart(birthData, "whole-sign", resolvedUtc);
    }
    const chart = chartFacts(natal, western ? 12 : 9);
    if (!chart) return null;
    const divisionalCharts: PrivateKundaliChart["divisionalCharts"] = [];
    const summaries: NonNullable<PrivateKundaliChart["summaries"]> = {};
    if (!western) {
      if (!excludedDivisions.includes(9)) {
        const navamsa = computeNavamsaChart(birthData, resolvedUtc);
        const d9 = chartFacts(navamsa, 9);
        if (!d9 || navamsa.divisionalNumber !== 9) return null;
        divisionalCharts.push({ division: 9, ...d9 });
      }
      const moon = natal.planets.find(({ planet }) => planet === "Moon");
      chart.nakshatra = moon?.nakshatra;
      if (moon?.nakshatra && moon.nakshatraPada && moon.nakshatraPada <= 4) {
        summaries.moon = { nakshatra: moon.nakshatra, pada: moon.nakshatraPada };
      }
      try {
        const { currentDasha, allMahardashas } = computeVimshottariDasha(birthData, resolvedUtc);
        const { mahadasha, antardasha, remainingYears } = currentDasha;
        const day = new Date().toISOString().slice(0, 10);
        const boundary = allMahardashas.some(md => [md, ...(md.subPeriods ?? [])]
          .some(p => p.startDate === day || p.endDate === day));
        if (!boundary && mahadasha.startDate < day && day < mahadasha.endDate
          && antardasha.startDate < day && day < antardasha.endDate && Number.isFinite(remainingYears)) {
          chart.dasha = { mahadasha: mahadasha.planet, antardasha: antardasha.planet, remaining: remainingYears };
          const subs = allMahardashas.flatMap((md) => (md.subPeriods ?? []).map((ad) => ({ md: md.planet, ad })));
          const index = subs.findIndex(({ md, ad }) => md === mahadasha.planet && ad.planet === antardasha.planet
            && ad.startDate === antardasha.startDate);
          const following = index >= 0 ? subs[index + 1] : undefined;
          summaries.periods = { date: day, mahadasha: mahadasha.planet, antardasha: antardasha.planet,
            ...(index >= 0 ? { antardashaEnds: antardasha.endDate } : {}),
            ...(following && following.ad.startDate === antardasha.endDate ? { next: { mahadasha: following.md,
              antardasha: following.ad.planet, starts: following.ad.startDate, ends: following.ad.endDate } } : {}) };
        }
      } catch {
        // A period calculation is independent of natal placements.
      }
      // The dual room's Parashari reading uses D1 and D9 only; the other vargas are not calculated for it.
      if (extended && !dual) {
        for (const division of PRIVATE_VARGAS) {
          if (excludedDivisions.includes(division)) continue;
          try {
            const candidate = computeDivisionalChart(birthData, division, resolvedUtc);
            const facts = candidate.divisionalNumber === division && chartFacts(candidate, 9);
            if (facts) divisionalCharts.push({ division, ...facts });
          } catch {
            // Leave the individual division unavailable.
          }
        }
        try {
          const { tithi, yoga, karana } = computePanchanga(birthData, resolvedUtc);
          if (tithi.name && yoga.name && karana.name) summaries.panchang = {
            tithi: tithi.name, paksha: tithi.paksha, yoga: yoga.name, karana: karana.name,
          };
        } catch {
          // Do not substitute placeholder times or approximate calendar entries.
        }
      }
    }
    if (extended && birthData.timezone) {
      const timezone = row.timezone ?? birthData.timezone;
      const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric",
        month: "2-digit", day: "2-digit" }).formatToParts(new Date()).map(({ type, value }) => [type, value]));
      const date = transitDate ?? `${parts.year}-${parts.month}-${parts.day}`;
      const at = resolveLocalBirthTime({ date, time: "12:00", zone: timezone });
      if (at.status === "verified" && at.value.utc >= "1900-" && at.value.utc < "2101-") {
        try {
          const instants = { birthUtc: resolvedUtc, transitUtc: new Date(at.value.utc) };
          const { transitPlanets } = western ? computeWesternTransit(birthData, date, instants) : computeTransit(birthData, date, instants);
          if (transitPlanets.length === (western ? 12 : 9) && transitPlanets.every(({ sign, absoluteDegree }) =>
            signExists(sign) && Number.isFinite(absoluteDegree))) {
            // Exclude the legacy Vedic aspect placeholders. Positions are independent.
            summaries.transit = { date, timezone, planets: transitPlanets.map(({ planet, sign }) => ({ planet, sign })) };
          }
        } catch {
          // No substitution for a failed ephemeris query.
        }
      }
    }

    const current = await readSeekerProfile(env, userId);
    if (!current || !birthProfileMatches(current, row)) return null;
    return {
      type: "kundali_chart",
      provenance: { ...CALCULATED_CHART,
        method: placidus ? "western-tropical-placidus" : western ? "western-tropical-whole-sign" : CALCULATED_CHART.method,
        ...(extended ? { version: "3" } : {}),
        node: "mean", timeConvention: "gregorian-iana-v1" },
      birth: { name: current.name, dob: birthData.birthDate, tob: birthData.birthTime, pob: row.pob },
      chart,
      divisionalCharts,
      ...(extended ? { summaries } : {}),
    };
  } catch {
    return null;
  }
}
