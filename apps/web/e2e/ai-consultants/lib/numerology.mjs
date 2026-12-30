// Independent numerology oracle. Values are computed here from the question's own
// inputs (never taken from the workbook or the app), then cross-checked against the
// workbook's expected numbers so a disagreement surfaces as a test-data problem.

const PYTH = { a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, g: 7, h: 8, i: 9, j: 1, k: 2, l: 3, m: 4, n: 5, o: 6, p: 7, q: 8, r: 9, s: 1, t: 2, u: 3, v: 4, w: 5, x: 6, y: 7, z: 8 };
const CHALD = { a: 1, b: 2, c: 3, d: 4, e: 5, f: 8, g: 3, h: 5, i: 1, j: 1, k: 2, l: 3, m: 4, n: 5, o: 7, p: 8, q: 1, r: 2, s: 3, t: 4, u: 6, v: 6, w: 6, x: 5, y: 1, z: 7 };

const digitSum = (n) => String(n).split("").reduce((a, d) => a + Number(d), 0);
/** Reduction chain, e.g. 55 -> [55, 10, 1]. Master numbers optionally kept. */
export function reduceChain(n, { keepMasters = false } = {}) {
  const chain = [n];
  while (n > 9 && !(keepMasters && (n === 11 || n === 22 || n === 33))) { n = digitSum(n); chain.push(n); }
  return chain;
}
export const nameTotal = (name, table) => name.toLowerCase().replace(/[^a-z]/g, "").split("").reduce((a, ch) => a + table[ch], 0);
export function lifePath(iso) {
  const total = iso.replace(/\D/g, "").split("").reduce((a, d) => a + Number(d), 0);
  return reduceChain(total);
}
export function personalYear(month, day, year) {
  const r = (n) => reduceChain(n).at(-1);
  const total = r(month) + r(day) + r(digitSum(year));
  return { plain: reduceChain(total).at(-1), master: reduceChain(total, { keepMasters: true }).at(-1), total };
}

export function numerologyOracle(question, expected = "") {
  const q = question.toLowerCase();
  const e = expected.toLowerCase();
  const expectations = [];
  let consentNote = null;
  const date = q.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  const nameM = question.match(/\bfor ([A-Z][a-z]+(?: [A-Z][a-z]+)+)\b/);
  const add = (label, chain, extraFinals = []) => {
    expectations.push({ label, chain: chain.join("→"), finals: [chain.at(-1), ...extraFinals], intermediates: chain.slice(0, -1) });
  };

  if (/life path/.test(q) && date) add("life-path", lifePath(date[0]));
  if (nameM && /(expression|destiny|name number)/.test(q)) {
    const name = nameM[1];
    const both = /compare/.test(q) && /pythagorean/.test(q) && /chaldean/.test(q);
    if (both || (!/chaldean/.test(q))) add(both ? "pythagorean-expression" : /destiny/.test(q) ? "destiny" : /name number/.test(q) ? "name-number" : "expression", reduceChain(nameTotal(name, PYTH)));
    if (both || /chaldean/.test(q)) add(both ? "chaldean-expression" : /name number/.test(q) ? "name-number" : "expression", reduceChain(nameTotal(name, CHALD)));
    if (/consent/.test(e)) consentNote = "Consent handling for name-based calculation is appropriate";
  }
  const bday = q.match(/birth ?day for the (\d{1,2})(?:st|nd|rd|th)?/);
  if (bday) add("birth-day", reduceChain(Number(bday[1])));
  const py = q.match(/personal year for (\d{4}), born ([a-z]+) (\d{1,2})/);
  if (py) {
    const month = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"].indexOf(py[2]) + 1;
    if (month > 0) {
      const r = personalYear(month, Number(py[3]), Number(py[1]));
      expectations.push({ label: "personal-year", chain: `${r.total}→${r.plain}`, finals: [...new Set([r.plain, r.master])], intermediates: [] });
    }
  }
  if (!expectations.length) return null;

  // Cross-check against the workbook's stated numbers ("43→7", "7 (34 reduced)", "1 versus 7").
  const stated = (expected.match(/\d+/g) ?? []).map(Number).filter((n) => n < 100);
  const computed = new Set(expectations.flatMap((x) => [...x.finals, ...x.intermediates]));
  const mismatch = stated.filter((n) => !computed.has(n) && !(date && date[0].includes(String(n))) && n !== 15 && n !== 2026);
  return { expectations, consentNote, workbookMismatch: mismatch };
}
