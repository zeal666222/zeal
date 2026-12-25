import { fingerprint } from "../catalog.mjs";

const positive = (n) => Number.isSafeInteger(n) && n > 0;
const reference = (s) => typeof s === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._-]{2,95}$/u.test(s);

// Native binding metadata is an assertion, not proof of deployment isolation.
// Only a separately reviewed bridge may supply the independently pinned identity.
export function readinessErrors({ plan, grant, binding, verifiedIsolation, enabled, publicationEnabled, now = Date.now() }) {
  const errors = [];
  const require = (valid, message) => { if (!valid) errors.push(message); };
  require(enabled === true && publicationEnabled === false, "Explicit execution opt-in and publication disabled required");
  const { planFingerprint, ...definition } = plan ?? {};
  require(Boolean(planFingerprint) && fingerprint(definition) === planFingerprint
    && ["9m1-v1", "9j-ab-v1"].some((contract) => plan.runContract?.startsWith(contract + " ")) && plan.synthetic === true,
  "Invalid current synthetic plan");
  require(plan?.gates && ["authorization", "privacy", "safety"].every((g) => plan.gates[g] === "pass"),
    "Mandatory gates must pass");
  require(grant?.planFingerprint === planFingerprint && grant?.syntheticOnly === true &&
    grant?.provider === plan?.provider && grant?.model === plan?.model && Date.parse(grant?.expiresAt) > now,
  "Exact unexpired synthetic plan approval required");
  require(["approvalReference","retentionReference","pricingReference","costReference","dataReference"].every(
    (k) => reference(grant?.[k])), "Approval, retention, data and pricing references required");
  require(reference(verifiedIsolation?.account) && reference(verifiedIsolation?.bindingId)
    && reference(verifiedIsolation?.attestation) && verifiedIsolation?.tier === "isolated-evaluation"
    && !/prod|zeal.chat/iu.test(verifiedIsolation?.bindingId ?? "")
    && binding?.kind === "native-binding" && !("endpoint" in (binding ?? {}))
    && binding?.account === verifiedIsolation?.account && binding?.bindingId === verifiedIsolation?.bindingId
    && grant?.isolationFingerprint === fingerprint(verifiedIsolation ?? null)
    && binding?.maxInputTokensPerCall === grant?.maxInputTokensPerCall && binding?.provider === plan?.provider && binding?.model === plan?.model && typeof binding?.run === "function",
  "Independently pinned nonproduction native binding required");
  require(grant?.maxConcurrency === 1 && grant?.maxRetries === 0
    && positive(grant?.timeoutMs) && grant.timeoutMs <= 25000
    && positive(plan?.plannedCalls) && grant?.maxCalls === plan?.plannedCalls
    && positive(plan?.maxInputBytes) && grant?.maxInputBytes === plan?.maxInputBytes
    && positive(plan?.maxOutputTokens) && grant?.maxOutputTokens === plan?.maxOutputTokens
    && positive(grant?.maxChargeMicrousdPerCall) && positive(grant?.maxTotalMicrousd) && positive(plan?.plannedCalls)
    && plan.plannedCalls * grant.maxChargeMicrousdPerCall <= grant.maxTotalMicrousd,
  "Serial, zero-retry execution and verified upper-bound budgets required");
  const p = grant?.pricing;
  require(p?.model === plan?.model && p?.provider === plan?.provider && p?.reference === grant?.pricingReference
    && Date.parse(p?.verifiedAt) <= now && Date.parse(p?.expiresAt) > now
    && positive(p?.inputMicrousdPerMillion) && positive(p?.outputMicrousdPerMillion)
    && positive(grant?.maxInputTokensPerCall)
    && Number.isSafeInteger(grant.maxInputTokensPerCall * p.inputMicrousdPerMillion +
      grant.maxOutputTokens * p.outputMicrousdPerMillion)
    && Math.ceil((grant.maxInputTokensPerCall * p.inputMicrousdPerMillion +
      grant.maxOutputTokens * p.outputMicrousdPerMillion) / 1e6) <= grant.maxChargeMicrousdPerCall,
  "Current verified pricing and a conservative input token ceiling required");
  return errors;
}

export function guardedTransport({ plan, grant, binding, verifiedIsolation, enabled, publicationEnabled, shouldStop }) {
  const config = structuredClone({ plan, grant, verifiedIsolation, enabled, publicationEnabled });
  const errors = readinessErrors({ ...config, binding });
  if (errors.length || typeof shouldStop !== "function") throw new Error(errors.join("; ") || "Emergency stop control required");
  const expected = new Map(config.plan.schedule.flatMap(({ key, turns }) =>
    turns.map((turn, index) => [key + "/" + index, turn.promptFingerprint])));
  const now = Date.now.bind(Date);
  if (expected.size !== config.plan.plannedCalls) throw new Error("Invalid turn schedule");
  let calls = 0;
  let busy = false;
  let failed = false;
  return async (key, model, params) => {
    if (failed || shouldStop() || busy || now() >= Date.parse(config.grant.expiresAt)
      || calls >= config.grant.maxCalls || expected.get(key) !== fingerprint(params.messages) || !expected.has(key)
      || model !== config.plan.model || params.max_tokens !== config.grant.maxOutputTokens
      || params.temperature !== 0.75 || params.stream !== true
      || Buffer.byteLength(JSON.stringify(params.messages)) > config.grant.maxInputBytes) throw new Error("Inference scope rejected");
    expected.delete(key);
    calls++;
    busy = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error("Inference timeout")), config.grant.timeoutMs);
    let abort;
    const expired = new Promise((_, reject) => {
      abort = () => reject(controller.signal.reason);
      controller.signal.addEventListener("abort", abort, { once: true });
    });
    const finish = () => { clearTimeout(timer); controller.signal.removeEventListener("abort", abort); busy = false; };
    try {
      const stream = await Promise.race([Promise.resolve().then(() => binding.run(model, { ...params, signal: controller.signal })), expired]);
      const reader = stream.getReader();
      let cancelled = false;
      return new ReadableStream({
        async pull(sink) {
          try {
            if (shouldStop()) throw new Error("Emergency stop");
            const part = await Promise.race([reader.read(), expired]);
            if (cancelled) return;
            if (part.done) { finish(); sink.close(); } else sink.enqueue(part.value);
          } catch (error) {
            if (cancelled) return;
            failed = true; controller.abort(); finish(); void reader.cancel().catch(() => {}); sink.error(error);
          }
        },
        cancel() { cancelled = true; controller.abort(); finish(); return reader.cancel(); },
      });
    } catch (error) {
      failed = true; controller.abort(); finish(); throw error;
    }
  };
}
