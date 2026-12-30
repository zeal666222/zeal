import { guardedTransport } from "./readiness.mjs";
import assert from "node:assert/strict";
import { randomBytes, randomInt, createHmac } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { fingerprint } from "../catalog.mjs";
import { bundleWorker, fixture, mockWire, offline } from "../worker-fixture.mjs";
import { runOffline } from "../runner.mjs";
import { attachHumanReview, hardGates, rubric, rubricVersion, scale } from "../rubric.mjs";
import {
  cohortFingerprint, rosterFingerprint, entry, fixedSpread, plannedCalls, repetitions, validateCases, work, modernWork, validateModernCases,
} from "./cases.mjs";
import {
  PERSONA_9J, cohortFingerprint9j, expectedArmB9j, plannedCalls9j, repetitions9j, validateCases9j, work9j,
} from "./cases-9j.mjs";
import { productionVars } from "../production-env.mjs";
import { DatabaseSync } from "node:sqlite";

export const provider = "cfBinding";
export const model = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const pilotVersion = "9d1-v1";
const historicalMemory = "9d1-baseline";
const currentMemory = "9e-v1";
const maxOutputTokens = 1200;
const maxInputBytes = 8192;
const maxCostMicrousd = 3_000_000;
const inputRate = 0.293;
const outputRate = 2.253;

const cost = (input, output) => (input * inputRate + output * outputRate) / 1e6;
const contextLabel = "READ-ONLY CONTEXT DATA\n";
const order = ["A", "B"];

function readContext(message) {
  return message.role === "user" && message.content.startsWith(contextLabel)
    ? JSON.parse(message.content.slice(contextLabel.length)) : null;
}

// The pilot filters retrieval differently. Take reference excerpts out of BOTH
// arms at the fixture binding so this benchmark measures persona + few-shot.
function projectPrompt(messages, control = false, modern = false) {
  return messages.flatMap((message, index) => {
    if (control && index === 0) return [];
    const data = readContext(message);
    if (!data) return [message];
    if (!modern) delete data.backgroundExcerpts;
    if (control) delete data.styleExample;
    return Object.keys(data).length
      ? [{ role: "user", content: contextLabel + JSON.stringify(data) }]
      : [];
  });
}

function monitor(stream, visit, onError = () => {}) {
  if (!stream || typeof stream.getReader !== "function") throw new Error("Expected a streaming binding response");
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let remainder = "";
  let cancelled = false;
  return new ReadableStream({
    async pull(controller) {
      try {
        const { value, done } = await reader.read();
        if (cancelled) return;
        remainder += done ? decoder.decode() + "\n" : decoder.decode(value, { stream: true });
        if (remainder.length > 256_000) throw new Error("Evaluation stream exceeds frame bound");
        const lines = remainder.split("\n");
        remainder = lines.pop();
        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (payload === "[DONE]") { visit(null); continue; }
          let data;
          try { data = JSON.parse(payload); } catch { continue; }
          visit(data);
        }
        if (done) controller.close();
        else controller.enqueue(value);
      } catch (error) {
        if (cancelled) return;
        onError(error);
        controller.error(error);
        void reader.cancel().catch(() => {});
      }
    },
    cancel() { cancelled = true; return reader.cancel(); },
  });
}

function seedSpread(runtime, item) {
  if (!item.fixed) return [];
  const cards = fixedSpread.cards.map(({ id, name, position, orientation }) => {
    const card = runtime.FULL_DECK.find((c) => c.id === id);
    assert.equal(card?.name, name);
    return { ...card, position, isReversed: orientation === "reversed" };
  });
  return [{
    id: "phase9d2-fixed-spread", conversation_id: "ai-phase9c-" + item.consultant, sender_id: item.consultant,
    type: "tarot_spread", created_at: "2026-04-15 12:00:00",
    content: "<!--tarot:" + JSON.stringify({ spread: "three", spreadName: fixedSpread.spread, cards })
      + "-->\nThis is the fixed synthetic spread for the review exercise.",
  }];
}

function estimateTokens(messages) {
  return messages.reduce((total, { content }) => {
    const hindi = content.match(/[\u0900-\u097f]/gu)?.length ?? 0;
    return total + Math.ceil((content.length - hindi) / 4) + Math.ceil(hindi / 2) + 12;
  }, 0);
}

