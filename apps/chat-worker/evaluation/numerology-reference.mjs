// An independent numerology reference for tests: written separately from src/domain/numerology.ts (letter tables as
// literal maps, reduction by repeated digit sums), so a shared bug cannot make the worker and its tests agree.
//
// Pythagorean: A=1 … I=9, J=1 … R=9, S=1 … Z=8. Chaldean: the 1–8 table (no 9).
// Life Path, Expression and Soul Urge keep the master numbers 11, 22 and 33 (Pythagorean); Personal Year, Birth Day
// under Chaldean and every Chaldean number reduce to one digit.
const PYTHAGOREAN = Object.fromEntries([..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].map((letter, index) => [letter, (index % 9) + 1]));
const CHALDEAN = {
  A: 1, I: 1, J: 1, Q: 1, Y: 1, B: 2, K: 2, R: 2, C: 3, G: 3, L: 3, S: 3, D: 4, M: 4, T: 4,
  E: 5, H: 5, N: 5, X: 5, U: 6, V: 6, W: 6, O: 7, Z: 7, F: 8, P: 8,
};
const sumDigits = (n) => String(n).split("").reduce((total, digit) => total + Number(digit), 0);
function reduce(total, keepMasters) {
  const steps = [total];
  let n = total;
  while (n > 9 && !(keepMasters && (n === 11 || n === 22 || n === 33))) {
    n = sumDigits(n);
    steps.push(n);
  }
  return steps;
}

export const reference = {
  lifePath(iso) {
    return reduce(sumDigits(iso.replaceAll("-", "")), true);
  },
  expression(name, convention) {
    const table = convention === "chaldean" ? CHALDEAN : PYTHAGOREAN;
    const total = [...name.toUpperCase()].filter((c) => c in table).reduce((sum, c) => sum + table[c], 0);
    return reduce(total, convention !== "chaldean");
  },
  soulUrge(name) {
    const total = [...name.toUpperCase()].filter((c) => "AEIOU".includes(c)).reduce((sum, c) => sum + PYTHAGOREAN[c], 0);
    return reduce(total, true);
  },
  birthDay(day, convention = "chaldean") {
    return reduce(day, convention !== "chaldean");
  },
  personalYear(month, day, year) {
    return reduce(sumDigits(String(month).padStart(2, "0") + String(day).padStart(2, "0") + String(year)), false);
  },
};

// Hand-checked anchors for the reference itself.
const anchors = [
  [reference.lifePath("1995-04-15"), [34, 7]],
  [reference.expression("Asha Fictional", "pythagorean"), [55, 10, 1]],
  [reference.expression("Asha Fictional", "chaldean"), [43, 7]],
  [reference.birthDay(15), [15, 6]],
  [reference.personalYear(4, 15, 2026), [20, 2]],
  [reference.lifePath("1990-11-29"), [32, 5]],
];
for (const [actual, expected] of anchors) {
  if (actual.join() !== expected.join()) throw new Error(`numerology reference anchor ${actual} != ${expected}`);
}
