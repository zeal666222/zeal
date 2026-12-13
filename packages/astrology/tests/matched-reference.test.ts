import { describe, expect, it } from "vitest";
import { computeDivisionalChart, computePanchanga, computeRashiChart, computeTransit,
  computeVimshottariDasha, computeWesternNatalChart, computeWesternTransit, resolveLocalBirthTime } from "../src";

const birth = { birthDate: "2024-01-01", birthTime: "05:30", timezone: "Asia/Kolkata",
  birthPlace: { lat: 28.6139, lng: 77.209 } };
const utc = new Date("2024-01-01T00:00:00Z");
// Swiss Ephemeris DE441, 2024-01-01 00:00 UT, geocentric zodiac, tropical and Lahiri.
// https://www.astro.com/swisseph/ae/2000/ae_2024.pdf#page=2
// https://www.astro.com/swisseph/slae50/slae__50_2000.pdf#page=146
const tropical = { Sun: 280 + 2 / 60 + 20 / 3600, Moon: 156, Jupiter: 35 + 35 / 60, Saturn: 333 + 15 / 60 };
const sidereal = { Sun: 255 + 50 / 60 + 53 / 3600, Moon: 131 + 48 / 60, Jupiter: 11 + 23 / 60, Saturn: 309 + 3 / 60 };
const nextTropical = { Sun: 281 + 3 / 60 + 29 / 3600, Moon: 167 + 49 / 60, Jupiter: 35 + 35 / 60, Saturn: 333 + 20 / 60 };
const nextSidereal = { Sun: 256 + 52 / 60 + 2 / 3600, Moon: 143 + 37 / 60, Jupiter: 11 + 24 / 60, Saturn: 309 + 9 / 60 };

describe("published ephemeris and convention reference", () => {
  it("uses the same UTC instant for the sidereal and tropical natal and transit positions", () => {
    expect(resolveLocalBirthTime({ date: birth.birthDate, time: birth.birthTime, zone: birth.timezone })).toMatchObject({
      status: "verified", value: { utc: utc.toISOString(), offsetSeconds: 19800 },
    });
    const instants = { birthUtc: utc, transitUtc: utc };
    const nextInstants = { birthUtc: utc, transitUtc: new Date("2024-01-02T00:00:00Z") };
    const pairs = [
      [computeRashiChart(birth).planets, sidereal],
      [computeWesternNatalChart(birth, "whole-sign").planets, tropical],
      [computeTransit(birth, "2024-01-01", instants).transitPlanets, sidereal],
      [computeWesternTransit(birth, "2024-01-01", instants).transitPlanets, tropical],
      [computeTransit(birth, "2024-01-02", nextInstants).transitPlanets, nextSidereal],
      [computeWesternTransit(birth, "2024-01-02", nextInstants).transitPlanets, nextTropical],
    ] as const;
    for (const [planets, reference] of pairs) {
      for (const [planet, expected] of Object.entries(reference)) {
        expect(Math.abs(planets.find(p => p.planet === planet)!.absoluteDegree - expected), planet).toBeLessThan(0.04);
      }
    }
  });

  it("maps the four independent sidereal longitudes to Parashari varga signs", () => {
    // BPHS ch. 6. Hand-counted signs from the source row, not engine-generated values.
    const signs = {
      2: ["Cancer", "Leo", "Leo", "Leo"], 3: ["Aries", "Sagittarius", "Leo", "Aquarius"],
      4: ["Gemini", "Scorpio", "Cancer", "Taurus"], 7: ["Pisces", "Libra", "Gemini", "Aries"],
      9: ["Leo", "Cancer", "Cancer", "Sagittarius"], 10: ["Taurus", "Scorpio", "Cancer", "Taurus"],
      12: ["Gemini", "Sagittarius", "Leo", "Taurus"],
    };
    for (const [division, expected] of Object.entries(signs)) {
      const chart = computeDivisionalChart(birth, Number(division), utc);
      expect(Object.keys(sidereal).map(planet => chart.planets.find(p => p.planet === planet)?.sign), division).toEqual(expected);
    }
  });

  it("checks Panchang and the birth Antardasha from the published Sun and Moon", () => {
    // Elongation 235.95° -> tithi 20 and karana 40. Sum 27.65° -> yoga 3.
    const dates = computePanchanga(birth, utc);
    expect(dates.tithi).toMatchObject({ number: 20, paksha: "Krishna" });
    expect(dates.karana).toMatchObject({ number: 40, name: "Taitila" });
    expect(dates.yoga).toMatchObject({ number: 3, name: "Ayushman" });
    expect(dates.nakshatra.name).toBe("Magha");
    // The Moon is 11°48′ into Magha. This is about 88.5% through Ketu.
    // In Ketu, Mercury starts after 103/120 of the period. No earlier child survives birth.
    const [first] = computeVimshottariDasha(birth, utc).allMahardashas;
    expect(first?.planet).toBe("Ketu");
    expect(first?.subPeriods?.map(period => period.planet)).toEqual(["Mercury"]);
    expect(first!.durationYears).toBeCloseTo(0.805, 2);
  });
});