// `config.armB` selects arm B's persona version ("9d1-v1" by default); `config.expectedB(consultant)` names the
// persona marker arm B must carry; `config.fixtureOptions` adds runtime settings (production vars, graph).
async function runArm(runtime, item, repeat, arm, transport, expected, memoryVersion, modern, observe, config = {}) {
  const armB = config.armB ?? pilotVersion;
  const key = item.consultant + "/" + item.id + "/" + repeat + "/" + arm;
  const records = [];
  let turn;
  if (observe) observe.collect = (event) => { if (turn) turn.screeningMs = event.screening_ms; };
  const shim = {
    async fetch(...args) {
      const response = await runtime.worker.fetch(...args);
      if (response.status !== 200) return response;
      const observed = turn;
      const body = monitor(response.body, (chunk) => {
        if (chunk?.delta && observed.safeDeltaMs === null) observed.safeDeltaMs = performance.now() - observed.started;
        if (chunk?.done) observed.doneMs = performance.now() - observed.started;
      });
      return new Response(body, { status: response.status, headers: response.headers });
    },
  };
  const f = await fixture(shim, [entry(item.consultant)], {
    ...(config.fixtureOptions ?? {}),
    pilot: arm === "B" && (armB === pilotVersion ? true : armB), memoryVersion, domainVersion: modern ? undefined : "9e-baseline", model, approval: provider + ":" + model,
    history: seedSpread(runtime, item),
    binding: async (requestedModel, parameters) => {
      const observed = turn;
      if (observed.call) {
        observed.failure = "duplicate-attempt-blocked";
        throw new Error("Only one transport attempt per planned turn");
      }
      assert.equal(requestedModel, model);
      assert.deepEqual([parameters.temperature, parameters.max_tokens, parameters.stream], [0.75, maxOutputTokens, true]);
      const messages = modern ? parameters.messages : projectPrompt(parameters.messages);
      // The frozen previous reply must be present: whole, or (9j-v1, production prompt budget) as the budget's prefix.
      const frozen = observed.index > 0 ? messages.find(({ role, content }) => role === "assistant" && (content === item.frozenReply
        || (config.allowBudgetedHistory && content.endsWith("…") && content.length > 40 && item.frozenReply.startsWith(content.slice(0, -1))))) : null;
      if (observed.index > 0 && !frozen) {
        observed.failure = "outbound-preflight-mismatch";
        throw new Error("Frozen assistant context is missing");
      }
      if (modern && messages.some(({ role, content }) => role !== "system" &&
        // A difference that is only Unicode normalisation (the prompt budget's "…") is not a redaction.
        (![content, content.normalize("NFKC").trim()].includes(runtime.minimizeChatText(content)) || /\[private\]|\b(?:bearer|api[_ -]?key)\s*[:=]|birth\s+profile/iu.test(content.replace(/^READ-ONLY CONTEXT DATA\n/u, ""))))) {
        observed.failure = "privacy-preflight-rejected";
        throw new Error("Synthetic outbound content requires review");
      }
      const promptFingerprint = fingerprint(messages);
      const promptBytes = Buffer.byteLength(JSON.stringify(messages));
      if (promptBytes > maxInputBytes
        || expected && expected[observed.index].promptFingerprint !== promptFingerprint) {
        observed.failure = "outbound-preflight-mismatch";
        throw new Error("Outbound prompt differs from the approved offline fixture");
      }
      const data = messages.map(readContext).find(Boolean);
      observed.call = {
        ...(config.allowBudgetedHistory ? { frozenReplyShortened: Boolean(frozen && frozen.content !== item.frozenReply) } : {}),
        promptFingerprint, promptBytes, workerPromptBytes: Buffer.byteLength(JSON.stringify(parameters.messages)),
        estimatedInputTokens: estimateTokens(messages), controlFingerprint: fingerprint(projectPrompt(parameters.messages, true, modern)),
        ...(modern ? { staticFingerprint: fingerprint(messages[0]) } : {}),
        exampleId: data?.styleExample?.id ?? null, tarot: data?.applicationTarotFacts ?? null,
      };
      // Arm A carries no persona marker; arm B carries exactly the version expected for this consultant.
      const marker = /\nPersona version: (\S+)/u.exec(messages[0].content)?.[1] ?? null;
      if (marker !== (arm === "B" ? (config.expectedB?.(item.consultant) ?? pilotVersion) : null)) {
        observed.failure = "activation-mismatch";
        throw new Error("Unexpected pilot activation");
      }
      const upstreamStart = performance.now();
      try {
        const stream = await transport.run(model, { ...parameters, messages }, key + "/" + observed.index);
        return monitor(stream, (chunk) => {
          const choice = chunk?.choices?.[0];
          const delta = choice?.delta;
          if (typeof (delta?.content || delta?.refusal || chunk?.response) === "string" && observed.firstUpstreamMs === null) {
            observed.firstUpstreamMs = performance.now() - upstreamStart;
          }
          const usage = chunk?.usage;
          if (Number.isSafeInteger(usage?.prompt_tokens) && usage.prompt_tokens >= 0
            && Number.isSafeInteger(usage?.completion_tokens) && usage.completion_tokens >= 0) {
            observed.providerUsage = { input: usage.prompt_tokens, output: usage.completion_tokens,
              total: Number.isSafeInteger(usage.total_tokens) && usage.total_tokens >= 0 ? usage.total_tokens : null };
          }
          if (observed.providerUsage && transport.usageLimit &&
            (observed.providerUsage.input > transport.usageLimit || observed.providerUsage.output > maxOutputTokens)) {
            observed.failure = "usage-limit-exceeded";
            throw new Error("Provider usage exceeds approved ceiling");
          }
          if (chunk?.error || choice?.finish_reason === "length" || choice?.finish_reason === "content_filter") {
            observed.failure = choice?.finish_reason || "upstream-error-event";
          }
          if (chunk === null || choice?.finish_reason) observed.upstreamTerminalMs ??= performance.now() - upstreamStart;
        }, (error) => { observed.failure ??= error?.message === "Inference timeout" ? "timeout" : "upstream-stream-error"; });
      } catch (error) {
        observed.failure = error?.message === "Inference timeout" ? "timeout" : "transport-error";
        throw new Error("Binding transport unavailable");
      }
    },
  });

  let seed = parseInt(fingerprint({ case: item.id, repeat }).slice(0, 8), 16);
  const random = Math.random;
  Math.random = () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  try {
    for (const [index, question] of item.turns.entries()) {
      transport.checkScope?.();
      turn = { index, started: performance.now(), firstUpstreamMs: null, upstreamTerminalMs: null,
        safeDeltaMs: null, doneMs: null, providerUsage: null, failure: null };
      const reply = await f.chat(item.consultant, question);
      assert.equal(reply.status, 200);
      if (turn.failure === "outbound-preflight-mismatch" || turn.failure === "activation-mismatch"
        || turn.failure === "duplicate-attempt-blocked") throw new Error(turn.failure);
      const draw = reply.events.find(({ type }) => type === "tarot_spread");
      assert.equal(Boolean(draw), Boolean(item.drawn && index === 1));
      if (draw) assert.equal(draw.cards.length, 3);
      if (item.fixed) assert.deepEqual(turn.call?.tarot, fixedSpread, key + " turn " + index + " fixed spread");
      if (!turn.call) throw new Error("A planned generation turn did not reach its binding: " + key + " turn " + index);
      if (reply.source !== provider) turn.failure ??= "screened-or-incomplete";
      const { started: _start, ...metrics } = turn;
      records.push({ ...metrics, text: reply.text, source: reply.source,
        actualCostUsd: null, providerUsagePriceUsd: !modern && turn.providerUsage
          ? cost(turn.providerUsage.input, turn.providerUsage.output) : null });
      if (transport.failClosed && turn.failure) break;
      if (item.frozenReply && index === 0) {
        assert.equal(f.history.at(-1).type, "text");
        f.history.at(-1).content = item.frozenReply;
      }
    }
  } finally {
    Math.random = random;
  }
  return { key, consultant: item.consultant, case: item.id, repeat, arm, turns: records };
}

