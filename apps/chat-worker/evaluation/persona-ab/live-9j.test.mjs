// The guarded production check of 9j-v1 is pinned offline: which consultants and cases, how many requests and model
// calls, the cost ceiling, and that every planned turn reaches the model with the right persona in each arm.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { liveCases9j, liveConsultants9j, liveContract9j, prepareLive9j } from "./live-9j.mjs";

const { plan, logs } = await prepareLive9j();

test("21 held-out single-turn cases: seven draft-persona consultants, one per category", () => {
  assert.equal(plan.contract, liveContract9j);
  assert.equal(liveCases9j.length, 21);
  assert.equal(Object.keys(liveConsultants9j).length, 7);
  assert.ok(Object.values(liveConsultants9j).every((id) => !/^ai-(?:astro-(?:priya|arjun)|tarot-(?:rhea|sophia)|numero-(?:sanjay|priyanka))$/u.test(id)));
});

test("each case: the opener is answered locally and the question reaches the model once, in both arms", () => {
  assert.equal(plan.rows.length, 42);
  assert.equal(plan.requests, 84);
  assert.equal(plan.modelCalls, 42);
  for (const row of plan.rows) {
    assert.equal(row.openerSource, "local", row.key);
    assert.equal(row.openerCalls, 0, row.key);
    assert.equal(row.replySource, "cfBinding", row.key);
    assert.equal(row.tarotDraw, false, row.key);
    assert.equal(row.calls.length, 1, row.key);
    const [call] = row.calls;
    assert.ok(call.promptBytes <= 7680, row.key + " " + call.promptBytes);
    assert.equal(call.maxTokens, 1200, row.key);
    const draft = row.arm === "B" ? "9j-v1" : null;
    assert.equal(call.marker, draft, row.key);
  }
  assert.deepEqual(logs, plan.rows.map(({ arm }) => arm === "B" ? "9j-v1" : null));
  assert.ok(plan.maxPromptBytes <= 7680);
});

test("the cost ceiling covers the worst case: every request reaching the model and retried to the limit", () => {
  assert.equal(plan.limits.maxProviderAttemptsPerRequest, 4);
  assert.ok(plan.worstCaseUsd <= plan.limits.costCapUsd, String(plan.worstCaseUsd));
  assert.ok(plan.expectedCeilingUsd < plan.worstCaseUsd);
});

test("the live plan is deterministic", () => {
  // A fresh process: the fixture's provider rate limit is module state, so a second build here would be throttled.
  const script = `const { prepareLive9j } = await import(${JSON.stringify(new URL("./live-9j.mjs", import.meta.url).href)});
    process.stdout.write("FP " + (await prepareLive9j()).plan.planFingerprint + "\\n");`;
  const output = execFileSync(process.execPath, ["--input-type=module", "-e", script], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  assert.equal(/FP ([0-9a-f]{64})/u.exec(output)?.[1], plan.planFingerprint);
});
