// ============================================================================
// Secondary Progressions
// ============================================================================
// In secondary progressions, each day after birth corresponds to one year of life.
// The progressed chart shows the inner psychological evolution.
// ============================================================================

import type { BirthData, ProgressionData, PlanetPosition, HouseCusp } from "../types";
import { WESTERN_PLANETS } from "../types";
import { getWesternPlanetPositions, getAstroTime } from "../utils/ephemeris";
import { computeHouses, computeAscendant, computeMC, computeLST, apparentObliquity, toJulianDate, getHouseForPlanet } from "../utils/houses";
import { degreesToSignDeg } from "../vedic/rashi";
import { parseBirthDateTime } from "../vedic/rashi";
import { resolveLocalBirthTime } from "../utils/local-birth-time";

/**
 * Compute secondary progressions for a given date.
 * The progressed date = birth date + (target date - birth date) mapped 1 day = 1 year
 */
export function computeProgressions(
  birthData: BirthData,
  targetDate: string,
  houseSystem: "placidus" | "whole-sign" | "koch" | "equal" = "placidus"
): ProgressionData {
  const birthDate = parseBirthDateTime(birthData);
  const targetInstant = resolveLocalBirthTime({ date: targetDate, time: "12:00", zone: birthData.timezone });
  if (targetInstant.status !== "verified") throw new Error("Invalid progression target: " + targetInstant.reason);
  const target = new Date(targetInstant.value.utc);

  // Calculate the number of days between birth and target
  const diffMs = target.getTime() - birthDate.getTime();
  const diffDays = diffMs / (1000 * 60 * 60 * 24);

  // Convert elapsed tropical years to ephemeris days.
  // (1 day after birth = 1 year of life)
  if (!Number.isFinite(diffDays) || diffDays < 0) throw new Error("Invalid progression target");
  const progressedDate = new Date(birthDate.getTime() + diffDays / 365.2425 * 86_400_000);
  const progressedTime = getAstroTime(progressedDate);

  // Compute progressed planet positions
  const planetStates = getWesternPlanetPositions(progressedTime);
  const progressedPlanets: PlanetPosition[] = [];

  for (const planetName of WESTERN_PLANETS) {
    const state = planetStates.get(planetName);
    if (!state) continue;

    const { sign, signIndex, degree, minute, second } = degreesToSignDeg(state.longitude);

    progressedPlanets.push({
      planet: planetName,
      sign,
      signIndex,
      degree,
      minute,
      second,
      absoluteDegree: state.longitude,
      house: 0,
      isRetrograde: state.isRetrograde,
    });
  }

  // Compute progressed houses (using the progressed date's sidereal time)
  const lst = computeLST(progressedDate, birthData.birthPlace.lng);
  const obliquity = apparentObliquity(toJulianDate(progressedDate));
  const mcDegree = computeMC(lst, obliquity);
  const ascDegree = computeAscendant(lst, birthData.birthPlace.lat, obliquity);
  const houses = computeHouses(ascDegree, mcDegree, birthData.birthPlace.lat, houseSystem, { ramc: lst, obliquity });

  for (const planet of progressedPlanets) {
    planet.house = getHouseForPlanet(planet.absoluteDegree, houses);
  }

  const ascData = degreesToSignDeg(ascDegree);
  const progressedAscendant: HouseCusp = {
    house: 1,
    sign: ascData.sign,
    signIndex: ascData.signIndex,
    degree: ascDegree,
  };

  return {
    date: targetDate,
    progressedPlanets,
    progressedAscendant,
    progressedHouses: houses,
  };
}