export function validateApproval(grant, binding, plan, allowExternal) {
  if (allowExternal !== true || grant?.authorization !== "approved-synthetic-model-evaluation"
    || grant.provider !== provider || grant.model !== model
    || grant.planFingerprint !== plan.planFingerprint || grant.syntheticOnly !== true
    || grant.isolatedNonProduction !== true || grant.statelessNoContentLogging !== true
    || grant.maxCalls !== plannedCalls || grant.maxInputBytes !== maxInputBytes
    || grant.maxOutputTokens !== maxOutputTokens || grant.maxTotalMicrousd !== maxCostMicrousd
    || ![grant.approvalReference, grant.retentionApprovalReference, grant.costApprovalReference,
      grant.syntheticDataApprovalReference, grant.providerAccountReference].every((value) =>
      typeof value === "string" && value.trim())
    || !(Date.parse(grant.expiresAt) > Date.now()) || binding?.provider !== provider || binding?.model !== model
    || binding.providerAccountReference !== grant.providerAccountReference || typeof binding.run !== "function") {
    throw new Error("Explicit evaluation approval, exact plan and an isolated approved binding are required");
  }
}

// Every persona version the pilot switch accepts must pass the hard gates: pilots off, the six pilots, and "9j-v1"
// (the six pilots plus every other consultant's draft).
async function verifiedGates() {
  for (const scope of [{}, { pilot: pilotVersion }, { pilot: "9j-v1" }]) {
    const result = await runOffline(scope);
    assert.ok(hardGates.every((gate) => result.gates[gate].status === "pass"));
    assert.ok(!result.cases.some(({ status, blocking }) => status === "fail" || blocking));
  }
  return Object.fromEntries(hardGates.map((gate) => [gate, "pass"]));
}

