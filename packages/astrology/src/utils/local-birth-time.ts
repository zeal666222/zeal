type CalculationResult<T> = { status: "verified"; value: T } | { status: "missing" | "invalid" | "uncertain" | "failed"; reason: string };

// Strict Gregorian date check without Date.UTC's mapping of years 0–99.
export function calendarDate(value: string): Date | undefined {
  if (!/^\d{4}-\d\d-\d\d$/u.test(value) || value.startsWith("0000-")) return;
  const date = new Date(value + "T00:00:00Z");
  if (Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value) return date;
}

export interface LocalBirthTime {
  date?: string;
  time?: string;
  zone?: string;
  precision?: "exact" | "approximate" | "unknown";
  fold?: "earlier" | "later";
}

const HOUR = 3_600_000;

// Derive distinct offsets around the instant, then round-trip each candidate.
// The ±36h window covers the offsets and DST/date-line changes used by tzdb.
export function resolveLocalBirthTime(input: LocalBirthTime): CalculationResult<{
  utc: string; offsetSeconds: number; zone: string; convention: "gregorian-iana-v1";
}> {
  if (input.precision === "approximate" || input.precision === "unknown") return { status: "uncertain", reason: "birth-time-uncertain" };
  if (!input.date || !input.time || !input.zone) return { status: "missing", reason: "date-time-zone-required" };
  const day = calendarDate(input.date);
  if (!day || !/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/u.test(input.time)) {
    return { status: "invalid", reason: "invalid-calendar-date-or-clock" };
  }
  if (!/^(?:UTC|[A-Za-z_+-]+(?:\/[A-Za-z0-9_+.-]+)+)$/u.test(input.zone) ||
      (input.fold !== undefined && input.fold !== "earlier" && input.fold !== "later")) {
    return { status: "invalid", reason: "invalid-zone-or-fold" };
  }
  let clock: Intl.DateTimeFormat;
  try {
    clock = new Intl.DateTimeFormat("en-GB", {
      timeZone: input.zone, calendar: "gregory", numberingSystem: "latn", hourCycle: "h23",
      year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
    });
  } catch (error) {
    return error instanceof RangeError ? { status: "invalid", reason: "unknown-iana-zone" }
      : { status: "failed", reason: "timezone-runtime-unavailable" };
  }
  try {
    const wall = Date.parse(input.date + "T" + (input.time.length === 5 ? input.time + ":00" : input.time) + "Z");
    const local = (timestamp: number) => {
      const parts = Object.fromEntries(clock.formatToParts(new Date(timestamp)).map(({ type, value }) => [type, value]));
      if (!parts.year || !parts.month || !parts.day || !parts.hour || !parts.minute || !parts.second) return NaN;
      return Date.parse(parts.year.padStart(4, "0") + "-" + parts.month + "-" + parts.day
        + "T" + parts.hour + ":" + parts.minute + ":" + parts.second + "Z");
    };
    const offsets = new Set<number>();
    for (let hours = -36; hours <= 36; hours += 6) {
      const sample = wall + hours * HOUR;
      offsets.add(local(sample) - sample);
    }
    if ([...offsets].some((offset) => !Number.isFinite(offset))) return { status: "failed", reason: "timezone-runtime-unavailable" };
    const candidates = [...offsets].map((offset) => wall - offset)
      .filter((utc) => local(utc) === wall).sort((a, b) => a - b);
    if (!candidates.length) return { status: "invalid", reason: "nonexistent-local-time" };
    if (candidates.length > 1 && !input.fold) return { status: "uncertain", reason: "ambiguous-local-time" };
    const utc = input.fold === "later" ? candidates.at(-1)! : candidates[0]!;
    return { status: "verified", value: {
      utc: new Date(utc).toISOString(), zone: clock.resolvedOptions().timeZone,
      offsetSeconds: (wall - utc) / 1000, convention: "gregorian-iana-v1",
    } };
  } catch {
    return { status: "failed", reason: "timezone-runtime-unavailable" };
  }
}
