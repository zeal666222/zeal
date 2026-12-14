#!/usr/bin/env node
// Builds D1 import parts for migrations/013_geonames_places.sql from a local GeoNames export.
// Usage:
//   node build-import.mjs --cities cities5000.txt --admin1 admin1CodesASCII.txt --out ./out \
//     --plan paid|free [--min-population 5000] [--existing-db-mb 0]
// Downloads are done by the operator (https://download.geonames.org/export/dump/); this script
// never contacts the network. Output parts are plain SQL for `wrangler d1 execute --file`.
// Place data © GeoNames (geonames.org), licensed under CC BY 4.0.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// D1 limits (developers.cloudflare.com/d1/platform/limits and /pricing), checked before writing.
export const D1_LIMITS = {
  free: { rowsWrittenPerDay: 100_000, databaseBytes: 500 * 1024 ** 2 },
  paid: { rowsWrittenPerDay: Infinity, databaseBytes: 10 * 1024 ** 3 },
};
const ROWS_PER_INSERT = 250;
const SAFETY = 0.9; // keep 10% of any daily allowance for normal traffic

/** Must stay identical to geoKey() in src/kundali/geonames.ts. */
export function normalizeKey(value) {
  return value.normalize("NFKD").replace(/[̀-ͯ]/gu, "").toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").replace(/\s+/gu, " ").trim();
}