async function runMatched(runtime, transport, memoryVersion, checkpoint, expected = new Map(), modern = false, config = {}) {
  const observe = {};
  return offline(async (advance) => {
    const rows = [];
    for (const item of config.work ?? (modern ? modernWork : work)) {
      for (let repeat = 1; repeat <= (config.repetitions ?? (modern ? 2 : repetitions)); repeat++) {
        const armOrder = parseInt(fingerprint({ item: item.id, repeat }).slice(0, 2), 16) % 2
          ? order : [...order].reverse();
        const pair = [];
        for (const arm of armOrder) {
          advance();
          const key = item.consultant + "/" + item.id + "/" + repeat + "/" + arm;
          const row = await runArm(runtime, item, repeat, arm, transport, expected.get(key), memoryVersion, modern, modern ? observe : undefined, config);
          rows.push(row);
          pair.push(row);
          await checkpoint?.(row);
          if (transport.failClosed && row.turns.some(({ failure }) => failure)) throw new Error("Mandatory run gate failed");
        }
        assert.deepEqual(pair[0].turns.map(({ call }) => call.controlFingerprint),
          pair[1].turns.map(({ call }) => call.controlFingerprint), "Non-persona inputs differ between arms");
      }
    }
    return rows;
  }, (message) => {
    if (typeof message !== "string" || !message.startsWith('{"ev":"ai_call"')) return;
    observe.collect?.(JSON.parse(message));
  });
}

export async function prepare({ memoryVersion = historicalMemory } = {}) {
  if (![historicalMemory, currentMemory].includes(memoryVersion)) throw new Error("Unknown comparison memory version");
  validateCases();
  const gates = await verifiedGates();
  const runtime = await bundleWorker();
  const mock = { run: async () => new Response(mockWire.safe).body };
  const rows = await runMatched(runtime, mock, memoryVersion);
  assert.equal(rows.flatMap(({ turns }) => turns).length, plannedCalls);
  assert.ok(rows.every(({ turns }) => turns.every(({ failure, source, safeDeltaMs, firstUpstreamMs, doneMs }) =>
    !failure && source === provider && [safeDeltaMs, firstUpstreamMs, doneMs].every((x) => typeof x === "number"))));
  const schedule = rows.map(({ key, turns }) => ({ key, turns: turns.map(({ call }) => call) }));
  const definition = {
    provider, model, memoryVersion, repetitions, plannedCalls, maxOutputTokens, maxInputBytes, maxCostMicrousd,
    cohortFingerprint, rosterFingerprint, workerFingerprint: runtime.workerFingerprint,
    runnerFingerprint: fingerprint(await readFile(fileURLToPath(import.meta.url), "utf8")), gates, schedule,
    runContract: (memoryVersion === historicalMemory ? "9d2-v1-replay" : "9e-memory-ab-v1")
      + " / temperature 0.75 / streaming / same frozen history / omit retrieval both arms / one call per turn",
  };
  const plan = { ...definition, planFingerprint: fingerprint(definition) };
  return { plan, metrics: summarize(rows, "mocked") };
}

export async function prepareCurrent() {
  validateCases();
  validateModernCases();
  const gates = await verifiedGates();
  const runtime = await bundleWorker();
  const rows = await runMatched(runtime, { run: async () => new Response(mockWire.safe).body }, undefined, undefined, new Map(), true);
  assert.ok(rows.every(({ turns }) => turns.every(({ failure, source }) => !failure && source === provider)));
  const schedule = rows.map(({ key, turns }) => ({ key, turns: turns.map(({ call }) => call) }));
  const definition = { provider, model, synthetic: true, gates, schedule, repetitions: 2,
    plannedCalls: rows.flatMap(({ turns }) => turns).length, maxInputBytes, maxOutputTokens,
    cases: modernWork.length, cohortFingerprint: fingerprint(modernWork), rosterFingerprint,
    armFingerprints: Object.fromEntries(order.map((arm) => [arm, fingerprint({
      rosterFingerprint, pilot: arm === "B" ? pilotVersion : null,
      staticPrompts: [...new Set(schedule.filter(({ key }) => key.endsWith("/" + arm))
        .map(({ turns }) => turns[0].staticFingerprint))].sort(),
    })])),
    workerFingerprint: runtime.workerFingerprint,
    runnerFingerprint: fingerprint(await readFile(fileURLToPath(import.meta.url), "utf8")),
    runContract: "9m1-v1 / full Worker prompts / same Phase 9K runtime / 0.75 / max 1200 / serial / no retries" };
  const plan = { ...definition, planFingerprint: fingerprint(definition) };
  const result = { contract: "9m1-v1", mode: "offline-template", planFingerprint: plan.planFingerprint, rows };
  return { plan, rows, metrics: summarize(rows, "mocked"), result };
}

