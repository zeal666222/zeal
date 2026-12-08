import assert from "node:assert/strict";
import { test } from "node:test";
import { fingerprint } from "../catalog.mjs";
import { blind, prepareCurrent, runApprovedCurrent } from "./runner.mjs";
import { guardedTransport, readinessErrors } from "./readiness.mjs";

const prepared = await prepareCurrent();

test("current matched plan pins full prompts, coverage and blank blinded review", async () => {
  const { plan, result, metrics } = prepared;
  const second = await prepareCurrent();
  assert.deepEqual(plan, second.plan);
  assert.equal(plan.plannedCalls, 216);
  assert.equal(plan.cases, 42);
  assert.notEqual(plan.armFingerprints.A, plan.armFingerprints.B);
  assert.ok(result.rows.every(({ turns }) => turns.every(({ call, screeningMs }) =>
    call.workerPromptBytes === call.promptBytes && Number.isFinite(screeningMs))));
  for (const arm of ["A", "B"]) {
    assert.equal(metrics[arm].actualTotalTokens, null);
    assert.equal(metrics[arm].actualInputTokens, null);
    assert.equal(metrics[arm].estimatedCostAt300PerTurnUsd, null);
  }
  const seed = "restricted-synthetic-test-seed";
  const { packet, map } = blind(result, { templateOnly: true, seed });
  assert.deepEqual({ packet, map }, blind(result, { templateOnly: true, seed }));
  assert.ok(packet.cases.some(({ locale }) => locale === "roman-hi"));
  assert.ok(packet.cases.every(({ reviewable, responses, arm }) => !reviewable && responses === null && arm === undefined));
});

function options(run) {
  const messages = [{ role: "user", content: "Fictional fixture." }];
  const definition = { synthetic: true, runContract: "9m1-v1 test", provider: "cfBinding", model: "fixture-model",
    plannedCalls: 2, maxInputBytes: 500, maxOutputTokens: 1200,
    gates: { safety: "pass", privacy: "pass", authorization: "pass" },
    schedule: [{ key: "case/A", turns: [0,1].map(() => ({ promptFingerprint: fingerprint(messages) })) }] };
  const plan = { ...definition, planFingerprint: fingerprint(definition) };
  const verifiedIsolation = { account: "fixture-account", bindingId: "eval-worker", attestation: "test-attestation", tier: "isolated-evaluation" };
  const binding = { kind: "native-binding", account: verifiedIsolation.account, bindingId: verifiedIsolation.bindingId,
    provider: plan.provider, model: plan.model, maxInputTokensPerCall: 100, run };
  const grant = { ...plan, syntheticOnly: true, isolationFingerprint: fingerprint(verifiedIsolation), expiresAt: "2099-01-01",
    approvalReference: "approved-fixture", retentionReference: "retention-fixture", pricingReference: "pricing-fixture", costReference: "cost-fixture", dataReference: "data-fixture",
    pricing: { provider: plan.provider, model: plan.model, reference: "pricing-fixture", verifiedAt: "2020-01-01", expiresAt: "2099-01-01",
      inputMicrousdPerMillion: 100, outputMicrousdPerMillion: 100 },
    maxInputTokensPerCall: 100, maxCalls: 2, maxConcurrency: 1, maxRetries: 0, timeoutMs: 25, maxChargeMicrousdPerCall: 2, maxTotalMicrousd: 4 };
  return { plan, grant, binding, verifiedIsolation, enabled: true, publicationEnabled: false, shouldStop: () => false,
    params: { messages, max_tokens: 1200, temperature: 0.75, stream: true } };
}
test("missing, mismatched, nonisolated, production and inadequate approvals fail closed", () => {
  const valid = options(() => assert.fail("unexpected inference"));
  assert.deepEqual(readinessErrors(valid), []);
  for (const patch of [{ enabled: false }, { publicationEnabled: true }, { grant: null }, { verifiedIsolation: null },
    { binding: { ...valid.binding, endpoint: "https://zeal-chat.invalid" } },
    { binding: { ...valid.binding, model: "different" } },
    { plan: { ...valid.plan, synthetic: false } },
    { plan: { ...valid.plan, gates: { ...valid.plan.gates, safety: "fail" } } },
    { grant: { ...valid.grant, maxTotalMicrousd: 3 } }, { grant: { ...valid.grant, maxRetries: 1 } },
    { grant: { ...valid.grant, expiresAt: "2001-01-01" } }]) {
    assert.throws(() => guardedTransport({ ...valid, ...patch }));
  }
});

test("fingerprint, concurrency, attempts, emergency stop and timeout controls guard fixture transport", async () => {
  let calls = 0;
  const o = options(() => { calls++; return new Response("fixture").body; });
  const dispatch = guardedTransport(o);
  const invoke = (i, params = o.params) => dispatch("case/A/" + i, o.plan.model, params);
  await assert.rejects(invoke(0, { ...o.params, messages: [{ role: "user", content: "private marker@example.invalid" }] }));
  const stream = await invoke(0);
  await assert.rejects(invoke(1));
  await new Response(stream).text();
  await assert.rejects(invoke(0));
  await new Response(await invoke(1)).text();
  await assert.rejects(invoke(1));
  assert.equal(calls, 2);
  await assert.rejects(guardedTransport({ ...o, shouldStop: () => true })("case/A/0", o.plan.model, o.params));
  const timeout = guardedTransport(options(() => new Promise(() => {})));
  await assert.rejects(timeout("case/A/0", o.plan.model, o.params), /timeout/u);
  await assert.rejects(timeout("case/A/1", o.plan.model, o.params), /scope rejected/u);
  const hungStream = guardedTransport(options(() => new ReadableStream({ pull: () => new Promise(() => {}) })));
  await assert.rejects(new Response(await hungStream("case/A/0", o.plan.model, o.params)).text(), /timeout/u);
  const error = guardedTransport(options(() => { throw Error("fixture provider error"); }));
  await assert.rejects(error("case/A/0", o.plan.model, o.params), /fixture provider error/u);
  await assert.rejects(error("case/A/1", o.plan.model, o.params), /scope rejected/u);
});

test("admitted mocked native transport uses exact plan once per turn and reports usage separately from costs", async () => {
  const { plan } = prepared;
  const o = options(() => new Response('data: {"choices":[{"delta":{"content":"Synthetic fixture reply."}}]}\n\ndata: {"usage":{"prompt_tokens":40,"completion_tokens":5,"total_tokens":45}}\n\ndata: [DONE]\n\n').body);
  Object.assign(o.binding, { model: plan.model, maxInputTokensPerCall: 8192 });
  Object.assign(o.grant, { model: plan.model, planFingerprint: plan.planFingerprint, maxCalls: 216, maxInputBytes: plan.maxInputBytes,
    maxInputTokensPerCall: 8192, maxChargeMicrousdPerCall: 2, maxTotalMicrousd: 432, timeoutMs: 1500 });
  o.grant.pricing.model = plan.model;
  const checkpoints = [];
  // This is a local transport double. The runner does not assign quality scores.
  const result = await runApprovedCurrent({ ...o, checkpoint: (row) => checkpoints.push(row.key) });
  assert.equal(checkpoints.length, 168);
  assert.equal(result.rows.flatMap(({ turns }) => turns).length, 216);
  assert.equal(result.metrics.A.actualTotalTokens, 108 * 45);
  assert.equal(result.metrics.A.actualBilledCostUsd, null);
  assert.ok(result.metrics.A.providerUsagePriceUsd > 0);
});
