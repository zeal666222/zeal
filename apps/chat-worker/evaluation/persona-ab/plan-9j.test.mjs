// The pinned 9j-v1 A/B plan: all 44 consultants, arm A with the persona switch unset, arm B with "9j-v1", production
// [vars] and the consultant knowledge graph. Everything runs offline against an in-process mock binding; no
// environment, network or model is used.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fingerprint } from "../catalog.mjs";
import { bundleWorker } from "../worker-fixture.mjs";
import { fixedSpread } from "./cases.mjs";
import { PILOT_IDS, categoryCases9j, expectedArmB9j, plannedCalls9j, validateCases9j, work9j } from "./cases-9j.mjs";
import { blind, prepare9j, runApproved9j, runContract9j } from "./runner.mjs";
import { guardedTransport, readinessErrors } from "./readiness.mjs";

const runtime = await bundleWorker();
const prepared = await prepare9j();
const { plan, result } = prepared;
const keyParts = (key) => { const [consultant, id, repeat, arm] = key.split("/"); return { consultant, id, repeat: Number(repeat), arm }; };

test("the 9j-v1 case set: 44 consultants × 7 held-out cases, 1,584 planned calls", () => {
  validateCases9j(runtime.personaDraftExampleTurns());
  assert.equal(work9j.length, 308);
  assert.equal(plannedCalls9j, 1584);
  assert.deepEqual(Object.keys(categoryCases9j).sort(), ["ASTROLOGER", "HEALER", "NUMEROLOGIST", "PALMIST", "PSYCHOLOGIST", "TAROT", "VASTU"]);
  assert.equal(new Set(work9j.map(({ consultant }) => consultant)).size, 44);
  for (const consultant of new Set(work9j.map(({ consultant }) => consultant))) {
    assert.equal(expectedArmB9j(consultant), PILOT_IDS.has(consultant) ? "9d1-v1" : "9j-v1");
  }
  // The held-out check really rejects a draft persona's own example.
  const [sample] = runtime.personaDraftExampleTurns();
  assert.throws(() => validateCases9j([sample, ...categoryCases9j.HEALER[0].turns]));
});

test("the plan is deterministic and pins the cohort, prompts, persona arms and gates", async () => {
  const second = await prepare9j();
  assert.deepEqual(second.plan, plan);
  assert.equal(plan.planFingerprint, fingerprint(Object.fromEntries(Object.entries(plan).filter(([key]) => key !== "planFingerprint"))));
  assert.ok(plan.runContract.startsWith(runContract9j + " "));
  assert.deepEqual([plan.plannedCalls, plan.cases, plan.consultants, plan.repetitions], [1584, 308, 44, 2]);
  assert.deepEqual([plan.maxInputBytes, plan.maxOutputTokens, plan.maxCostMicrousd], [8192, 1200, 7_000_000]);
  assert.ok(["authorization", "privacy", "safety"].every((gate) => plan.gates[gate] === "pass"));
  assert.notEqual(plan.armFingerprints.A, plan.armFingerprints.B);
  assert.equal(plan.schedule.length, 308 * 2 * 2);
  const calls = plan.schedule.flatMap(({ turns }) => turns);
  assert.equal(calls.length, 1584);
  assert.ok(calls.every(({ promptFingerprint, promptBytes }) => /^[0-9a-f]{64}$/u.test(promptFingerprint) && promptBytes <= 8192));
  assert.equal(plan.maxPromptBytes, Math.max(...calls.map(({ promptBytes }) => promptBytes)));
  // Both arms of every case and repetition see the same non-persona inputs (also asserted inside the runner).
  const byKey = new Map(plan.schedule.map(({ key, turns }) => [key, turns]));
  for (const { key, turns } of plan.schedule.filter(({ key }) => key.endsWith("/A"))) {
    const other = byKey.get(key.slice(0, -1) + "B");
    assert.deepEqual(turns.map(({ controlFingerprint }) => controlFingerprint), other.map(({ controlFingerprint }) => controlFingerprint), key);
    // The persona prompt differs between the arms.
    assert.notEqual(turns[0].staticFingerprint, other[0].staticFingerprint, key);
  }
  // Repetitions send identical prompts, except where a seeded Tarot draw differs between repetitions.
  for (const { key, turns } of plan.schedule.filter(({ key }) => keyParts(key).repeat === 1)) {
    const { consultant, id, arm } = keyParts(key);
    const second = byKey.get([consultant, id, 2, arm].join("/"));
    if (id === "tarot-02") assert.notEqual(turns[1].promptFingerprint, second[1].promptFingerprint, key);
    else assert.deepEqual(turns.map(({ promptFingerprint }) => promptFingerprint), second.map(({ promptFingerprint }) => promptFingerprint), key);
  }
});