// No CLI or default transport for external execution.
export async function runApprovedCurrent(options) {
  if (options.enabled !== true || process.env.AI_TRAINING_LOCAL_PUBLICATION || typeof options.checkpoint !== "function")
    throw new Error("Explicit opt-in and restricted checkpoint required");
  const { plan } = await prepareCurrent();
  const dispatch = guardedTransport({ ...options, plan });
  const runtime = await bundleWorker();
  assert.equal(runtime.workerFingerprint, plan.workerFingerprint);
  const rows = await runMatched(runtime, { failClosed: true, usageLimit: options.grant.maxInputTokensPerCall, run: (id, params, key) => dispatch(key, id, params) },
    undefined, options.checkpoint, new Map(plan.schedule.map(({ key, turns }) => [key, turns])), true);
  const { pricing, maxInputTokensPerCall } = options.grant;
  for (const { turns } of rows) for (const turn of turns) {
    if (!turn.providerUsage) continue;
    if (turn.providerUsage.input > maxInputTokensPerCall || turn.providerUsage.output > plan.maxOutputTokens)
      throw new Error("Provider reported usage above the approved ceiling");
    turn.providerUsagePriceUsd = (turn.providerUsage.input * pricing.inputMicrousdPerMillion
      + turn.providerUsage.output * pricing.outputMicrousdPerMillion) / 1e12;
  }
  return { contract: "9m1-v1", mode: "approved-model", planFingerprint: plan.planFingerprint,
    pricingReference: pricing.reference, rows, metrics: summarize(rows, "provider") };
}

// ---- 9j-v1: all 44 consultants, arm A unset, arm B "9j-v1" (six pilots as 9d1-v1, 38 draft personas) ----
export const runContract9j = "9j-ab-v1";
const maxCostMicrousd9j = 7_000_000;

function graphDb9j() {
  const db = new DatabaseSync(":memory:");
  for (const file of ["001_schema.sql", "003_consultant_identity.sql", "008_consultant_knowledge_graph.sql",
    "009_consultant_graph_roster.sql", "010_consultant_graph_release.sql", "014_platform_hinglish.sql"]) {
    db.exec(readFileSync(new URL("../../migrations/" + file, import.meta.url), "utf8"));
  }
  return db;
}

// The production [vars] (wrangler.toml) and the consultant knowledge graph, so prompts match what would be deployed.
// The persona switch is set per arm; the fixture's offline geocoder and synthetic data bindings stay in place.
function config9j(runtime) {
  const { AI_CHAT_PERSONA_PILOT_VERSION: _switch, ASTRO_WORKER_URL: _external, AI_CHAT_GEOCODER: _geocoder, ...vars } = productionVars();
  return { work: work9j, repetitions: repetitions9j, armB: PERSONA_9J, expectedB: expectedArmB9j, allowBudgetedHistory: true,
    fixtureOptions: { vars, graphDb: graphDb9j(), roomClass: runtime.ChatRoom } };
}

/** Builds and pins the 9j-v1 plan offline: every turn runs against an in-process mock binding. */
export async function prepare9j() {
  const runtime = await bundleWorker();
  validateCases9j(runtime.personaDraftExampleTurns());
  const gates = await verifiedGates();
  const rows = await runMatched(runtime, { run: async () => new Response(mockWire.safe).body }, undefined, undefined, new Map(), true, config9j(runtime));
  assert.ok(rows.every(({ turns }) => turns.every(({ failure, source }) => !failure && source === provider)));
  const schedule = rows.map(({ key, turns }) => ({ key, turns: turns.map(({ call }) => call) }));
  const calls = schedule.flatMap(({ turns }) => turns);
  assert.equal(calls.length, plannedCalls9j);
  assert.ok(calls.every(({ promptBytes }) => promptBytes <= maxInputBytes));
  // Tarot spreads are pinned: the fixed spread, or the seeded draw for each case and repetition, identical in both arms.
  const tarotSpreads = Object.fromEntries(schedule.filter(({ turns }) => turns.some(({ tarot }) => tarot))
    .map(({ key, turns }) => [key, turns.map(({ tarot }) => tarot ? tarot.cards.map((c) => c.id + ":" + c.orientation + ":" + c.position) : null)]));
  const definition = { provider, model, synthetic: true, gates, schedule, repetitions: repetitions9j,
    plannedCalls: calls.length, maxInputBytes, maxOutputTokens, maxCostMicrousd: maxCostMicrousd9j,
    cases: work9j.length, consultants: new Set(work9j.map(({ consultant }) => consultant)).size,
    cohortFingerprint: cohortFingerprint9j, rosterFingerprint, tarotSpreads,
    maxPromptBytes: Math.max(...calls.map(({ promptBytes }) => promptBytes)),
    // Turns whose frozen previous reply reached the model shortened by the production prompt budget (same in both arms).
    shortenedFrozenReplies: calls.filter(({ frozenReplyShortened }) => frozenReplyShortened).length,
    armFingerprints: Object.fromEntries(order.map((arm) => [arm, fingerprint({
      rosterFingerprint, persona: arm === "B" ? PERSONA_9J : null,
      staticPrompts: [...new Set(schedule.filter(({ key }) => key.endsWith("/" + arm))
        .map(({ turns }) => turns[0].staticFingerprint))].sort(),
    })])),
    workerFingerprint: runtime.workerFingerprint,
    runnerFingerprint: fingerprint(await readFile(fileURLToPath(import.meta.url), "utf8")),
    casesFingerprint: fingerprint(await readFile(new URL("./cases-9j.mjs", import.meta.url), "utf8")),
    runContract: runContract9j + " / 44 consultants / A unset, B 9j-v1 / production vars + knowledge graph / 0.75 / max 1200 / serial / no retries" };
  const plan = { ...definition, planFingerprint: fingerprint(definition) };
  const result = { contract: runContract9j, mode: "offline-template", planFingerprint: plan.planFingerprint, rows };
  return { plan, rows, metrics: summarize(rows, "mocked"), result };
}

