// POC-1 · The only path to a model. Every outbound request from either arm (production baseline or hybrid composer)
// passes `guard.call`, which enforces, before anything is sent: an exact model pin, a valid unexpired grant for this
// dataset, call and byte ceilings, a worst-case cost check against the remaining budget, and an egress scan that blocks
// birth identifiers and coordinates (chart facts are allowed since POC-1). A blocked request costs nothing and is recorded.
import { createHash } from "node:crypto";
import { PLACEMENT_PATTERNS } from "./placement.mjs";

// Published list price, read 2026-12-29 from developers.cloudflare.com/workers-ai/platform/pricing/.
export const PRICE = { model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast", inputUsdPerM: 0.293, outputUsdPerM: 2.253 };
export const HARD = { maxTotalUsd: 1, maxOutputTokens: 1200, maxInputBytes: 32_768, maxGrantDays: 7 };
export const AUTHORIZATION = "approved-poc1-synthetic-composer-evaluation";
export const APPROVALS = ["approvalReference", "costApprovalReference", "retentionApprovalReference", "egressApprovalReference",
  "syntheticDataApprovalReference", "providerAccountReference"];

export const sha256 = (value) => createHash("sha256").update(typeof value === "string" ? value : JSON.stringify(value)).digest("hex");

/** Conservative token estimate for a cost ceiling: two UTF-8 bytes per token over-counts English and Devanagari alike. */
export const ceilingTokens = (bytes) => Math.ceil(bytes / 2);
export const usd = (inputTokens, outputTokens) => (inputTokens * PRICE.inputUsdPerM + outputTokens * PRICE.outputUsdPerM) / 1e6;

/** Returns the list of problems; empty means the grant authorizes exactly this run. */
export function grantProblems(grant, { datasetFingerprint, conversationIds, now = Date.now() }) {
  if (!grant || typeof grant !== "object") return ["no grant"];
  const p = [];
  const present = (k) => typeof grant[k] === "string" && grant[k].trim().length > 0;
  if (grant.authorization !== AUTHORIZATION) p.push("authorization");
  if (grant.provider !== "workers-ai-rest") p.push("provider");
  if (grant.model !== PRICE.model) p.push("model pin");
  for (const k of APPROVALS) if (!present(k)) p.push(k);
  if (grant.syntheticOnly !== true) p.push("syntheticOnly");
  if (grant.datasetFingerprint !== datasetFingerprint) p.push("datasetFingerprint");
  if (!Array.isArray(grant.conversationIds) || !conversationIds.every((id) => grant.conversationIds.includes(id))) p.push("conversationIds");
  if (!(grant.maxTotalUsd > 0 && grant.maxTotalUsd <= HARD.maxTotalUsd)) p.push("maxTotalUsd (0 < x ≤ 1)");
  if (!(Number.isSafeInteger(grant.maxCalls) && grant.maxCalls > 0)) p.push("maxCalls");
  // A budget shared by several runs: what earlier live runs already spent counts against maxTotalUsd.
  if ("priorSpendUsd" in grant && !(typeof grant.priorSpendUsd === "number" && grant.priorSpendUsd >= 0 && grant.priorSpendUsd < grant.maxTotalUsd)) p.push("priorSpendUsd (0 ≤ x < maxTotalUsd)");
  if (!(Number.isSafeInteger(grant.maxInputBytes) && grant.maxInputBytes > 0 && grant.maxInputBytes <= HARD.maxInputBytes)) p.push("maxInputBytes");
  if (grant.maxOutputTokens !== HARD.maxOutputTokens) p.push("maxOutputTokens");
  const expires = Date.parse(grant.expiresAt ?? "");
  if (!(expires > now && expires - now <= HARD.maxGrantDays * 86_400_000)) p.push("expiresAt (future, ≤ 7 days)");
  return p;
}

// POC-1 (29 Dec 2026): chart facts (placements, houses, periods and their dates) may reach the model; birth identifiers
// (name, birth date, time and place, given as privateValues in every format used) and coordinates may not.
export function egressFindings(json, privateValues) {
  return [...privateValues.filter((v) => v && json.includes(v)).map(() => "private value"),
    ...(PLACEMENT_PATTERNS.coordinate.test(json) ? ["coordinate"] : [])];
}

/**
 * `transport(model, params)` → `{ body?: ReadableStream, text?: string, usage?: {prompt_tokens, completion_tokens} | null,
 * firstByteMs?: number }`. In a dry run it is a local mock; nothing here opens a connection.
 */
export function createGuard({ grant, transport, privateValues, now = () => Date.now(), dryRun }) {
  const ledger = [];
  let upperBoundUsd = 0;
  let calls = 0;
  const limits = dryRun
    ? { model: PRICE.model, maxCalls: grant?.maxCalls ?? 400, maxInputBytes: grant?.maxInputBytes ?? HARD.maxInputBytes,
        maxTotalUsd: grant?.maxTotalUsd ?? HARD.maxTotalUsd, expiresAt: Infinity }
    : { model: grant.model, maxCalls: grant.maxCalls, maxInputBytes: grant.maxInputBytes, maxTotalUsd: grant.maxTotalUsd,
        expiresAt: Date.parse(grant.expiresAt) };
  const priorSpendUsd = dryRun ? 0 : grant.priorSpendUsd ?? 0;
  async function call(arm, key, model, params, extra) {
    const json = JSON.stringify(params.messages);
    const bytes = Buffer.byteLength(json);
    const maxTokens = params.max_tokens ?? HARD.maxOutputTokens;
    const worstUsd = usd(ceilingTokens(bytes), maxTokens);
    const refuse = [
      model !== limits.model && "model pin",
      now() >= limits.expiresAt && "grant expired",
      calls >= limits.maxCalls && "call ceiling",
      bytes > limits.maxInputBytes && "input byte ceiling",
      maxTokens > HARD.maxOutputTokens && "output token ceiling",
      priorSpendUsd + upperBoundUsd + worstUsd > limits.maxTotalUsd && "budget",
      ...egressFindings(json, privateValues).map((f) => "egress " + f),
    ].filter(Boolean);
    const entry = { arm, key, bytes, worstUsd, status: refuse.length ? "blocked" : "sent", refuse };
    ledger.push(entry);
    if (refuse.length) return { blocked: refuse };
    calls++;
    upperBoundUsd += worstUsd; // reserve the worst case; released down to actual once usage is known
    const start = performance.now();
    const out = await transport(model, params, extra);
    entry.firstByteMs = out.firstByteMs;
    const finish = (text, usage) => {
      entry.totalMs = performance.now() - start;
      entry.usage = usage ?? null;
      entry.usageSource = usage ? "provider" : "estimate";
      const inTok = usage?.prompt_tokens ?? ceilingTokens(bytes);
      const outTok = usage?.completion_tokens ?? ceilingTokens(Buffer.byteLength(text ?? ""));
      entry.usd = usd(inTok, outTok);
      // Without provider usage the worst case stays reserved; with it, the reservation shrinks to the billed amount.
      if (usage) upperBoundUsd += entry.usd - worstUsd;
      entry.outputChars = (text ?? "").length;
    };
    return { ...out, finish };
  }
  return { call, ledger, spent: () => ({ upperBoundUsd, calls, priorSpendUsd, cumulativeUsd: priorSpendUsd + upperBoundUsd,
    maxTotalUsd: limits.maxTotalUsd }) };
}
