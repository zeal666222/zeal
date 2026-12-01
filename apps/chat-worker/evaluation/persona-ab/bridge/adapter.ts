import {
  abortable, byteLength, type Approval, type Message, bindingId, checkedStream, fingerprint, model, origin, plan, provider,
  validApproval, validTurn,
} from "./protocol.ts";

// The runner deliberately replaces Date while constructing synthetic turns.
const wallNow = Date.now.bind(Date);

type Options = {
  approval: Approval;
  shouldStop: () => boolean;
  transport?: typeof fetch;
};

export function createEvaluationBridge({ approval: supplied, shouldStop, transport = fetch }: Options) {
  const approval = structuredClone(supplied);
  const disabled = () => Boolean(process.env.AI_TRAINING_LOCAL_PUBLICATION || process.env.EVAL_PUBLICATION_ENABLED === "true");
  if (!validApproval(approval, wallNow()) || disabled() || typeof shouldStop !== "function") throw new Error("Evaluation approval required");
  const approvalFingerprint = fingerprint(approval);
  let ordinal = 0;
  let busy = false;
  let stopped = false;
  let verified = false;

  function scope() {
    if (stopped || shouldStop() || disabled() || !validApproval(approval, wallNow())) throw new Error("Evaluation is disabled");
  }

  function credentials() {
    const id = process.env.CF_ACCESS_CLIENT_ID;
    const secret = process.env.CF_ACCESS_CLIENT_SECRET;
    if (!id || !secret || !/^[A-Za-z0-9._-]{1,256}$/u.test(id) || !/^[A-Za-z0-9._-]{1,256}$/u.test(secret))
      throw new Error("Access service credentials required");
    return { "CF-Access-Client-Id": id, "CF-Access-Client-Secret": secret };
  }

  return {
    kind: "native-binding",
    account: approval.verifiedIsolation.account,
    bindingId,
    model,
    provider,
    maxInputTokensPerCall: approval.grant.maxInputTokensPerCall,
    async run(requestedModel: string, params: {
      messages: Message[]; temperature: number; max_tokens: number; stream: boolean; signal: AbortSignal;
    }) {
      scope();
      if (busy || requestedModel !== model || params.temperature !== 0.75 || params.stream !== true
        || params.max_tokens !== approval.grant.maxOutputTokens || !validTurn(ordinal, params.messages))
        throw new Error("Evaluation turn rejected");
      const auth = credentials();
      const control = new AbortController();
      const signal = AbortSignal.any([params.signal, control.signal, AbortSignal.timeout(approval.grant.timeoutMs)]);
      signal.throwIfAborted();
      const index = ordinal++;
      busy = true;
      const poll = setInterval(() => {
        try { scope(); } catch { control.abort(new Error("Emergency stop")); }
      }, 100);
      let released = false;
      const release = (complete: boolean) => {
        if (released) return;
        released = true;
        signal.removeEventListener("abort", onAbort);
        if (!complete) {
          stopped = true;
          control.abort();
        }
        busy = false;
        clearInterval(poll);
      };
      const onAbort = () => release(false);
      signal.addEventListener("abort", onAbort, { once: true });
      try {
        if (!verified) {
          const ready = await abortable(transport(origin + "/ready", { headers: auth, redirect: "error", signal }), signal);
          if (ready.status !== 200 || ready.redirected || ready.url && ready.url !== origin + "/ready"
            || ready.headers.get("Content-Type")?.split(";")[0] !== "application/json") {
            void ready.body?.cancel().catch(() => {});
            throw new Error("Deployment readiness unavailable");
          }
          const status = await abortable(ready.json(), signal) as Record<string, unknown>;
          if (!status || byteLength(status) > 1024 || status.service !== bindingId || status.release !== approval.release
            || status.model !== model || status.planFingerprint !== plan.planFingerprint
            || status.approvalFingerprint !== approvalFingerprint || status.configured !== true) throw new Error("Deployment identity mismatch");
          scope();
          verified = true;
        }
        const response = await abortable(transport(origin + "/infer", {
          method: "POST", redirect: "error", signal,
          headers: { ...auth, "Content-Type": "application/json", "X-Zeal-Approval": approvalFingerprint },
          body: JSON.stringify({ model, planFingerprint: plan.planFingerprint, ordinal: index, messages: params.messages }),
        }), signal);
        if (response.redirected || response.url && response.url !== origin + "/infer"
          || response.status !== 200 || response.headers.get("Content-Type")?.split(";")[0] !== "text/event-stream" || !response.body) {
          void response.body?.cancel().catch(() => {});
          throw new Error("Evaluation bridge unavailable");
        }
        scope();
        return checkedStream(response.body, signal, approval.grant, async (complete) => release(complete));
      } catch {
        const timedOut = signal.reason?.name === "TimeoutError" || signal.reason?.message === "Inference timeout";
        release(false);
        throw new Error(timedOut ? "Inference timeout" : "Evaluation bridge unavailable");
      }
    },
  };
}