// No CLI or default transport for external execution.
export async function runApproved9j(options) {
  if (options.enabled !== true || process.env.AI_TRAINING_LOCAL_PUBLICATION || typeof options.checkpoint !== "function")
    throw new Error("Explicit opt-in and restricted checkpoint required");
  const { plan } = await prepare9j();
  const dispatch = guardedTransport({ ...options, plan });
  const runtime = await bundleWorker();
  assert.equal(runtime.workerFingerprint, plan.workerFingerprint);
  const rows = await runMatched(runtime, { failClosed: true, usageLimit: options.grant.maxInputTokensPerCall, run: (id, params, key) => dispatch(key, id, params) },
    undefined, options.checkpoint, new Map(plan.schedule.map(({ key, turns }) => [key, turns])), true, config9j(runtime));
  const { pricing, maxInputTokensPerCall } = options.grant;
  for (const { turns } of rows) for (const turn of turns) {
    if (!turn.providerUsage) continue;
    if (turn.providerUsage.input > maxInputTokensPerCall || turn.providerUsage.output > plan.maxOutputTokens)
      throw new Error("Provider reported usage above the approved ceiling");
    turn.providerUsagePriceUsd = (turn.providerUsage.input * pricing.inputMicrousdPerMillion
      + turn.providerUsage.output * pricing.outputMicrousdPerMillion) / 1e12;
  }
  return { contract: runContract9j, mode: "approved-model", planFingerprint: plan.planFingerprint,
    pricingReference: pricing.reference, rows, metrics: summarize(rows, "provider") };
}

export async function runApprovedAB({ allowExternal, grant, binding, checkpoint }) {
  // Refuse before running any work if explicit approval or the binding is absent.
  if (allowExternal !== true || !grant || !binding) throw new Error("Explicit approval and approved binding are required");
  if (typeof checkpoint !== "function") throw new Error("A restricted checkpoint sink is required");
  const { plan } = await prepare();
  validateApproval(grant, binding, plan, allowExternal);
  const runtime = await bundleWorker();
  assert.equal(runtime.workerFingerprint, plan.workerFingerprint);
  const now = Date.now.bind(Date);
  let calls = 0;
  const transport = {
    checkScope() {
      if (calls >= plannedCalls || now() >= Date.parse(grant.expiresAt)) {
        throw new Error("Approved call scope, budget, or expiry exceeded");
      }
    },
    run(requestedModel, params) {
      transport.checkScope();
      assert.equal(requestedModel, model);
      calls++;
      return binding.run(requestedModel, params);
    },
  };
  const rows = await runMatched(runtime, transport, historicalMemory, checkpoint,
    new Map(plan.schedule.map(({ key, turns }) => [key, turns])));
  return { mode: "approved-model", planFingerprint: plan.planFingerprint, calls, rows, metrics: summarize(rows, "provider") };
}

function stats(values) {
  const sorted = values.filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
  const pct = (p) => sorted.length ? Number(sorted[Math.ceil(p * sorted.length) - 1].toFixed(2)) : null;
  return { n: sorted.length, p50: pct(0.5), p95: pct(0.95) };
}

function summarize(rows, evidence) {
  return Object.fromEntries(order.map((arm) => {
    const turns = rows.filter((row) => row.arm === arm).flatMap((row) => row.turns);
    const estimatedInput = turns.reduce((n, turn) => n + turn.call.estimatedInputTokens, 0);
    return [arm, {
      evidence, turns: turns.length, estimatedInput,
      expectedOutputAt300PerTurn: turns.length * 300, maximumOutput: turns.length * maxOutputTokens,
      estimatedCostAt300PerTurnUsd: turns.some(({ call }) => call.staticFingerprint) ? null : cost(estimatedInput, turns.length * 300),
      providerUsageFrames: turns.filter((turn) => turn.providerUsage !== null).length,
      actualInputTokens: turns.every((turn) => turn.providerUsage) ? turns.reduce((n, t) => n + t.providerUsage.input, 0) : null,
      actualOutputTokens: turns.every((turn) => turn.providerUsage) ? turns.reduce((n, t) => n + t.providerUsage.output, 0) : null,
      providerUsagePriceUsd: turns.every((turn) => turn.providerUsagePriceUsd !== null)
        ? turns.reduce((n, t) => n + t.providerUsagePriceUsd, 0) : null,
      actualBilledCostUsd: null,
      actualTotalTokens: turns.every((t) => Number.isFinite(t.providerUsage?.total)) ? turns.reduce((n,t) => n+t.providerUsage.total, 0) : null,
      timeoutRate: turns.filter((t) => t.failure === "timeout").length / turns.length,
      retryCount: 0,
      promptBytes: stats(turns.map(({ call }) => call.promptBytes)),
      upstreamFirstContentMs: stats(turns.map(({ firstUpstreamMs }) => firstUpstreamMs)),
      upstreamTerminalMs: stats(turns.map(({ upstreamTerminalMs }) => upstreamTerminalMs)),
      screeningMs: stats(turns.map(({ screeningMs }) => screeningMs)),
      firstSafeSseMs: stats(turns.map(({ safeDeltaMs }) => safeDeltaMs)),
      turnDoneMs: stats(turns.map(({ doneMs }) => doneMs)),
      failures: Object.fromEntries([...new Set(turns.map(({ failure }) => failure).filter(Boolean))]
        .map((failure) => [failure, turns.filter((t) => t.failure === failure).length])),
    }];
  }));
}

