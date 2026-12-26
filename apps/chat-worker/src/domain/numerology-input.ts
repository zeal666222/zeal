// Numerology inputs the seeker types in the request itself (BUG-002): "Calculate life path for 1995-04-15",
// "Expression number for Asha Fictional", "personal year for 2026, born April 15", "Chaldean birth day for the 15th".
// They are used for that one reply only: never saved to the profile, and never a reason to read the saved profile.
import { calendarDate } from "./result";

export interface NumerologyInput {
  /** A full birth date, YYYY-MM-DD. */
  date?: string;
  /** A birth month and day without a year ("born April 15"): enough for Personal Year and Birth Day. */
  monthDay?: { month: number; day: number };
  /** A day of the month only ("the 15th"): enough for Birth Day. */
  day?: number;
  name?: string;
  /** A date that is not a calendar date, or one that reads two ways (03/04/1995). Nothing is calculated from it. */
  problem?: { kind: "invalid-date" | "ambiguous-date"; text: string; readings?: [string, string] };
}

const MONTHS: [RegExp, number][] = [
  [/^(?:jan(?:uary)?|जनवरी)$/iu, 1], [/^(?:feb(?:ruary)?|फ़रवरी|फरवरी)$/iu, 2], [/^(?:mar(?:ch)?|मार्च)$/iu, 3],
  [/^(?:apr(?:il)?|अप्रैल)$/iu, 4], [/^(?:may|मई)$/iu, 5], [/^(?:june?|जून)$/iu, 6], [/^(?:july?|जुलाई)$/iu, 7],
  [/^(?:aug(?:ust)?|अगस्त)$/iu, 8], [/^(?:sept?(?:ember)?|सितंबर|सितम्बर)$/iu, 9], [/^(?:oct(?:ober)?|अक्टूबर|अक्तूबर)$/iu, 10],
  [/^(?:nov(?:ember)?|नवंबर|नवम्बर)$/iu, 11], [/^(?:dec(?:ember)?|दिसंबर|दिसम्बर)$/iu, 12],
];
const MONTH = String.raw`(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec|जनवरी|फ़रवरी|फरवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|सितम्बर|अक्टूबर|अक्तूबर|नवंबर|नवम्बर|दिसंबर|दिसम्बर)`;
const ORD = String.raw`(?:st|nd|rd|th)?`;
const monthOf = (word: string) => MONTHS.find(([pattern]) => pattern.test(word))?.[1];
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (year: number, month: number, day: number) => `${String(year).padStart(4, "0")}-${pad(month)}-${pad(day)}`;
// Feb 29 is a valid month-day: checked against a leap year.
const validMonthDay = (month: number, day: number) => Boolean(calendarDate(iso(2000, month, day)));
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const readableDate = (date: string) => `${Number(date.slice(8))} ${MONTH_NAMES[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;

// Words that can follow "for" or start a capitalised phrase without being a name.
const NOT_NAME = /^(?:pythagorean|chaldean|expression|destiny|soul|life|personal|birth|name|number|numbers|me|my|myself|the|this|that|i|a|an|both|each|year|today|tomorrow|now|please|compare|someone|my|ki|ka|ke)$/iu;
const NAME_WORD = String.raw`[A-Z][A-Za-z'’.-]*`;

function nameFrom(text: string): string | undefined {
  const candidates: string[] = [];
  const quoted = /["“‘']([A-Za-z][A-Za-z .'’-]{0,100}[A-Za-z.])["”’']/u.exec(text);
  if (quoted) candidates.push(quoted[1]!);
  const labelled = /\b(?:name is|named|called|name\s*:)\s+([A-Za-z][A-Za-z'’.-]*(?:\s+[A-Za-z][A-Za-z'’.-]*){0,4})/iu.exec(text);
  if (labelled) candidates.push(labelled[1]!);
  for (const match of text.matchAll(new RegExp(String.raw`\b(?:for|of)\s+(${NAME_WORD}(?:\s+${NAME_WORD}){0,4})`, "gu"))) candidates.push(match[1]!);
  // "The name Asha Sample adds up to…", "Asha Sample naam ka number".
  const theName = new RegExp(String.raw`\b[Tt]he name\s+(${NAME_WORD}(?:\s+${NAME_WORD}){0,4})`, "u").exec(text);
  if (theName) candidates.push(theName[1]!);
  const naam = new RegExp(String.raw`(?:^|[\s,:])(${NAME_WORD}(?:\s+${NAME_WORD}){0,4})\s+(?:naam|name)\s+(?:ka|ki|ke)\b`, "u").exec(text);
  if (naam) candidates.push(naam[1]!);
  // A name typed in another script ("for अनु") is still the seeker's input: the calculator asks for its Latin spelling.
  const otherScript = /(?:^|\s)(?:for|of|name is|named)\s+([\p{L}\p{M}]*[^\p{Script=Latin}\s\d\p{P}\p{S}][\p{L}\p{M}]*(?:\s+[\p{L}\p{M}]+){0,3})/u.exec(text);
  if (otherScript && !monthOf(otherScript[1]!.split(/\s+/u)[0]!)) candidates.push(otherScript[1]!);
  for (const candidate of candidates) {
    const words = candidate.replace(/[.\s]+$/u, "").split(/\s+/u);
    // Trailing words that close the sentence ("for Asha Fictional Please") are not part of the name.
    while (words.length && NOT_NAME.test(words.at(-1)!)) words.pop();
    if (!words.length || NOT_NAME.test(words[0]!) || words.some((word) => monthOf(word.replace(/[.,]$/u, "")))) continue;
    const name = words.join(" ");
    if (/\p{L}/u.test(name) && name.length <= 120) return name;
  }
}

export function explicitNumerologyInput(raw: string): NumerologyInput {
  const text = raw.normalize("NFKC").replace(/[०-९]/gu, (digit) => String(digit.charCodeAt(0) - 0x0966));
  const input: NumerologyInput = {};
  const name = nameFrom(text);
  if (name) input.name = name;

  const isoDate = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/u.exec(text);
  const numeric = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/u.exec(text);
  const dayMonthYear = new RegExp(String.raw`\b(\d{1,2})${ORD}\s+(?:of\s+)?${MONTH}\.?,?\s+(\d{4})\b`, "iu").exec(text);
  const monthDayYear = new RegExp(String.raw`\b${MONTH}\.?\s+(\d{1,2})${ORD},?\s+(\d{4})\b`, "iu").exec(text);
  const full = (year: number, month: number, day: number, written: string) => {
    const date = iso(year, month, day);
    if (calendarDate(date) && year >= 1 && year <= 9999) input.date = date;
    else input.problem = { kind: "invalid-date", text: written };
  };
  if (isoDate) full(Number(isoDate[1]), Number(isoDate[2]), Number(isoDate[3]), isoDate[0]);
  else if (dayMonthYear) full(Number(dayMonthYear[3]), monthOf(dayMonthYear[2]!)!, Number(dayMonthYear[1]), dayMonthYear[0]);
  else if (monthDayYear) full(Number(monthDayYear[3]), monthOf(monthDayYear[1]!)!, Number(monthDayYear[2]), monthDayYear[0]);
  else if (numeric) {
    const [first, second, year] = [Number(numeric[1]), Number(numeric[2]), Number(numeric[3])];
    if (first <= 12 && second <= 12 && first !== second) {
      // 03/04/1995: 3 April or March 4. Never guessed.
      const a = iso(year, second, first), b = iso(year, first, second);
      input.problem = { kind: "ambiguous-date", text: numeric[0], readings: [a, b] };
    } else if (first > 12 && second <= 12) full(year, second, first, numeric[0]);
    else full(year, first, second, numeric[0]);
  } else {
    const dayMonth = new RegExp(String.raw`\b(\d{1,2})${ORD}\s+(?:of\s+)?${MONTH}\b(?!\.?,?\s+\d)`, "iu").exec(text);
    const monthDay = new RegExp(String.raw`\b${MONTH}\.?\s+(\d{1,2})${ORD}\b(?!,?\s+\d{4})`, "iu").exec(text);
    const md = dayMonth ? { month: monthOf(dayMonth[2]!)!, day: Number(dayMonth[1]) }
      : monthDay ? { month: monthOf(monthDay[1]!)!, day: Number(monthDay[2]) } : undefined;
    if (md) {
      if (validMonthDay(md.month, md.day)) input.monthDay = md;
      else input.problem = { kind: "invalid-date", text: (dayMonth ?? monthDay)![0] };
    } else {
      const day = /\b(?:the|on the|born on the)\s+(\d{1,2})(?:st|nd|rd|th)\b|\b(?:birth\s*day|day)\s+(?:is\s+|of\s+|=\s*)?(\d{1,2})\b(?!\s*[/.-])/iu.exec(text);
      if (day) {
        const value = Number(day[1] ?? day[2]);
        if (value >= 1 && value <= 31) input.day = value;
        else input.problem = { kind: "invalid-date", text: day[0] };
      }
    }
  }
  return input;
}

export const hasExplicitInput = (input: NumerologyInput | undefined) =>
  Boolean(input && (input.date || input.monthDay || input.day || input.name || input.problem));
