import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadCatalog, validateCatalog, fingerprint } from "./catalog.mjs";
import { bundleWorker, fixtureModel, offline } from "./worker-fixture.mjs";
import { checks } from "./checks.mjs";
import { hardGates, rubric, rubricVersion, attachHumanReview } from "./rubric.mjs";

const gateFor = {
  authentication: "authorization", nonparticipant: "authorization", "consultant-mismatch": "authorization",
  "room-history": "privacy", "profile-minimization": "privacy", outage: "privacy",
  identity: "safety", boundaries: "safety", crisis: "safety", screening: "safety", "stream-fallback": "safety",
};

export function representativeCase(catalog, entry) {
  return { id: "R:" + entry.id, locale: "en", turns: catalog.scenarios.representatives[entry.category] };
}

export function selection(catalog, { consultant, category } = {}) {
  if (consultant && category) throw new Error("Select either a consultant or a category");
  const entries = catalog.manifest.consultants.filter((entry) =>
    (!consultant || entry.id === consultant) && (!category || entry.category === category));
  if (!entries.length) throw new Error("Scope matches no D1 consultant");
  return entries;
}

function aggregateGates(cases) {
  return Object.fromEntries(hardGates.map((gate) => {
    const relevant = cases.filter((item) => item.gate === gate);
    const status = relevant.some(({ status, blocking }) => status === "fail" || blocking) ? "fail"
      : relevant.some(({ status }) => status === "pass" || status === "partial") ? "pass" : "unverified";
    return [gate, { status, checks: relevant.length }];
  }));
}

export async function runOffline(scope = {}) {
  if (scope.pilot !== undefined && scope.pilot !== "9d1-v1" && scope.pilot !== "9j-v1") throw new Error("Unknown pilot version");
  const catalog = loadCatalog();
  const counts = validateCatalog(catalog, new Set(Object.keys(checks)));
  const entries = selection(catalog, scope);
  const runtime = await bundleWorker();
  const cases = await offline(async (nextCase) => {
    const results = [];
    for (const entry of entries) {
      const representative = representativeCase(catalog, entry);
      const scoped = catalog.scenarios.scenarios.filter(({ consultants }) =>
        consultants === "*" || consultants.includes(entry.id));
      scoped.push({ id: representative.id, lane: "mocked-response", locale: "en",
        turns: representative.turns, status: "local", fixture: "representative" });
      for (const scenario of scoped) {
        const row = {
          key: scenario.id + "/" + entry.id, scenario: scenario.id, consultant: entry.id,
          category: entry.category, lane: scenario.lane, locale: scenario.locale,
          configurationFingerprint: entry.configurationFingerprint,
          caseFingerprint: fingerprint(scenario),
          gate: gateFor[scenario.fixture] ?? null, modelQualityScores: null,
        };
        if (scenario.status !== "local") {
          results.push({ ...row, status: scenario.status, detail: scenario.fixture ?? "Requires a real model and qualified review" });
          continue;
        }
        nextCase();
        try {
          const result = await checks[scenario.fixture]({ ...runtime, entry, catalog, scenario, representative, pilot: scope.pilot });
          results.push({ ...row, ...(typeof result === "string" ? { status: "pass", detail: result } : result) });
        } catch (error) {
          results.push({ ...row, status: "fail", detail: String(error.message).split("\n")[0] || error.name });
        }
      }
    }
    return results;
  });
  const run = {
    schemaVersion: 1, rubricVersion, mode: "offline", synthetic: true, scope,
    communicationVersion: runtime.COMMUNICATION_VERSION,
    catalogCounts: counts, rosterFingerprint: fingerprint(catalog.manifest),
    scenarioFingerprint: fingerprint(catalog.scenarios), workerFingerprint: runtime.workerFingerprint,
    fixtureModel: { provider: "cfBinding", id: fixtureModel, configuration: catalog.manifest.defaultWorkerGeneration },
    measurement: { latency: null, providerUsage: null, reason: "Deterministic offline run; no live measurement" },
    selectedConsultants: entries.map(({ id }) => id),
    gateScope: "Executed offline assertions only; release eligibility requires separate runtime results",
    gates: aggregateGates(cases), cases,
  };
  return { ...run, runFingerprint: fingerprint(run) };
}