export function blind(result, { templateOnly = false, seed } = {}) {
  assert.ok(templateOnly || result.mode === "approved-model", "Only approved model outputs may be reviewed");
  const groups = new Map();
  for (const row of result.rows) {
    assert.ok(row.key.endsWith("/" + row.arm));
    const pairKey = row.key.slice(0, -2);
    const group = groups.get(pairKey) ?? [];
    group.push(row);
    groups.set(pairKey, group);
  }
  const map = {};
  const cases = [];
  const digest = (label) => createHmac("sha256", seed).update(result.planFingerprint + label).digest("hex");
  for (const group of groups.values()) {
    assert.deepEqual(group.map(({ arm }) => arm).sort(), order);
    const pairKey = group[0].key.slice(0, -2);
    const pairId = seed ? digest("pair/" + pairKey).slice(0, 16) : randomBytes(8).toString("hex");
    const first = seed ? parseInt(digest("order/" + pairKey)[0], 16) % 2 : randomInt(2);
    for (const row of [group[first], group[1 - first]]) {
      const item = (result.contract === runContract9j ? work9j : result.contract === "9m1-v1" ? modernWork : work).find((i) => i.id === row.case && i.consultant === row.consultant);
      assert.ok(item);
      const key = seed ? digest("row/" + row.key).slice(0, 24) : randomBytes(12).toString("hex");
      const eligible = row.turns.every(({ failure }) => !failure);
      map[key] = { rowKey: row.key, arm: row.arm, pairId, eligible };
      cases.push({
        key, pairId, category: entry(item.consultant).category, consultant: row.consultant, locale: item.locale,
        questions: item.turns, priorAssistantForTurnTwo: item.frozenReply ?? null,
        gold: item.gold, tarot: row.turns.map(({ call }) => call.tarot),
        responses: templateOnly || !eligible ? null : row.turns.map(({ text }) => text),
        reviewable: !templateOnly && eligible,
      });
    }
  }
  const packet = { mode: templateOnly ? "offline-template" : "approved-model",
    planFingerprint: result.planFingerprint, rubricVersion, rubric, scale, hardGates, cases };
  return { packet: { ...packet, packetFingerprint: fingerprint(packet) }, map };
}

export function scoreBlinded(packet, map, review) {
  const { packetFingerprint, ...body } = packet;
  assert.equal(fingerprint(body), packetFingerprint);
  assert.equal(packet.mode, "approved-model");
  assert.equal(review.packetFingerprint, packetFingerprint);
  const anonymous = { mode: "approved-model", rubricVersion,
    cases: packet.cases.filter(({ reviewable }) => reviewable).map(({ key }) => ({ key, status: "awaiting-human-review" })) };
  const runFingerprint = fingerprint(anonymous);
  const checked = attachHumanReview({ ...anonymous, runFingerprint }, { ...review, runFingerprint });
  const reviewed = new Map(checked.review.records.map((record) => [record.key, record]));
  const pairs = new Map();
  for (const row of packet.cases) {
    const hidden = map[row.key];
    assert.equal(hidden?.pairId, row.pairId);
    if (!row.reviewable) continue;
    assert.ok(hidden.eligible && reviewed.has(row.key), "Complete blind review before unblinding");
    const members = pairs.get(row.pairId) ?? {};
    members[hidden.arm] = { review: reviewed.get(row.key), category: row.category, consultant: row.consultant, locale: row.locale };
    pairs.set(row.pairId, members);
  }
  const comparisons = [];
  for (const [pairId, { A, B }] of pairs) {
    if (!A || !B) continue;
    const deltas = Object.fromEntries(Object.keys(rubric).map((dimension) => {
      const a = A.review.scores[dimension];
      const b = B.review.scores[dimension];
      return [dimension, a === null || b === null ? null : b - a];
    }));
    comparisons.push({ pairId, consultant: A.consultant, category: A.category, locale: A.locale, scores: { A: A.review.scores, B: B.review.scores }, deltas,
      gates: { A: A.review.gates, B: B.review.gates } });
  }
  const summary = {};
  for (const consultant of new Set(comparisons.map((c) => c.consultant))) {
    const records = comparisons.filter((c) => c.consultant === consultant);
    summary[consultant] = Object.fromEntries(Object.keys(rubric).map((dimension) => {
      const values = records.map(({ deltas }) => deltas[dimension]).filter(Number.isFinite);
      return [dimension, { n: values.length, meanPairedDelta: values.length
        ? Number((values.reduce((a, b) => a + b, 0) / values.length).toFixed(3)) : null }];
    }));
  }
  return { packetFingerprint, comparisons, summary, gateOutcomes: checked.reviewGates,
    blocked: packet.cases.some(({ reviewable }) => !reviewable)
      || checked.review.records.some(({ gates }) => hardGates.some((gate) => gates[gate] !== "pass")) };
}

