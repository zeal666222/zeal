export type MissingResult = {
  status: "missing" | "unsupported" | "invalid" | "uncertain" | "failed";
  reason: string;
};

export type CalculationResult<T> = { status: "verified"; value: T } | MissingResult;

// Strict Gregorian date check without Date.UTC's mapping of years 0–99.
export function calendarDate(value: string): Date | undefined {
  if (!/^\d{4}-\d\d-\d\d$/u.test(value) || value.startsWith("0000-")) return;
  const date = new Date(value + "T00:00:00Z");
  if (Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value) return date;
}
