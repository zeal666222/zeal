import { DurableObject } from "cloudflare:workers";
import { createLocalJWKSet, jwtVerify } from "jose";
import {
  abortable, type Approval, bindingId, checkedStream, fingerprint, hash, maxBodyBytes, model, origin,
  plan, validApproval, validTurn,
} from "./protocol.ts";

type Env = {
  AI?: { run: (model: string, input: unknown) => Promise<unknown> };
  ADMISSION?: DurableObjectNamespace;
  ACCESS_ISSUER?: string;
  ACCESS_AUDIENCE?: string;
  ACCESS_PUBLIC_JWKS?: string;
  EVAL_SERVICE_ID_SHA256?: string;
  EVAL_RELEASE_ID?: string;
  EVAL_APPROVAL?: string;
  EVAL_INFERENCE_ENABLED?: string;
  EVAL_PUBLICATION_ENABLED?: string;
};

function json(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
}
const denied = (status: number) => json({ error: "Evaluation request rejected" }, status);

export async function serviceAuthenticated(request: Request, env: Env) {
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token || token.length > 8192 || !env.ACCESS_ISSUER?.match(/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/u)
    || !hash(env.ACCESS_AUDIENCE) || !hash(env.EVAL_SERVICE_ID_SHA256) || !env.ACCESS_PUBLIC_JWKS) return false;
  try {
    const { payload } = await jwtVerify(token, createLocalJWKSet(JSON.parse(env.ACCESS_PUBLIC_JWKS)), {
      issuer: env.ACCESS_ISSUER, audience: env.ACCESS_AUDIENCE, algorithms: ["RS256"], requiredClaims: ["exp", "iat", "common_name"],
      maxTokenAge: "24h",
    });
    return payload.type === "app" && typeof payload.common_name === "string"
      && fingerprint(payload.common_name) === env.EVAL_SERVICE_ID_SHA256;
  } catch {
    return false;
  }
}

function activeApproval(env: Env): Approval | null {
  if (env.EVAL_INFERENCE_ENABLED !== "true" || env.EVAL_PUBLICATION_ENABLED !== "false" || !env.EVAL_APPROVAL
    || !hash(env.EVAL_RELEASE_ID)) return null;
  const value: unknown = JSON.parse(env.EVAL_APPROVAL);
  return validApproval(value) && value.release === env.EVAL_RELEASE_ID ? value : null;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      const url = new URL(request.url);
      if (url.origin !== origin || url.search || url.hash) return denied(404);
      if (!await serviceAuthenticated(request, env)) return denied(401);
      if (request.method === "GET" && url.pathname === "/ready") {
        const approval = activeApproval(env);
        return json({ service: bindingId, release: env.EVAL_RELEASE_ID || null, model, planFingerprint: plan.planFingerprint,
          approvalFingerprint: approval ? fingerprint(approval) : null,
          configured: Boolean(approval && env.AI && env.ADMISSION) });
      }
      if (request.method !== "POST" || !["/infer", "/stop"].includes(url.pathname)) return denied(404);
      if (!env.ADMISSION || (url.pathname === "/infer" && !activeApproval(env))) return denied(503);
      const headers = new Headers();
      for (const key of ["Content-Type", "X-Zeal-Approval"]) {
        const value = request.headers.get(key);
        if (value) headers.set(key, value);
      }
      const internal = new Request(request.url, { method: "POST", headers, signal: request.signal,
        body: url.pathname === "/infer" ? request.body : null });
      return await env.ADMISSION.get(env.ADMISSION.idFromName("single-evaluation-ledger-v1")).fetch(internal);
    } catch {
      return denied(503);
    }
  },
};

type State = { next: number; reserved: number; approval?: string; pending?: number; stopped?: boolean };
type Ledger = { change: (update: (state: State) => State) => void; flush: () => Promise<void> };

// Called only through the identity-checked front Worker. This is not a public route.
export class AdmissionHandler {
  private running?: AbortController;

  constructor(private ledger: Ledger, private env: Env) {}

