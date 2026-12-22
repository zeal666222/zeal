// ============================================================================
// Western Natal Chart
// ============================================================================
// Computes a tropical natal chart with planets, houses, and aspects.
// Supports Placidus, Whole Sign, Koch, and Equal house systems.
// ============================================================================

import * as Astronomy from "astronomy-engine";
import type {
  BirthData, WesternNatalChart, PlanetPosition, HouseCusp,
  Aspect, HouseSystem, WesternPlanet, ZodiacSign,
} from "../types";
import { ZODIAC_SIGNS, WESTERN_PLANETS } from "../types";
import { getWesternPlanetPositions, getAstroTime } from "../utils/ephemeris";
import { computeHouses, getHouseForPlanet, computeAscendant, computeMC, computeLST, apparentObliquity, toJulianDate } from "../utils/houses";
import { computeAllAspects } from "../utils/aspects";
import { degreesToSignDeg, getNakshatra, parseBirthDateTime } from "../vedic/rashi";

/**
 * Compute a Western tropical natal chart.
 */
export function computeWesternNatalChart(
  birthData: BirthData,
  houseSystem: HouseSystem = "placidus",
  resolvedUtc?: Date
): WesternNatalChart {
  const dateTime = resolvedUtc ?? parseBirthDateTime(birthData);
  const time = getAstroTime(dateTime);

  // Compute Local Sidereal Time
  const lst = computeLST(dateTime, birthData.birthPlace.lng);

  // Compute MC and Ascendant (tropical, no ayanamsa correction) with the true obliquity of the date, as the progressed
  // chart already does; Placidus needs the same RAMC and obliquity for its intermediate cusps.
  const obliquity = apparentObliquity(toJulianDate(dateTime));
  const mcDegree = computeMC(lst, obliquity);
  const ascDegree = computeAscendant(lst, birthData.birthPlace.lat, obliquity);

  // Compute houses (Placidus throws HouseSystemUnavailableError inside the polar circles)
  const houses = computeHouses(ascDegree, mcDegree, birthData.birthPlace.lat, houseSystem, { ramc: lst, obliquity });

  // Get tropical planet positions
  const planetStates = getWesternPlanetPositions(time);

  // Build planet positions array
  const planets: PlanetPosition[] = [];
  for (const planetName of WESTERN_PLANETS) {
    const state = planetStates.get(planetName);
    if (!state) continue;

    const { sign, signIndex, degree, minute, second } = degreesToSignDeg(state.longitude);
    const house = getHouseForPlanet(state.longitude, houses);

    planets.push({
      planet: planetName,
      sign,
      signIndex,
      degree,
      minute,
      second,
      absoluteDegree: state.longitude,
      house,
      isRetrograde: state.isRetrograde,
    });
  }

  // Compute aspects between all planets
  const planetData = planets.map(p => ({ name: p.planet, longitude: p.absoluteDegree }));
  const aspects = computeAllAspects(planetData);

  // Build ascendant
  const ascData = degreesToSignDeg(ascDegree);
  const ascendant: HouseCusp = {
    house: 1,
    sign: ascData.sign,
    signIndex: ascData.signIndex,
    degree: ascDegree,
  };

  return {
    type: "western",
    chartName: "Natal Chart",
    birthData,
    planets,
    houses,
    ascendant,
    aspects,
    houseSystem,
    computedAt: new Date().toISOString(),
  };
}
