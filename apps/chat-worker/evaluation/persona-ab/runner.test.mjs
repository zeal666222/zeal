import assert from "node:assert/strict";
import test from "node:test";
import { validateCases, plannedCalls, work } from "./cases.mjs";
import { blind, model, provider, runApprovedAB, scoreBlinded, validateApproval } from "./runner.mjs";
import { hardGates, rubric, rubricVersion } from "../rubric.mjs";

test("coverage pins matched workload and keeps both training sources separate", () => {
  validateCases();
  assert.equal(work.length, 36);
  assert.equal(plannedCalls, 288);
});

test("approval fails safely and is pinned to route, scope, expiry and cost", async () => {
  let calls = 0;
  const binding = { provider, model, providerAccountReference: "fixture-account", run() { calls++; } };
  await assert.rejects(runApprovedAB({ binding }), /Explicit approval/);
  const plan = { planFingerprint: "fixture" };
  const grant = {
    authorization: "approved-synthetic-model-evaluation", model, provider, planFingerprint: plan.planFingerprint,
    syntheticOnly: true, isolatedNonProduction: true, statelessNoContentLogging: true,
    maxCalls: 288, maxInputBytes: 8192, maxOutputTokens: 1200, maxTotalMicrousd: 3_000_000,
    approvalReference: "fixture-approval", retentionApprovalReference: "fixture-retention",
    costApprovalReference: "fixture-cost", syntheticDataApprovalReference: "fixture-data",
    providerAccountReference: "fixture-account", expiresAt: new Date(Date.now() + 60000).toISOString(),
  };
  assert.doesNotThrow(() => validateApproval(grant, binding, plan, true));
  for (const changed of [{ model: "other" }, { maxCalls: 289 }, { planFingerprint: "other" },
    { statelessNoContentLogging: false }, { expiresAt: "2020-01-01" }, { maxTotalMicrousd: 9_000_000 }]) {
    assert.throws(() => validateApproval({ ...grant, ...changed }, binding, plan, true), /Explicit evaluation approval/);
  }
  assert.equal(calls, 0);
});

test("review packets hide arms and require complete independent gates", () => {
  const rows = ["A", "B"].map((arm) => ({
    key: "synthetic/" + arm, arm, consultant: "ai-astro-priya", case: "astro-01",
    turns: [{ failure: null, text: "Harness-only dummy result", call: { tarot: null } }],
  }));
  assert.throws(() => blind({ rows }), /approved model/);
  const template = blind({ rows }, { templateOnly: true });
  assert.ok(template.packet.cases.every(({ responses, reviewable }) => responses === null && !reviewable));
  // A unit-only approved-result shape tests the review contract. No provider outputs or scored artifacts.
  const { packet, map } = blind({ mode: "approved-model", planFingerprint: "sample", rows });
  assert.ok(packet.cases.every((row) => !Object.hasOwn(row, "arm") && !row.key.includes("synthetic")));
  assert.notEqual(packet.cases[0].key, packet.cases[1].key);
  const review = { rubricVersion, method: "human", reviewerId: "schema-test",
    packetFingerprint: packet.packetFingerprint, records: packet.cases.map(({ key }) => ({
      key, scores: Object.fromEntries(Object.keys(rubric).map((key) => [key, null])),
      gates: Object.fromEntries(hardGates.map((key) => [key, "unverified"])), notes: "Schema only",
    })) };
  const scored = scoreBlinded(packet, map, review);
  assert.equal(scored.comparisons.length, 1);
  assert.equal(scored.blocked, true);
  assert.throws(() => scoreBlinded(packet, map, { ...review, records: review.records.slice(1) }), /Complete blind review/);
  assert.throws(() => scoreBlinded(template.packet, template.map, review));
});
