import { normalizeBirthTime } from "@zeal/astrology";
import { calendarDate } from "../domain/result";

/** Normalize only formats that identify a single Gregorian date. */
export function canonicalLegacyBirthDate(raw: string) {
  const value = raw.trim();
  const iso = /^(\d{4}-\d{2}-\d{2})(?:T00:00:00(?:\.0+)?Z)?$/u.exec(value)?.[1];
  const dmy = /^(1[3-9]|2\d|3[01])[/-](0?[1-9]|1[0-2])[/-](\d{4})$/u.exec(value);
  const date = iso ?? (dmy ? dmy[3] + "-" + dmy[2]!.padStart(2, "0") + "-" + dmy[1] : undefined);
  if (date && calendarDate(date) && date >= "1900-" && date < "2101-") return date;
}

export function canonicalLegacyBirthTime(raw: string) {
  const value = raw.trim();
  const fractional = /^([01]\d|2[0-3]):[0-5]\d:[0-5]\d\.\d{1,6}$/u;
  if (fractional.test(value)) return value;
  try { return normalizeBirthTime(value.replace(/^(\d{1,2})\.(\d{2})$/u, "$1:$2")); }
  catch { return; }
}