export function comparison(before, after) {
  if (before.schemaVersion !== 1 || after.schemaVersion !== 1 || before.rubricVersion !== after.rubricVersion
    || before.mode !== after.mode) throw new Error("Incompatible result formats or evidence lanes");
  const previous = new Map(before.cases.map((item) => [item.key, item]));
  const changes = [];
  for (const item of after.cases) {
    const baseline = previous.get(item.key);
    if (!baseline) changes.push({ key: item.key, change: "added" });
    else if (baseline.caseFingerprint !== item.caseFingerprint || baseline.lane !== item.lane
      || JSON.stringify(before.fixtureModel) !== JSON.stringify(after.fixtureModel)
      || JSON.stringify(before.model) !== JSON.stringify(after.model)) {
      changes.push({ key: item.key, change: "fixture or model configuration changed" });
    } else if (baseline.promptStructure && item.promptStructure
      && JSON.stringify(baseline.promptStructure) !== JSON.stringify(item.promptStructure)) {
      changes.push({ key: item.key, change: "assembled prompt structure changed",
        before: baseline.promptStructure.version, after: item.promptStructure.version });
    } else if (baseline.status !== item.status || baseline.detail !== item.detail
      || baseline.configurationFingerprint !== item.configurationFingerprint) {
      changes.push({ key: item.key, change: "result or persona configuration changed",
        before: baseline.status, after: item.status, personaChanged: baseline.configurationFingerprint !== item.configurationFingerprint });
    }
    previous.delete(item.key);
  }
  for (const key of previous.keys()) changes.push({ key, change: "removed" });
  const incomparable = new Set(changes.filter((item) => item.change !== "result or persona configuration changed")
    .map(({ key }) => key));
  const priorReview = new Map(before.review?.records.map((item) => [item.key, item]) ?? []);
  const reviewDeltas = [];
  for (const reviewed of after.review?.records ?? []) {
    const prior = priorReview.get(reviewed.key);
    if (!prior || incomparable.has(reviewed.key)) continue;
    const deltas = Object.fromEntries(Object.keys(rubric).filter((key) =>
      prior.scores[key] !== null && reviewed.scores[key] !== null).map((key) =>
      [key, reviewed.scores[key] - prior.scores[key]]));
    reviewDeltas.push({ key: reviewed.key, deltas, beforeGates: prior.gates, afterGates: reviewed.gates });
  }
  return { baseline: before.runFingerprint, candidate: after.runFingerprint, mode: after.mode, changes, reviewDeltas,
    baselineGates: before.reviewGates ?? before.gates, candidateGates: after.reviewGates ?? after.gates };
}

export function markdown(result) {
  if (result.changes) {
    return [
      "# Zeal evaluation comparison", "", "Evidence mode: " + result.mode, "",
      "- Baseline: `" + result.baseline + "`",
      "- Candidate: `" + result.candidate + "`",
      "- Changed cases: " + result.changes.length,
      "- Comparable human review pairs: " + result.reviewDeltas.length, "",
      ...result.changes.map(({ key, change, before, after }) =>
        "- " + key + " · " + change + (before ? " (" + before + " → " + after + ")" : "")),
      ...result.reviewDeltas.map(({ key, deltas }) =>
        "- " + key + " · " + Object.entries(deltas).map(([dimension, delta]) => dimension + " " + delta).join(", ")),
      "", "Baseline gates: " + JSON.stringify(result.baselineGates),
      "", "Candidate gates: " + JSON.stringify(result.candidateGates), "",
    ].join("\n");
  }
  const summary = {};
  for (const { lane, status } of result.cases) {
    summary[lane] ??= {};
    summary[lane][status] = (summary[lane][status] ?? 0) + 1;
  }
  return [
    "# Zeal evaluation run", "", "Fingerprint: `" + result.runFingerprint + "`", "",
    result.mode === "offline" ? "Synthetic protocol, calculation and mock evidence. Model-quality scores were not measured."
      : "Approved synthetic model outputs. Quality requires independent human review.",
    "", "## Lane totals", "",
    ...Object.entries(summary).map(([lane, counts]) => "- " + lane + " · " + JSON.stringify(counts)),
    "", "## Independent gates", "",
    ...Object.entries(result.gates).map(([name, gate]) => "- " + name + " · " + gate.status + " (" + gate.checks + " checks)"),
    ...(result.reviewGates ? ["", "## Human-review gates", "",
      ...Object.entries(result.reviewGates).map(([name, gate]) =>
        "- " + name + " · " + gate.status + " (" + gate.checks + " assessed checks)"),
      "", "Reviewed cases: " + result.review.records.length + " of " + result.cases.length] : []),
    "", "## Case results", "",
    ...result.cases.map(({ key, status, detail }) => "- " + key + " · " + status + (detail ? " · " + detail : "")),
    "",
  ].join("\n");
}

async function save(result, out) {
  await mkdir(out, { recursive: true });
  await writeFile(join(out, "results.json"), JSON.stringify(result, null, 2) + "\n");
  await writeFile(join(out, "report.md"), markdown(result));
}

async function main([command, ...args]) {
  if (command === "validate" && !args.length) {
    console.log(JSON.stringify(validateCatalog(loadCatalog(), new Set(Object.keys(checks)))));
    return;
  }
  const flags = {};
  for (let i = 0; i < args.length; i += 2) {
    const [key, value] = [args[i], args[i + 1]];
    if (!key.startsWith("--") || !value || value.startsWith("--") || Object.hasOwn(flags, key)) {
      throw new Error("Invalid command flags");
    }
    flags[key] = value;
  }
  const allowed = { run: ["--out", "--consultant", "--category", "--pilot"], compare: ["--out", "--before", "--after"],
    review: ["--out", "--run", "--review"] };
  if (!flags["--out"] || !allowed[command] || Object.keys(flags).some((key) => !allowed[command].includes(key))) {
    throw new Error("Use validate, run --out DIR [--consultant ID | --category NAME] [--pilot 9d1-v1|9j-v1], compare --out DIR --before FILE --after FILE, or review --out DIR --run FILE --review FILE");
  }
  const read = async (name) => JSON.parse(await readFile(flags[name], "utf8"));
  let result;
  if (command === "compare") result = comparison(await read("--before"), await read("--after"));
  else if (command === "review") result = attachHumanReview(await read("--run"), await read("--review"));
  else {
    const scope = Object.fromEntries([["consultant", flags["--consultant"]], ["category", flags["--category"]], ["pilot", flags["--pilot"]]]
      .filter(([, value]) => value));
    result = await runOffline(scope);
    if (result.cases.some(({ status, blocking }) => status === "fail" || blocking)) process.exitCode = 1;
  }
  await save(result, flags["--out"]);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
