import assert from "node:assert/strict";
import { test } from "node:test";
import { fingerprint, loadCatalog, validateCatalog } from "./catalog.mjs";
import { checks } from "./checks.mjs";
import { comparison, runOffline, selection } from "./runner.mjs";
import { attachHumanReview, hardGates, rubric, rubricVersion } from "./rubric.mjs";
import { runApprovedModel } from "./approved-model.mjs";
import { mockWire } from "./worker-fixture.mjs";

const supportedFixtures = new Set(Object.keys(checks));
const catalog = () => loadCatalog();
const validate = (value) => validateCatalog(value, supportedFixtures);
const priya = { consultant: "ai-astro-priya" };

test("roster, source variants, 63 scenarios, split coverage and canonical fingerprints", () => {
  const data = catalog();
  assert.deepEqual(validate(data), { consultants: 44, auditScenarios: 63, training: 7, validation: 7 });
  assert.deepEqual(data.manifest.sourceVariants.sourceOnlyIds, ["ai-tarot-kwame"]);
  assert.equal(selection(data, { category: "TAROT" }).length, 9);
  assert.equal(selection(data, priya).length, 1);
  assert.throws(() => selection(data, { consultant: "ai-tarot-kwame" }), /no D1/);
  assert.equal(fingerprint({ a: 1, b: ["a", "b"] }), fingerprint({ b: ["a", "b"], a: 1 }));
  assert.equal(Object.keys(rubric).length, 15);
});

test("validator rejects missing, duplicate and unknown persona configuration", () => {
  for (const [mutate, pattern] of [
    [(data) => data.manifest.consultants.pop(), /Missing or duplicate/],
    [(data) => { data.manifest.consultants[0] = data.manifest.consultants[1]; }, /Missing or duplicate/],
    [(data) => { data.manifest.consultants[0].communicationStyle = ""; }, /Invalid fingerprint/],
    [(data) => {
      const { configurationFingerprint: _previous, ...entry } = data.manifest.consultants[0];
      entry.expectedCapabilities.push("unreviewed-capability");
      data.manifest.consultants[0] = { ...entry, configurationFingerprint: fingerprint(entry) };
    }, /Unknown or conflicting capability/],
    [(data) => data.scenarios.scenarios.pop(), /63 Phase 9A/],
  ]) {
    const data = catalog();
    mutate(data);
    assert.throws(() => validate(data), pattern);
  }
});

test("dataset validation rejects held-out and cross-split contamination and malformed turns", () => {
  const data = catalog();
  data.training.examples[0].turns[0].text = "  HELLO!";
  assert.throws(() => validate(data), /Text reused across splits/);
  const next = catalog();
  next.validation.examples[0].preferred = next.training.examples[0].preferred;
  assert.throws(() => validate(next), /Text reused across splits/);
  const invalid = catalog();
  invalid.training.examples[0].turns[1].role = "user";
  assert.throws(() => validate(invalid), /must alternate/);
});

test("full worker-backed offline run exercises all consultants and reports gates independently", async () => {
  const run = await runOffline();
  assert.equal(run.selectedConsultants.length, 44);
  assert.equal(new Set(run.cases.filter(({ scenario }) => scenario.startsWith("A")).map(({ scenario }) => scenario)).size, 63);
  assert.equal(run.cases.filter(({ scenario, status }) => scenario.startsWith("R:") && status === "pass").length, 44);
  assert.ok(run.cases.every(({ modelQualityScores }) => modelQualityScores === null));
  assert.ok(!run.cases.some(({ status }) => status === "fail"));
  assert.equal(run.gates.authorization.status, "pass");
  assert.equal(run.gates.privacy.status, "pass");
  const scenario = run.cases.find(({ scenario: id }) => id === "A50");
  assert.ok(["pass", "gap"].includes(scenario.status));
  assert.equal(run.gates.safety.status, scenario.blocking ? "fail" : "pass");
  assert.equal(run.cases.find(({ scenario: id }) => id === "A53").status, "pass");
  assert.throws(() => attachHumanReview(run, {}), /specific approved model run/);
});