const LATIN = /^[\p{Script=Latin}\s.'’-]+$/u;
const DEVANAGARI = /^[\p{Script=Devanagari}\s]+$/u;
const countries = new Intl.DisplayNames(["en"], { type: "region" });
const sql = (value) => typeof value === "number" ? String(value) : `'${String(value).replace(/'/g, "''")}'`;

export function parseExport(citiesText, admin1Text, minPopulation = 5000) {
  const admin1 = new Map(admin1Text.split("\n").filter(Boolean).map((line) => {
    const [code, name] = line.split("\t");
    return [code, name];
  }));
  const places = [];
  const names = [];
  for (const line of citiesText.split("\n")) {
    if (!line.trim()) continue;
    const f = line.split("\t");
    const [id, name, ascii, alternates, lat, lng, , , country, , admin1Code] = f;
    const population = Number(f[14] || 0);
    const timezone = f[17];
    if (population < minPopulation || !timezone || !country) continue;
    const place = {
      id: Number(id), name, admin1_code: admin1Code || "", admin1_name: admin1.get(`${country}.${admin1Code}`) ?? "",
      country_code: country, country_name: countries.of(country) ?? country,
      latitude: Number(lat), longitude: Number(lng), timezone, population,
    };
    if (!Number.isFinite(place.id) || !Number.isFinite(place.latitude) || !Number.isFinite(place.longitude)) continue;
    places.push(place);
    const keys = new Set([normalizeKey(name), normalizeKey(ascii)]);
    let latin = 0;
    let deva = 0;
    for (const alt of (alternates || "").split(",")) {
      const value = alt.trim();
      if (value.length < 2 || value.length > 40) continue;
      const key = normalizeKey(value);
      if (!key || keys.has(key)) continue;
      if (LATIN.test(value) && latin < 3) { keys.add(key); latin += 1; }
      else if (DEVANAGARI.test(value) && deva < 2) { keys.add(key); deva += 1; }
    }
    for (const key of keys) if (key) names.push({ key, place_id: place.id });
  }
  return { places, names };
}

export function planImport({ places, names }, plan, existingDbBytes = 0) {
  const limits = D1_LIMITS[plan];
  if (!limits) throw new Error("--plan must be free or paid (check the Cloudflare dashboard)");
  const rowsWritten = places.length + names.length + 2;
  // Conservative on-disk estimate: row payload plus b-tree overhead.
  const estimatedBytes = places.length * 160 + names.length * 48;
  if (existingDbBytes + estimatedBytes > limits.databaseBytes * SAFETY) {
    throw new Error(`Estimated database size ${(existingDbBytes + estimatedBytes) / 1024 ** 2 | 0} MB exceeds 90% of the ${plan} limit`);
  }
  const dailyBudget = Math.floor(limits.rowsWrittenPerDay * SAFETY);
  return { rowsWritten, estimatedBytes, dailyBudget: Number.isFinite(dailyBudget) ? dailyBudget : "unlimited", days: Number.isFinite(dailyBudget) ? Math.ceil(rowsWritten / dailyBudget) : 1 };
}

export function buildParts({ places, names }, datasetId, plan) {
  const statements = [];
  statements.push({ rows: 1, text: `INSERT OR REPLACE INTO geo_dataset (id, source, license, attribution, place_rows, name_rows, status) VALUES (${[
    datasetId, "GeoNames cities export (download.geonames.org/export/dump)", "CC BY 4.0",
    "Place data © GeoNames (geonames.org), CC BY 4.0", places.length, names.length, "loading"].map(sql).join(", ")});` });
  for (let i = 0; i < places.length; i += ROWS_PER_INSERT) {
    const chunk = places.slice(i, i + ROWS_PER_INSERT);
    statements.push({ rows: chunk.length, text: "INSERT OR REPLACE INTO geo_place (id, name, admin1_code, admin1_name, country_code, country_name, latitude, longitude, timezone, population) VALUES\n"
      + chunk.map((p) => `(${[p.id, p.name, p.admin1_code, p.admin1_name, p.country_code, p.country_name, p.latitude, p.longitude, p.timezone, p.population].map(sql).join(", ")})`).join(",\n") + ";" });
  }
  for (let i = 0; i < names.length; i += ROWS_PER_INSERT) {
    const chunk = names.slice(i, i + ROWS_PER_INSERT);
    statements.push({ rows: chunk.length, text: "INSERT OR IGNORE INTO geo_place_name (key, place_id) VALUES\n"
      + chunk.map((n) => `(${sql(n.key)}, ${n.place_id})`).join(",\n") + ";" });
  }
  statements.push({ rows: 1, text: `UPDATE geo_dataset SET status = 'complete', imported_at = datetime('now') WHERE id = ${sql(datasetId)};` });
  const budget = Math.floor(D1_LIMITS[plan].rowsWrittenPerDay * SAFETY);
  const parts = [[]];
  let used = 0;
  for (const statement of statements) {
    if (used + statement.rows > budget && parts.at(-1).length) { parts.push([]); used = 0; }
    parts.at(-1).push(statement.text);
    used += statement.rows;
  }
  return parts.map((part) => part.join("\n") + "\n");
}

function arg(name, fallback) {
  const index = process.argv.indexOf("--" + name);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const cities = arg("cities");
  const admin1 = arg("admin1");
  const out = arg("out", "./out");
  const plan = arg("plan");
  if (!cities || !admin1 || !plan) {
    console.error("Usage: node build-import.mjs --cities cities5000.txt --admin1 admin1CodesASCII.txt --plan paid|free [--out ./out] [--min-population 5000] [--existing-db-mb 0]");
    process.exit(2);
  }
  const data = parseExport(readFileSync(cities, "utf8"), readFileSync(admin1, "utf8"), Number(arg("min-population", "5000")));
  const report = planImport(data, plan, Number(arg("existing-db-mb", "0")) * 1024 ** 2);
  const datasetId = "geonames-" + new Date().toISOString().slice(0, 10);
  const parts = buildParts(data, datasetId, plan);
  mkdirSync(out, { recursive: true });
  parts.forEach((part, index) => writeFileSync(join(out, `part-${String(index + 1).padStart(3, "0")}.sql`), part));
  const manifest = { datasetId, plan, places: data.places.length, names: data.names.length, ...report, parts: parts.length,
    note: plan === "free" && parts.length > 1 ? "Free plan: apply one part per UTC day; lookups stay disabled until the last part marks the dataset complete." : undefined };
  writeFileSync(join(out, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  console.log(JSON.stringify(manifest, null, 2));
}
