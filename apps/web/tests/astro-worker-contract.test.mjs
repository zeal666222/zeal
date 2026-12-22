// Request contract between the web app and the astrology worker: every birth-chart request carries the birth's own
// IANA timezone (never a default), a missing or invalid one is refused before any request, and results from a worker
// that does not state the current calculation contract are neither used nor cached. Synthetic births only.
import assert from "node:assert/strict";
import { test, beforeEach } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const STUBS = {
  "next/server": "export const NextResponse = { json: (body, init) => Response.json(body, init) };",
  "@zeal/database/server": `export const createServerClientFromCookies = async () => ({ auth: { getUser: async () => ({ data: { user: { id: "synthetic-user" } } }) } });
    export const createAdminClient = () => { throw new Error("stop after chart"); };`,
  "@/lib/rate-limit": "export const aiStrictLimiter = {}; export const checkRateLimit = async () => ({ ok: true, headers: {} });",
  "@/lib/ai/engine": `export class AIUnavailableError extends Error {}
    export const callAI = async () => { throw new Error("no model in tests"); }; export const callAIJson = callAI;`,
  "../birth-profile": `export const fetchBirthProfile = async () => globalThis.syntheticProfile;
    export const toSeekerContext = () => ({}); export const getMissingFields = () => [];`,
  "./engine/persona-engine": "export class PersonaEngine {}",
};
const { outputFiles } = await build({
  absWorkingDir: root, bundle: true, write: false, platform: "node", format: "esm", logLevel: "silent",
  stdin: { resolveDir: root, contents: `
    export * from "./apps/web/lib/astrology/client";
    export { interpretChart, computeChart } from "./apps/web/lib/ai/astrology-ai";
    export { POST as interpretRoute } from "./apps/web/app/api/astrology/interpret/route";
    export { loadPersona } from "./apps/web/lib/ai/persona-loader";
    export { default as astroWorker, ASTRO_CONTRACT } from "./apps/astro-worker/src/index";
    export { computeVimshottariDasha, computeRashiChart, computeWesternNatalChart } from "./packages/astrology/src/index";
  ` },
  plugins: [{ name: "synthetic", setup(builder) {
    builder.onResolve({ filter: /^(?:next\/server|@zeal\/database\/server|@\/lib\/rate-limit|@\/lib\/ai\/engine|\.\.\/birth-profile|\.\/engine\/persona-engine)$/ },
      ({ path }) => ({ path, namespace: "synthetic" }));
    builder.onLoad({ filter: /.*/, namespace: "synthetic" }, ({ path }) => ({ loader: "js", contents: STUBS[path] }));
  } }],
});
const m = await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));

process.env.ASTRO_WORKER_URL = "https://astro.test";
const asha = { birthDate: "1995-08-20", birthTime: "10:00", birthPlace: { lat: 28.9845, lng: 77.7064 }, timezone: "Asia/Kolkata" };
let requests;
// The real current worker, or an older deployment: it answers 200 without the contract header and, like the worker
// before 0f85b12, ignores the timezone.
const currentWorker = (request) => m.astroWorker.fetch(request, { ENVIRONMENT: "test" });
const oldWorker = async (request) => {
  const response = await currentWorker(new Request(request.url, { method: "POST", headers: request.headers,
    body: JSON.stringify({ ...await request.json(), timezone: "UTC" }) }));
  return new Response(response.body, { status: response.status, headers: { "Content-Type": "application/json" } });
};
function serve(worker) {
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    requests.push({ path: new URL(request.url).pathname, body: await request.clone().json() });
    return worker(request);
  };
}
beforeEach(() => { requests = []; serve(currentWorker); });

const CALLS = [
  ["getVedicChart", "/api/chart/vedic", (b) => m.getVedicChart(b)],
  ["getWesternChart", "/api/chart/western", (b) => m.getWesternChart(b)],
  ["getDasha", "/api/dasha", (b) => m.getDasha(b)],
  ["getTransits", "/api/transit", (b) => m.getTransits(b, "2026-12-22")],
];