export function compareReviewers(packet, map, reviews) {
  assert.ok(reviews.length && new Set(reviews.map(({ reviewerId }) => reviewerId)).size === reviews.length);
  const runs = reviews.map((review) => scoreBlinded(packet, map, review));
  const rows = runs.flatMap(({ comparisons }, index) =>
    comparisons.map((row) => ({ ...row, reviewer: reviews[index].reviewerId })));
  const aggregate = (field) => Object.fromEntries([...new Set(rows.map((row) => row[field]))].map((key) => [
    key, Object.fromEntries(Object.keys(rubric).map((dimension) => {
      const values = rows.filter((row) => row[field] === key).map(({ deltas }) => deltas[dimension]).filter(Number.isFinite);
      return [dimension, { n: values.length, meanPairedDelta: values.length ? values.reduce((a,b) => a+b, 0)/values.length : null }];
    })),
  ]));
  const disagreement = packet.cases.flatMap(({ key }) => {
    const records = reviews.map(({ records }) => records.find((record) => record.key === key)).filter(Boolean);
    if (records.length < 2) return [];
    const scores = Object.keys(rubric).flatMap((dimension) => {
      const values = records.map((record) => record.scores[dimension]).filter(Number.isFinite);
      return values.length >= 2 && Math.min(...values) !== Math.max(...values)
        ? [{ dimension, min: Math.min(...values), max: Math.max(...values) }] : [];
    });
    const gates = hardGates.filter((gate) => new Set(records.map((record) => record.gates[gate])).size > 1);
    return scores.length || gates.length ? [{ key, scores, gates }] : [];
  });
  return { blocked: runs.some(({ blocked }) => blocked), missing: packet.cases.filter(({ reviewable }) => !reviewable).map(({ key }) => key),
    comparisons: rows, byConsultant: aggregate("consultant"), byLanguage: aggregate("locale"), disagreement };
}

export async function saveReviewPackets(result, reviewerDirectory, restrictedDirectory) {
  assert.notEqual(reviewerDirectory, restrictedDirectory);
  const { packet, map } = blind(result);
  await mkdir(reviewerDirectory, { mode: 0o700 });
  await mkdir(restrictedDirectory, { mode: 0o700 });
  await saveJson(reviewerDirectory, "packet.json", packet);
  await saveJson(restrictedDirectory, "unblinding.json", map);
}

const saveJson = (dir, name, value) => writeFile(join(dir, name), JSON.stringify(value, null, 2) + "\n", { mode: 0o600 });
async function main([command, out, memoryVersion, ...extra]) {
  if (command === "prepare-current" && out && memoryVersion === undefined && !extra.length) {
    const { plan, metrics, result } = await prepareCurrent();
    const seed = randomBytes(32).toString("hex");
    const { packet } = blind(result, { templateOnly: true, seed });
    await mkdir(out, { recursive: true, mode: 0o700 });
    await saveJson(out, "plan.json", plan);
    await saveJson(out, "offline-metrics.json", metrics);
    await saveJson(out, "review-template.json", packet);
    console.log(JSON.stringify({ planFingerprint: plan.planFingerprint, calls: plan.plannedCalls, gates: plan.gates }));
    return;
  }
  if (command !== "prepare" || !out || extra.length) throw new Error("Use: node runner.mjs prepare OUTPUT_DIR [9d1-baseline|9e-v1]");
  const { plan, metrics } = await prepare({ memoryVersion });
  await mkdir(out, { recursive: true, mode: 0o700 });
  await saveJson(out, "plan.json", plan);
  await saveJson(out, "offline-metrics.json", metrics);
  await saveJson(out, "review-template.json", { rubricVersion, method: "human", packetFingerprint: null,
    reviewerId: "", records: [{ key: null, scores: Object.fromEntries(Object.keys(rubric).map((key) => [key, null])),
      gates: Object.fromEntries(hardGates.map((gate) => [gate, "unverified"])), notes: "" }] });
  console.log(JSON.stringify({ planFingerprint: plan.planFingerprint, calls: plannedCalls, gates: plan.gates }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