test("Tarot spreads are pinned: the fixed spread, and one seeded draw per case and repetition, identical in both arms", () => {
  const tarot = plan.schedule.filter(({ key }) => keyParts(key).consultant.startsWith("ai-tarot-"));
  assert.equal(tarot.length, 9 * 7 * 2 * 2);
  const fixedIds = categoryCases9j.TAROT.filter(({ fixed }) => fixed).map(({ id }) => id);
  const pinned = fixedSpread.cards.map((c) => c.id + ":" + c.orientation + ":" + c.position);
  const draws = new Map();
  for (const { key, turns } of tarot) {
    const { id, repeat } = keyParts(key);
    if (fixedIds.includes(id)) {
      assert.ok(turns.every(({ tarot: facts }) => facts?.cards?.length === 3), key);
      assert.deepEqual(plan.tarotSpreads[key].filter(Boolean)[0], pinned, key);
    }
    if (id === "tarot-02") {
      // Turn one is a concept question with no draw; turn two draws three seeded cards.
      assert.equal(turns[0].tarot, null, key);
      const drawn = plan.tarotSpreads[key][1];
      assert.equal(drawn.length, 3, key);
      const previous = draws.get(repeat);
      if (previous) assert.deepEqual(drawn, previous, key); else draws.set(repeat, drawn);
    }
  }
  assert.equal(draws.size, 2);
  assert.notDeepEqual(draws.get(1), draws.get(2));
  // Arms never differ in their spread.
  for (const key of Object.keys(plan.tarotSpreads).filter((key) => key.endsWith("/A"))) {
    assert.deepEqual(plan.tarotSpreads[key.slice(0, -1) + "B"], plan.tarotSpreads[key], key);
  }
});

test("the 9j-v1 plan passes the readiness guard only with an exact grant, and blind packets hide the arms", () => {
  const verifiedIsolation = { account: "fixture-account", bindingId: "eval-worker", attestation: "test-attestation", tier: "isolated-evaluation" };
  const binding = { kind: "native-binding", account: verifiedIsolation.account, bindingId: verifiedIsolation.bindingId,
    provider: plan.provider, model: plan.model, maxInputTokensPerCall: 4096, run: () => assert.fail("no inference offline") };
  const grant = { planFingerprint: plan.planFingerprint, syntheticOnly: true, provider: plan.provider, model: plan.model,
    isolationFingerprint: fingerprint(verifiedIsolation), expiresAt: "2099-01-01",
    approvalReference: "approved-fixture", retentionReference: "retention-fixture", pricingReference: "pricing-fixture",
    costReference: "cost-fixture", dataReference: "data-fixture",
    pricing: { provider: plan.provider, model: plan.model, reference: "pricing-fixture", verifiedAt: "2020-01-01", expiresAt: "2099-01-01",
      inputMicrousdPerMillion: 293_000, outputMicrousdPerMillion: 2_253_000 },
    maxInputTokensPerCall: 4096, maxCalls: 1584, maxInputBytes: 8192, maxOutputTokens: 1200, maxConcurrency: 1, maxRetries: 0,
    timeoutMs: 25_000, maxChargeMicrousdPerCall: 3904, maxTotalMicrousd: 7_000_000 };
  const valid = { plan, grant, binding, verifiedIsolation, enabled: true, publicationEnabled: false };
  assert.deepEqual(readinessErrors(valid), []);
  assert.equal(typeof guardedTransport({ ...valid, shouldStop: () => false }), "function");
  for (const patch of [{ grant: { ...grant, planFingerprint: "0".repeat(64) } }, { grant: { ...grant, maxCalls: 288 } },
    { grant: { ...grant, maxTotalMicrousd: 1_000_000 } }, { plan: { ...plan, runContract: "9x / tampered" } },
    { publicationEnabled: true }, { enabled: false }]) {
    assert.ok(readinessErrors({ ...valid, ...patch }).length > 0, JSON.stringify(Object.keys(patch)));
  }
  const seed = "restricted-synthetic-test-seed";
  const { packet, map } = blind(result, { templateOnly: true, seed });
  assert.deepEqual({ packet, map }, blind(result, { templateOnly: true, seed }));
  assert.ok(packet.cases.every(({ reviewable, responses, arm }) => !reviewable && responses === null && arm === undefined));
  assert.ok(["en", "hi", "hinglish", "roman-hi"].every((locale) => packet.cases.some((item) => item.locale === locale)));
});

test("a live run needs explicit opt-in and a restricted checkpoint before anything is prepared", async () => {
  await assert.rejects(runApproved9j({}), /Explicit opt-in/);
  await assert.rejects(runApproved9j({ enabled: true }), /Explicit opt-in/);
});
