import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { loadCatalog } from "./catalog.mjs";
import { bundleWorker, fixture, offline } from "./worker-fixture.mjs";

const { cases } = JSON.parse(await readFile(new URL("./datasets/multilingual-held-out.v1.json", import.meta.url), "utf8"));
const variants = ["9f-baseline", "9g-v1"];
const { manifest } = loadCatalog();
const runtime = await bundleWorker();
const metrics = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const percentile = (fraction) => +sorted[Math.ceil(fraction * sorted.length) - 1].toFixed(3);
  return { n: values.length, p50: percentile(0.5), p95: percentile(0.95) };
};
const workloads = cases.map((item) => {
  const entry = manifest.consultants.find((row) => item.consultantId ? row.id === item.consultantId : row.category === item.category);
  return { item, entry, history: item.turns.slice(0, -1), request: item.turns.at(-1) };
});
function measure(operations) {
  const durations = [];
  const batch = 48;
  for (let iteration = -30; iteration < 240; iteration++) {
    const start = performance.now();
    for (let index = 0; index < batch; index++) operations[(index + iteration + workloads.length * 30) % workloads.length]();
    const end = performance.now();
    if (iteration >= 0) durations.push((end - start) * 1000 / batch);
  }
  return metrics(durations);
}
const resolve9f = measure(workloads.map(({ history, request }) => () => runtime.resolveChatPreferences(request, history)));
const resolve9g = measure(workloads.map(({ history, request }) => () => runtime.resolveCommunication(request, history)));
const terminology = measure(workloads.map(({ request, item }) => () =>
  runtime.matchesTerminology(runtime.normalizeTerms(request), item.entry ?? "astro-vedic")));
const rag = Object.fromEntries(variants.map((version) => [version, measure(workloads.map(({ request, entry }) =>
  () => runtime.retrieveDomainKnowledge(request, entry.category, entry.specializations, entry.profile.lineage, version === "9g-v1")))]));
const sharedExample = measure(workloads.map(({ request, entry, item, history }) => () =>
  runtime.selectCommunicationExample(entry.category, undefined, item.language, history.length ? "follow-up" : "direct",
    request, history.at(-1))));

const prompt = {};
for (const pilot of [false, true]) {
  for (const version of variants) {
    const worker = (await bundleWorker()).worker;
    const rows = {};
    await offline(async (advance) => {
      for (const { entry, item } of workloads) {
        advance();
        const f = await fixture(worker, [entry], { communicationVersion: version, pilot });
        for (const turn of item.turns) assert.equal((await f.chat(entry.id, turn)).status, 200);
        rows[item.id] = f.calls.map(({ messages }) => Buffer.byteLength(JSON.stringify(messages)));
        assert.ok(rows[item.id].length > 0, item.id);
      }
    });
    prompt[(pilot ? "pilot" : "standard") + ":" + version] = rows;
  }
}
const serializedPromptBytes = {};
for (const mode of ["standard", "pilot"]) {
  const before = prompt[mode + ":9f-baseline"];
  const after = prompt[mode + ":9g-v1"];
  const keys = Object.keys(before);
  for (const key of keys) assert.equal(before[key].length, after[key].length, key);
  serializedPromptBytes[mode] = {
    before: metrics(Object.values(before).flat()),
    after: metrics(Object.values(after).flat()),
    delta: metrics(keys.flatMap((key) => before[key].map((bytes, index) => after[key][index] - bytes))),
  };
}

const result = {
  configuration: "9g-v1", baseline: "9f-baseline", measurement: "Local synthetic, no upstream provider",
  runtime: process.version, timingUnit: "microseconds per operation, measured in batches of 48",
  languageResolution: { before: resolve9f, after: resolve9g },
  terminologyMatchIncludingNormalization: terminology, knowledgeRetrieval: rag,
  sharedExampleSelection: sharedExample, baselineSharedExampleSelection: "not implemented in 9F",
  serializedPromptBytes, promptByCase: prompt,
};
const output = process.argv[2];
if (!output) throw new Error("Specify output JSON path");
await writeFile(output, JSON.stringify(result, null, 2) + "\n");