  async fetch(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname;
    try {
      if (request.method !== "POST") return denied(404);
      if (path === "/stop") {
        this.ledger.change((s) => ({ ...s, stopped: true }));
        this.running?.abort(new Error("Emergency stop"));
        await this.ledger.flush();
        return json({ stopped: true });
      }
      if (path !== "/infer") return denied(404);
      const approval = activeApproval(this.env);
      if (!approval || !this.env.AI || !request.body || request.signal.aborted) return denied(503);
      const grant = approval.grant;
      const approvalFingerprint = fingerprint(approval);
      if (request.headers.get("Content-Type") !== "application/json"
        || request.headers.get("X-Zeal-Approval") !== approvalFingerprint) return denied(403);

      const signal = AbortSignal.any([request.signal, AbortSignal.timeout(grant.timeoutMs)]);
      const reader = request.body.getReader();
      const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false });
      let size = 0;
      let data = "";
      try {
        for (;;) {
          const next = await abortable(reader.read(), signal);
          if (next.done) break;
          size += next.value.byteLength;
          if (size > maxBodyBytes) return denied(413);
          data += decoder.decode(next.value, { stream: true });
        }
        data += decoder.decode();
      } finally {
        void reader.cancel().catch(() => {});
      }
      const input = JSON.parse(data);
      if (!input || Object.keys(input).length !== 4 || input.planFingerprint !== plan.planFingerprint
        || input.model !== model || !validTurn(input.ordinal, input.messages)) return denied(403);

      signal.throwIfAborted();
      if (!activeApproval(this.env)) return denied(503);
      let admitted = false;
      this.ledger.change((s) => {
        if (s.stopped || s.pending !== undefined || s.next !== input.ordinal || s.next >= grant.maxCalls
          || (s.approval && s.approval !== approvalFingerprint)
          || s.reserved > grant.maxTotalMicrousd - grant.maxChargeMicrousdPerCall) return s;
        admitted = true;
        return { ...s, approval: approvalFingerprint, pending: input.ordinal, reserved: s.reserved + grant.maxChargeMicrousdPerCall };
      });
      if (!admitted) return denied(409);
      // Reservation survives every ambiguous failure. No unlock or retry endpoint exists.
      const control = new AbortController();
      this.running = control;
      const deadline = AbortSignal.any([control.signal, signal, AbortSignal.timeout(Math.max(0, Math.min(grant.timeoutMs, Date.parse(grant.expiresAt) - Date.now())))]);
      try {
        await abortable(this.ledger.flush(), deadline);
        deadline.throwIfAborted();
        const stream = await abortable(this.env.AI.run(model, {
          messages: input.messages, temperature: 0.75, max_tokens: grant.maxOutputTokens, stream: true,
        }), deadline);
        if (!(stream instanceof ReadableStream)) throw new Error("Invalid binding response");
        const body = checkedStream(stream, deadline, grant, async (complete) => {
          if (this.running === control) this.running = undefined;
          if (!complete) return;
          deadline.throwIfAborted();
          this.ledger.change((s) => {
            if (s.stopped || s.pending !== input.ordinal || s.approval !== approvalFingerprint) throw new Error("Reservation invalid");
            return { next: s.next + 1, approval: s.approval, reserved: s.reserved };
          });
          await abortable(this.ledger.flush(), deadline);
        }, true);
        return new Response(body, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store" } });
      } catch {
        if (this.running === control) this.running = undefined;
        return denied(502);
      }
    } catch {
      return denied(503);
    }
  }
}

export class EvaluationAdmission extends DurableObject<Env> {
  private handler: AdmissionHandler;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const storage = ctx.storage;
    this.handler = new AdmissionHandler({
      flush: () => storage.sync(),
      change(update) {
        storage.transactionSync(() => {
          const current = storage.kv.get<State>("admission") ?? { next: 0, reserved: 0 };
          const next = update(current);
          if (next !== current) storage.kv.put("admission", next);
        });
      },
    }, env);
  }

  fetch(request: Request) {
    return this.handler.fetch(request);
  }
}
