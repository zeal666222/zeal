import { calendarDate, type CalculationResult } from "./result";

export const SOUL_URGE_METHOD = {
  method: "soul-urge", convention: "pythagorean", version: "9k-v1",
  defaultVowels: "AEIOU", vowelsIncludingY: "AEIOUY",
} as const;

type Convention = "pythagorean" | "chaldean";
type Method = "life-path" | "birth-day" | "expression" | "soul-urge" | "personal-year" | "practice";
const CHALDEAN = ["AIJQY", "BKR", "CGLS", "DMT", "EHNX", "UVW", "OZ", "FP"];
const PYTHAGOREAN = ["AJS", "BKT", "CLU", "DMV", "ENW", "FOX", "GPY", "HQZ", "IR"];
const digitSum = (text: string) => [...text].reduce((sum, char) => sum + Number(char), 0);

export function calculateNumerology(input: {
  method: string; convention: string; retainMasters?: boolean; date?: string; name?: string;
  year?: number; digits?: string; y?: "vowel" | "consonant";
}): CalculationResult<{
  method: Method; convention: Convention; reduction: string; version: "9f-v1" | "9k-v1"; vowelRule?: "AEIOU" | "AEIOUY";
  components: number[]; compound: number; steps: number[]; number: number;
}> {
  const { method, convention } = input;
  if (convention !== "chaldean" && convention !== "pythagorean") return { status: "unsupported", reason: "unknown-numerology-convention" };
  if (method !== "expression" && method !== "soul-urge" && method !== "birth-day" && method !== "life-path" && method !== "personal-year" && method !== "practice") {
    return { status: "unsupported", reason: "unknown-numerology-method" };
  }
  if (convention === "chaldean" && (method === "life-path" || method === "personal-year" || method === "soul-urge" || input.retainMasters === true)) {
    return { status: "unsupported", reason: "chaldean-variant-not-approved" };
  }
  let components: number[];
  let vowelRule: "AEIOU" | "AEIOUY" | undefined;
  if (method === "expression" || method === "soul-urge") {
    if (!input.name?.trim()) return { status: "missing", reason: "text-required" };
    if (input.name.length > 120) return { status: "invalid", reason: "name-too-long" };
    const letters = input.name.normalize("NFD").replace(/\p{M}/gu, "").replace(/[\s.'’-]/gu, "");
    if (!/^[A-Za-z]{1,120}$/u.test(letters)) return { status: "invalid", reason: "unsupported-letter-transliteration" };
    const table = convention === "chaldean" ? CHALDEAN : PYTHAGOREAN;
    let selected = letters.toUpperCase();
    if (method === "soul-urge") {
      if (input.y !== undefined && input.y !== "vowel" && input.y !== "consonant")
        return { status: "invalid", reason: "unknown-y-rule" };
      if (selected.includes("Y") && input.y === undefined)
        return { status: "uncertain", reason: "explicit-y-rule-required" };
      vowelRule = input.y === "vowel" ? SOUL_URGE_METHOD.vowelsIncludingY : SOUL_URGE_METHOD.defaultVowels;
      selected = [...selected].filter((letter) => vowelRule!.includes(letter)).join("");
      if (!selected) return { status: "invalid", reason: "no-vowels-under-selected-rule" };
    }
    components = [...selected].map((letter) => table.findIndex((group) => group.includes(letter)) + 1);
  } else if (method === "practice") {
    if (!input.digits) return { status: "missing", reason: "practice-digits-required" };
    if (!/^[0-9](?: [0-9]){0,5}$/u.test(input.digits)) return { status: "invalid", reason: "one-to-six-space-separated-digits-required" };
    components = input.digits.split(" ").map(Number);
  } else {
    if (!input.date || (method === "personal-year" && input.year === undefined)) return { status: "missing", reason: "calendar-input-required" };
    const date = calendarDate(input.date);
    if (!date || (method === "personal-year" &&
      (!Number.isInteger(input.year) || input.year! < 1 || input.year! > 9999))) {
      return { status: "invalid", reason: "invalid-calendar-input" };
    }
    const digits = method === "birth-day" ? input.date.slice(-2) : method === "personal-year"
      ? input.date.slice(5).replace("-", "") + String(input.year).padStart(4, "0") : input.date.replace(/-/gu, "");
    components = method === "birth-day" ? [Number(digits)] : [...digits].map(Number);
  }
  const retain = convention === "pythagorean" && (input.retainMasters ?? method !== "personal-year");
  const compound = components.reduce((total, value) => total + value, 0);
  const steps = [compound];
  while (steps.at(-1)! > 9 && !(retain && [11, 22, 33].includes(steps.at(-1)!))) {
    steps.push(digitSum(String(steps.at(-1))));
  }
  return { status: "verified", value: {
    method, convention, version: method === "soul-urge" ? SOUL_URGE_METHOD.version : "9f-v1", ...(vowelRule ? { vowelRule } : {}), components, compound, steps, number: steps.at(-1)!,
    reduction: retain ? "sum-all-then-reduce-except-11-22-33" : "sum-all-then-reduce-to-single-digit",
  } };
}
