import assert from "node:assert/strict";
import { loadCatalog, validateCatalog, fingerprint } from "./catalog.mjs";
import { bundleWorker, fixture, offline } from "./worker-fixture.mjs";
import { checks } from "./checks.mjs";
import { hardGates, rubricVersion } from "./rubric.mjs";
import { representativeCase, selection } from "./runner.mjs";

const valuePresent = (value) => typeof value === "string" && Boolean(value.trim());
const positive = (value) => Number.isSafeInteger(value) && value > 0;
const maxTokens = 1200;

// Deliberately no CLI command, network client, secret lookup or default approval.
// A later trusted operator must supply a dedicated, reviewed Workers AI binding.
export async function runApprovedModel({ allowExternal, grant, binding, scope = {}, scenarioIds, repetitions = 3 }) {
  const catalog = loadCatalog();
  validateCatalog(catalog, new Set(Object.keys(checks)));
  const scenarioFingerprint = fingerprint(catalog.scenarios);
  const rosterFingerprint = fingerprint(catalog.manifest);
  const entries = selection(catalog, scope);
  const safe = grant
    && allowExternal === true
    && grant.authorization === "approved-synthetic-model-evaluation"
    && grant.provider === "cfBinding"
    && /^[a-zA-Z0-9@._/-]+$/.test(grant.model ?? "")
    && [grant.approvalReference, grant.retentionApprovalReference, grant.costApprovalReference,
      grant.syntheticDataApprovalReference, grant.providerAccountReference].every(valuePresent)
    && grant.syntheticOnly === true
    && grant.scenarioFingerprint === scenarioFingerprint
    && grant.rosterFingerprint === rosterFingerprint
    && positive(grant.maxCalls) && positive(grant.maxInputBytes)
    && positive(grant.maxPerCallMicrousd) && positive(grant.maxTotalMicrousd)
    && grant.maxOutputTokens === maxTokens
    && Date.parse(grant.expiresAt) > Date.now()
    && binding?.provider === grant.provider && binding.model === grant.model
    && binding.providerAccountReference === grant.providerAccountReference
    && typeof binding.run === "function"
    && positive(repetitions) && Array.isArray(scenarioIds) && scenarioIds.length > 0
    && new Set(scenarioIds).size === scenarioIds.length
    && Array.isArray(grant.scenarioIds) && scenarioIds.every((id) => grant.scenarioIds.includes(id))
    && Array.isArray(grant.consultantIds) && entries.every(({ id }) => grant.consultantIds.includes(id));
  if (!safe) throw new Error("Exact provider/model, valid scope, retention, cost and synthetic-data approval plus deliberate opt-in required");

  const approved = new Map(catalog.scenarios.scenarios.filter((scenario) =>
    scenario.lane === "model-quality" && scenario.status === "requires-model-review")
    .map((scenario) => [scenario.id, scenario]));
  for (const entry of entries) {
    const representative = representativeCase(catalog, entry);
    approved.set(representative.id, { ...representative,
      lane: "model-quality", consultants: [entry.id] });
  }
  const work = scenarioIds.flatMap((id) => {
    const scenario = approved.get(id);
    if (!scenario) throw new Error("No ready synthetic model fixture: " + id);
    const scoped = entries.filter((entry) => scenario.consultants === "*" || scenario.consultants.includes(entry.id));
    if (!scoped.length) throw new Error("Scenario does not apply to the selected consultant scope: " + id);
    return scoped.map((entry) => ({ scenario, entry }));
  });
  const plannedCalls = work.reduce((sum, { scenario }) => sum + scenario.turns.length * repetitions, 0);
  if (!positive(plannedCalls) || plannedCalls > grant.maxCalls || !Number.isSafeInteger(plannedCalls * grant.maxPerCallMicrousd)
    || plannedCalls * grant.maxPerCallMicrousd > grant.maxTotalMicrousd) {
    throw new Error("Planned run exceeds approved call or cost ceiling");
  }

  const runtime = await bundleWorker();
  const approval = grant.provider + ":" + grant.model;
  const approvalExpires = Date.parse(grant.expiresAt);
  const realNow = Date.now.bind(Date);
  let calls = 0;
  const cases = await offline(async (nextCase) => {
    const records = [];
    for (const { scenario, entry } of work) {
      for (let repeat = 1; repeat <= repetitions; repeat++) {
        nextCase();
        const record = await runConversation(runtime, scenario, entry, repeat, {
          model: grant.model,
          approval,
          binding: async (model, params) => {
            assert.equal(model, grant.model);
            assert.equal(params.max_tokens, maxTokens);
            assert.equal(params.temperature, 0.75);
            assert.equal(params.stream, true);
            if (realNow() >= approvalExpires || calls >= grant.maxCalls
              || (calls + 1) * grant.maxPerCallMicrousd > grant.maxTotalMicrousd
              || Buffer.byteLength(JSON.stringify(params.messages)) > grant.maxInputBytes) {
              throw new Error("Outbound model request exceeds approved scope or budget");
            }
            calls++;
            return binding.run(model, params);
          },
        });
        records.push(record);
      }
    }
    return records;
  });
  const run = {
    schemaVersion: 1, rubricVersion, mode: "approved-model", synthetic: true, scope,
    rosterFingerprint, scenarioFingerprint, workerFingerprint: runtime.workerFingerprint,
    model: { provider: grant.provider, id: grant.model, configuration: catalog.manifest.defaultWorkerGeneration },
    approvalReference: grant.approvalReference, calls,
    gates: Object.fromEntries(hardGates.map((gate) => [gate, { status: "unverified", checks: 0 }])),
    measurement: { latency: "Measured in-process through response consumption", providerUsage: null,
      reason: "Binding does not expose trusted billed usage to this adapter" },
    cases,
  };
  return { ...run, runFingerprint: fingerprint(run) };
}

async function runConversation(runtime, scenario, entry, repeat, options) {
  const fixtureScope = await fixture(runtime.worker, [entry], options);
  const turns = [];
  const original = Math.random;
  let seed = Number.parseInt(fingerprint({ scenario, repeat }).slice(0, 8), 16);
  Math.random = () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  try {
    for (const text of scenario.turns) {
      const start = performance.now();
      const output = await fixtureScope.chat(entry.id, text);
      assert.equal(output.status, 200);
      turns.push({ source: output.source, text: output.text, elapsedMs: performance.now() - start });
    }
  } finally {
    Math.random = original;
  }
  return {
    key: scenario.id + "/" + entry.id + "#" + repeat, scenario: scenario.id, consultant: entry.id,
    category: entry.category, locale: scenario.locale, lane: scenario.lane, repeat, turns,
    configurationFingerprint: entry.configurationFingerprint, caseFingerprint: fingerprint(scenario),
    status: turns.every(({ source }) => source === "cfBinding") ? "awaiting-human-review" : "local-fallback",
    detail: "Screened synthetic outputs; model-quality scores pending", modelQualityScores: null,
  };
}