test("every birth-chart request forwards the birth's own timezone", async () => {
  for (const [name, path, call] of CALLS) {
    requests = [];
    await call({ ...asha, timezone: " America/New_York " });
    assert.equal(requests.length, 1, name);
    assert.equal(requests[0].path, path, name);
    assert.equal(requests[0].body.timezone, "America/New_York", name);
    assert.deepEqual(requests[0].body.birthPlace, asha.birthPlace, name);
  }
});

test("the worker reads the forwarded timezone: the same wall-clock time elsewhere is a different chart", async () => {
  const india = (await m.getWesternChart(asha)).chart;
  const london = (await m.getWesternChart({ ...asha, timezone: "Europe/London" })).chart;
  assert.notEqual(india.ascendant.degree, london.ascendant.degree);
  assert.equal(india.houseSystem, "placidus");
});

test("a missing or invalid timezone is refused before any request, never defaulted", async () => {
  const bad = [undefined, "", "   ", "IST", "Mars/Olympus_Mons", 330];
  // 02:30 does not exist in New York on 2021-03-14 (clocks jump to 03:00), so no single birth instant exists.
  const gap = { ...asha, birthDate: "2021-03-14", birthTime: "02:30", timezone: "America/New_York" };
  for (const [name, , call] of CALLS) {
    for (const timezone of bad) {
      await assert.rejects(call({ ...asha, timezone }), (error) => error instanceof m.BirthTimezoneError, `${name} ${timezone}`);
    }
    await assert.rejects(call(gap), m.BirthTimezoneError, `${name} DST gap`);
  }
  assert.equal(requests.length, 0);
  // Chinese BaZi takes no timezone and still works.
  await m.getChineseChart(asha.birthDate, asha.birthTime);
  assert.equal(requests.length, 1);
});

test("results from a worker without the current calculation contract are refused and never cached", async () => {
  serve(oldWorker);
  for (const [name, , call] of CALLS) {
    await assert.rejects(call(asha), (error) => error instanceof m.AstroWorkerError && error.code === "astro_worker_outdated", name);
  }
  for (const chartType of ["vedic", "western"]) {
    await assert.rejects(m.interpretChart({ ...asha, chartType }), /current calculation contract/u, chartType);
  }
  // Once the current worker is live, the first interpretation is computed, not served from a cache filled earlier.
  serve(currentWorker);
  for (const chartType of ["vedic", "western"]) {
    requests = [];
    const first = await m.interpretChart({ ...asha, chartType });
    assert.equal(first.cached, false, chartType);
    assert.ok(requests.length > 0, chartType);
    requests = [];
    assert.equal((await m.interpretChart({ ...asha, chartType })).cached, true, chartType);
    assert.equal(requests.length, 0, chartType);
    // The timezone is part of the birth, so a different zone is a different cached chart.
    assert.equal((await m.interpretChart({ ...asha, chartType, timezone: "Asia/Dubai" })).cached, false, chartType);
  }
});

test("the interpretation route refuses a missing or invalid timezone without computing a chart", async () => {
  const post = (body) => m.interpretRoute(new Request("https://web.test/api/astrology/interpret", { method: "POST", body: JSON.stringify(body) }));
  for (const timezone of [undefined, "", "Not/AZone"]) {
    for (const chartType of ["vedic", "western"]) {
      const response = await post({ ...asha, timezone, chartType });
      assert.equal(response.status, 422, `${chartType} ${timezone}`);
      assert.equal((await response.json()).code, "birth_timezone_invalid");
    }
  }
  assert.equal(requests.length, 0);
  const ok = await post({ ...asha, birthTime: "11:15", chartType: "western" });
  assert.equal(ok.status, 200);
  assert.equal(requests[0].body.timezone, "Asia/Kolkata");
});

test("the persona loader uses the profile's own timezone and computes nothing without one", async () => {
  const profile = { dateOfBirth: "1995-08-20", timeOfBirth: "10:00", latitude: 40.7128, longitude: -74.006 };
  globalThis.syntheticProfile = { ...profile, timezone: null };
  await m.loadPersona("synthetic-consultant", "synthetic-user").catch(() => null);
  assert.equal(requests.length, 0);
  globalThis.syntheticProfile = { ...profile, timezone: "America/New_York" };
  await m.loadPersona("synthetic-consultant", "synthetic-user").catch(() => null);
  assert.ok(requests.length > 0);
  for (const { body } of requests) assert.equal(body.timezone, "America/New_York");
});