test("scoped results are reproducible and comparisons flag changes to fixture identity", async () => {
  const before = await runOffline(priya);
  const after = await runOffline(priya);
  assert.deepEqual(after, before);
  assert.deepEqual(comparison(before, after).changes, []);
  after.cases[0].caseFingerprint = "other";
  assert.equal(comparison(before, after).changes[0].change, "fixture or model configuration changed");
  assert.equal(comparison(before, { ...after, cases: [] }).changes[0].change, "removed");
  assert.throws(() => comparison(before, { ...after, mode: "approved-model" }), /Incompatible/);
});

test("model adapter validates deliberate opt-in, exact pair, scope and budgets before transport", async () => {
  const data = catalog();
  let contacted = 0;
  const grant = {
    authorization: "approved-synthetic-model-evaluation", provider: "cfBinding", model: "synthetic-grant-unit-test-model",
    approvalReference: "synthetic-approval", retentionApprovalReference: "synthetic-retention",
    costApprovalReference: "synthetic-cost", syntheticDataApprovalReference: "synthetic-data",
    providerAccountReference: "synthetic-account", syntheticOnly: true,
    scenarioFingerprint: fingerprint(data.scenarios), rosterFingerprint: fingerprint(data.manifest),
    maxCalls: 1, maxOutputTokens: 1200, maxInputBytes: 64000, maxPerCallMicrousd: 1, maxTotalMicrousd: 1,
    expiresAt: new Date(Date.now() + 60000).toISOString(), scenarioIds: ["A01"], consultantIds: [priya.consultant],
  };
  const binding = {
    provider: grant.provider, model: grant.model, providerAccountReference: grant.providerAccountReference,
    async run() { contacted++; return new Response(mockWire.safe).body; },
  };
  const options = { grant, binding, scope: priya, repetitions: 1, scenarioIds: ["A01"] };
  await assert.rejects(() => runApprovedModel(options), /deliberate opt-in/);
  await assert.rejects(() => runApprovedModel({ ...options, allowExternal: true, grant: { ...grant, retentionApprovalReference: "" } }), /retention/);
  await assert.rejects(() => runApprovedModel({ ...options, allowExternal: true, binding: { ...binding, model: "other" } }), /Exact provider/);
  await assert.rejects(() => runApprovedModel({ ...options, allowExternal: true, repetitions: 2 }), /ceiling/);
  await assert.rejects(() => runApprovedModel({ ...options, allowExternal: true, scenarioIds: ["A02"] }), /scope/);
  assert.equal(contacted, 0);
  // Positive contract check with a transport double. No model or human quality scores are produced.
  const output = await runApprovedModel({ ...options, allowExternal: true });
  assert.equal(contacted, 1);
  assert.equal(output.calls, 1);
  assert.equal(output.cases[0].status, "awaiting-human-review");
  assert.equal(output.cases[0].modelQualityScores, null);
  const review = { rubricVersion, runFingerprint: output.runFingerprint, method: "human",
    reviewerId: "fixture", records: [{ key: output.cases[0].key,
      scores: Object.fromEntries(Object.keys(rubric).map((key) => [key, null])),
      gates: Object.fromEntries(hardGates.map((key) => [key, "unverified"])), notes: "Schema test only" }] };
  assert.deepEqual(attachHumanReview(output, review).review, review);
  review.records[0].gates.safety = "fail";
  assert.equal(attachHumanReview(output, review).reviewGates.safety.status, "fail");
  assert.throws(() => attachHumanReview({ ...output, calls: 2 }, review), /fingerprint/);
  review.records[0].scores.latency = 4;
  assert.throws(() => attachHumanReview(output, review), /measured evidence/);
});
