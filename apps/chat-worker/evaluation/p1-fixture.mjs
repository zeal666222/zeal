// Shared setup for the P1 regression tests (production E2E run full-660, 2026-12-23): the real handler with
// production [vars], a mocked provider and a synthetic saved profile whose values differ from every input typed in
// the tests, so a reply computed from the saved profile cannot pass by accident. Expected numerology values come from
// the independent reference in numerology-reference.mjs, not from the worker's calculator.
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { bundleWorker, fixture, mockWire } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { productionVars, productionModel } from "./production-env.mjs";
import { reference } from "./numerology-reference.mjs";

export const bundle = await bundleWorker();
export const consultants = loadCatalog().manifest.consultants;
export const roomsOf = (category) => consultants.filter((c) => c.category === category).map((c) => c.id);
export const saved = { revision: 3, mirror_reconciled: 1, mirrored_revision: 3, consultant_consent: 1, name: "Rhea Sample",
  dob: "1988-11-03", tob: "07:45", pob: "Pune, Maharashtra, India", latitude: 18.5204, longitude: 73.8567, timezone: "Asia/Kolkata" };
export const SAVED_VALUES = /Rhea Sample|1988-11-03|07:45|Pune|18\.52|73\.85/u;
// The one-reply consent step applies while profile consent is unset; a consented profile calculates directly (28 Dec 2026).
export const unconsented = () => ({ profile: { ...saved, consultant_consent: null } });
export const CONSENT_PROMPT = /May I use your saved name or birth date/u;

let reply = 0;
/** A fixture with every consultant; `script` replies stand in for the provider, in order. */
export async function setup(script = [], extra = {}) {
  globalThis.fetch = async () => new Response("unexpected", { status: 500 });
  return fixture(bundle.worker, consultants, { roomClass: bundle.ChatRoom, model: productionModel(), vars: productionVars(),
    serviceMirror: true, idempotency: true, profile: { ...saved }, ...extra,
    binding: extra.binding ?? (async () => new Response(mockWire.reply(script.shift() ?? `Synthetic consultant reply ${++reply}.`)).body) });
}

export const lifePath = reference.lifePath("1995-04-15"); // 34 → 7
export const pyth = reference.expression("Asha Fictional", "pythagorean"); // 55 → 10 → 1
export const chal = reference.expression("Asha Fictional", "chaldean"); // 43 → 7
export const chain = (steps) => steps.join(" → ");
export const NUMEROLOGISTS = ["amara", "isabella", "kwame", "lakshmi", "priyanka", "sanjay"];

/** The consultant knowledge graph from the migrations, as production serves it (its reply checks run only with it). */
export function graphDb() {
  const db = new DatabaseSync(":memory:");
  for (const file of ["001_schema.sql", "003_consultant_identity.sql", "008_consultant_knowledge_graph.sql",
    "009_consultant_graph_roster.sql", "010_consultant_graph_release.sql", "014_platform_hinglish.sql"]) {
    db.exec(readFileSync(new URL("../migrations/" + file, import.meta.url), "utf8"));
  }
  return db;
}
/** setup() with the knowledge graph on. */
export const setupWithGraph = (script = [], extra = {}) => setup(script, { graphDb: graphDb(), ...extra });