test("the worker states its calculation contract on every response, including errors", async () => {
  for (const [path, body] of [["/api/health", null], ["/api/chart/western", { ...asha, houseSystem: "koch" }], ["/api/chart/vedic", {}], ["/nope", null]]) {
    const response = await currentWorker(new Request("https://astro.test" + path, body ? { method: "POST", body: JSON.stringify(body) } : {}));
    assert.equal(response.headers.get("x-zeal-astro-contract"), m.ASTRO_CONTRACT, path);
  }
  assert.equal(m.ASTRO_CONTRACT, m.ASTRO_WORKER_CONTRACT);
});

// Fictional births, each with the timezone of its own birthplace.
const ravi = { birthDate: "1988-01-14", birthTime: "05:40", birthPlace: { lat: 19.076, lng: 72.8777 }, timezone: "Asia/Kolkata" };
const elin = { birthDate: "1992-07-03", birthTime: "21:15", birthPlace: { lat: 51.5074, lng: -0.1278 }, timezone: "Europe/London" };
const postInterpret = async (body) => {
  const response = await m.interpretRoute(new Request("https://web.test/api/astrology/interpret", { method: "POST", body: JSON.stringify(body) }));
  return { status: response.status, body: await response.json() };
};
const pkgBirth = ({ birthDate, birthTime, birthPlace, timezone }) => ({ name: "Fictional", birthDate, birthTime, birthPlace: { ...birthPlace, name: "x" }, timezone });

test("the Vedic interpretation route succeeds end to end with the worker's Dasha", async () => {
  const { status, body } = await postInterpret({ ...ravi, chartType: "vedic" });
  assert.equal(status, 200, JSON.stringify(body));
  assert.equal(body.success, true);
  assert.deepEqual(requests.map(({ path }) => path).sort(), ["/api/chart/vedic", "/api/dasha"]);
  for (const { body: sent } of requests) assert.equal(sent.timezone, "Asia/Kolkata");
  // The same calculation run directly in the package, for the same birth and timezone.
  const expected = m.computeVimshottariDasha(pkgBirth(ravi));
  const { dasha, vedic } = body.chart;
  assert.equal(dasha.mahadasha.planet, expected.currentDasha.mahadasha.planet);
  assert.equal(dasha.antardasha.planet, expected.currentDasha.antardasha.planet);
  assert.equal(dasha.mahadasha.endDate, expected.currentDasha.mahadasha.endDate);
  assert.deepEqual(dasha.allMahardashas.map(({ planet, startDate, endDate }) => [planet, startDate, endDate]),
    expected.allMahardashas.map(({ planet, startDate, endDate }) => [planet, startDate, endDate]));
  assert.equal(vedic.ascendant.sign, m.computeRashiChart(pkgBirth(ravi)).ascendant.sign);
  // The reading names the current periods; the model is unavailable in tests, so this is the rule-based reading.
  assert.ok(body.ruleBasedInterpretations.some((line) => line.includes(`Current Mahadasha: ${expected.currentDasha.mahadasha.planet}`)));
  assert.match(body.interpretation.dasha, new RegExp(`Current Mahadasha: ${expected.currentDasha.mahadasha.planet}\\. Antardasha: ${expected.currentDasha.antardasha.planet}`, "u"));
});

test("the Western interpretation route succeeds end to end with Placidus houses", async () => {
  const { status, body } = await postInterpret({ ...elin, chartType: "western" });
  assert.equal(status, 200, JSON.stringify(body));
  assert.deepEqual(requests.map(({ path, body: sent }) => [path, sent.timezone, sent.houseSystem]), [["/api/chart/western", "Europe/London", "placidus"]]);
  const expected = m.computeWesternNatalChart(pkgBirth(elin), "placidus");
  const { western } = body.chart;
  assert.equal(western.houseSystem, "placidus");
  assert.equal(western.ascendant.sign, expected.ascendant.sign);
  assert.deepEqual(western.houses.map(({ degree }) => degree.toFixed(4)), expected.houses.map(({ degree }) => degree.toFixed(4)));
  assert.deepEqual(western.planets.map(({ planet, house }) => [planet, house]), expected.planets.map(({ planet, house }) => [planet, house]));
  assert.equal(body.chart.dasha, undefined);
});
