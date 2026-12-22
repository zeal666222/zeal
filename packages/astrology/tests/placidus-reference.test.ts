// Placidus accuracy against Swiss Ephemeris (Phase 3B). Reference values: tests/fixtures/swisseph-placidus.json, taken
// from swetest 3.02.00 (-eswe, -house<lng>,<lat>,P) on Astrodienst's public test page. Eleven births cover both
// hemispheres, the equator, latitudes up to 64°N/61°N/55°S and dates 1948–2033; one polar birth checks the refusal.
// Before this phase the package's "placidus" trisected ecliptic arcs and was off by up to 128.8°, with 98 of 110 planets
// in the wrong house; the expected-failure cases that recorded that defect are replaced by these assertions.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { computeHouses, computeWesternNatalChart, HouseSystemUnavailableError } from "../src";
import type { BirthData } from "../src/types";

type Fixture = { n: string; b: string; ut: string; lng: number; lat: number; polar?: boolean; asc: number; mc: number; armc: number;
  cusps?: number[]; planets?: Record<string, number> };
const { fixtures } = JSON.parse(readFileSync(new URL("./fixtures/swisseph-placidus.json", import.meta.url), "utf8")) as { fixtures: Fixture[] };
const arc = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
const utcOf = ({ b, ut }: Fixture) => {
  const [d, m, y] = b.split(".").map(Number);
  const [h, min] = ut.split(":").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!, h!, min!));
};
const chartOf = (fixture: Fixture, system: "placidus" | "whole-sign" = "placidus") => computeWesternNatalChart({
  name: fixture.n, birthDate: fixture.b, birthTime: fixture.ut, birthPlace: { lat: fixture.lat, lng: fixture.lng, name: fixture.n },
  timezone: "UTC",
} as BirthData, system, utcOf(fixture));
// Which reference house a reference longitude falls in (cusp i inclusive, cusp i+1 exclusive).
const referenceHouse = (longitude: number, cusps: number[]) =>
  cusps.findIndex((cusp, i) => (longitude - cusp + 360) % 360 < (cusps[(i + 1) % 12]! - cusp + 360) % 360) + 1;

const CUSP_TOLERANCE = 1 / 3600; // 1″ — observed worst case 0.4″
const ANGLE_TOLERANCE = 1 / 3600; // Ascendant and MC, observed worst case 0.2″

describe("Placidus against Swiss Ephemeris", () => {
  for (const fixture of fixtures.filter(({ polar }) => !polar)) {
    describe(`${fixture.n} (${fixture.lat}°, ${fixture.lng}°, ${fixture.b} ${fixture.ut} UT)`, () => {
      const chart = chartOf(fixture);
      const cusps = chart.houses.map(({ degree }) => degree);
      it("labels the chart Placidus", () => expect(chart.houseSystem).toBe("placidus"));
      it("matches all 12 cusps", () => cusps.forEach((cusp, i) =>
        expect(arc(cusp, fixture.cusps![i]!), `house ${i + 1}`).toBeLessThan(CUSP_TOLERANCE)));
      it("matches the Ascendant and Midheaven", () => {
        expect(arc(chart.ascendant.degree, fixture.asc)).toBeLessThan(ANGLE_TOLERANCE);
        expect(arc(cusps[0]!, fixture.asc)).toBeLessThan(ANGLE_TOLERANCE);
        expect(arc(cusps[9]!, fixture.mc)).toBeLessThan(ANGLE_TOLERANCE);
      });
      it("puts each opposite cusp exactly 180° away", () => {
        for (let i = 0; i < 6; i++) expect(arc(cusps[i + 6]!, cusps[i]! + 180)).toBeLessThan(1e-9);
      });
      it("advances in zodiac order with each cusp's sign taken from its own degree", () => {
        chart.houses.forEach(({ degree, signIndex }, i) => {
          const step = (cusps[(i + 1) % 12]! - degree + 360) % 360;
          expect(step).toBeGreaterThan(0);
          expect(step).toBeLessThan(180);
          expect(signIndex).toBe(Math.floor(degree / 30));
        });
      });
      it("assigns every planet to the same house as Swiss Ephemeris", () => {
        for (const [planet, longitude] of Object.entries(fixture.planets!)) {
          const placed = chart.planets.find((entry) => entry.planet === planet)!;
          expect(arc(placed.absoluteDegree, longitude), `${planet} longitude`).toBeLessThan(0.01);
          expect(placed.house, planet).toBe(referenceHouse(longitude, fixture.cusps!));
        }
      });
    });
  }

  it("refuses Placidus inside the polar circle instead of substituting another system", () => {
    const polar = fixtures.find(({ polar }) => polar)!;
    expect(() => chartOf(polar)).toThrow(HouseSystemUnavailableError);
    try { chartOf(polar); } catch (error) { expect((error as HouseSystemUnavailableError).reason).toBe("polar-latitude"); }
    // The same sky still has verified angles and whole-sign houses, labelled as whole-sign.
    const wholeSign = chartOf(polar, "whole-sign");
    expect(wholeSign.houseSystem).toBe("whole-sign");
    expect(arc(wholeSign.ascendant.degree, polar.asc)).toBeLessThan(ANGLE_TOLERANCE);
    for (const latitude of [66.6, -66.6, 80, -89.9]) {
      expect(() => computeHouses(10, 280, latitude, "placidus", { ramc: 279, obliquity: 23.44 })).toThrow(HouseSystemUnavailableError);
    }
    expect(() => computeHouses(10, 280, 66.5, "placidus", { ramc: 279, obliquity: 23.44 })).not.toThrow();
  });

  it("refuses the unverified Koch system instead of returning approximate cusps under its name", () => {
    // Swiss Ephemeris Koch for the Asha birth: cusp 2 229.78°, 3 259.11°; the old approximation was off by up to 128°.
    const asha = fixtures.find(({ n }) => n === "asha")!;
    expect(() => computeWesternNatalChart({ name: "a", birthDate: asha.b, birthTime: asha.ut,
      birthPlace: { lat: asha.lat, lng: asha.lng, name: "a" }, timezone: "UTC" } as BirthData, "koch", utcOf(asha))).toThrow(HouseSystemUnavailableError);
    expect(() => computeHouses(10, 280, 70, "koch")).toThrow(HouseSystemUnavailableError);
  });

  it("needs the sidereal-time context rather than guessing it", () => {
    expect(() => computeHouses(10, 280, 40, "placidus")).toThrow(HouseSystemUnavailableError);
  });
});
