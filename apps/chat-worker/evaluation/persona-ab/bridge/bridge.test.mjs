import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { Miniflare } from "miniflare";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { prepareCurrent, runApprovedCurrent } from "../runner.mjs";
import { mockWire } from "../../worker-fixture.mjs";
import { bindingId, fingerprint, model, origin, provider } from "./protocol.ts";

const directory = fileURLToPath(new URL(".", import.meta.url));
const issuer = "https://example.cloudflareaccess.com";
const audience = "b".repeat(64);
const service = "synthetic-fixture.access";
const release = "a".repeat(64);
const usage = { prompt_tokens: 48, completion_tokens: 12, total_tokens: 60 };
const payloads = [];
const parameters = { temperature: 0.75, max_tokens: 1200, stream: true };
let plan, createEvaluationBridge, validApproval, approval, signed, file, scratch, key, jwks;

const date = (ms) => new Date(Date.now() + ms).toISOString();
function grantFor() {
  const verifiedIsolation = { account: "synthetic-account", bindingId, tier: "isolated-evaluation", attestation: "test-attestation" };
  return { release, publicationEnabled: false, verifiedIsolation,
    inputTokenEvidence: { reference: "synthetic-token-bound", planFingerprint: plan.planFingerprint, model, upperBound: 8192 },
    grant: {
      provider, model, syntheticOnly: true, planFingerprint: plan.planFingerprint, expiresAt: date(120_000),
      isolationFingerprint: fingerprint(verifiedIsolation), approvalReference: "test-approval", retentionReference: "test-retention",
      pricingReference: "test-pricing", dataReference: "test-data", costReference: "test-cost", maxCalls: 216,
      maxConcurrency: 1, maxRetries: 0, maxInputBytes: 8192, maxOutputTokens: 1200, maxInputTokensPerCall: 8192,
      timeoutMs: 4000, maxChargeMicrousdPerCall: 10000, maxTotalMicrousd: 2160000,
      pricing: { provider, model, reference: "test-pricing", verifiedAt: date(-60000), expiresAt: date(180000),
        inputMicrousdPerMillion: 293000, outputMicrousdPerMillion: 2253000 },
    },
  };
}
const options = (approved, binding) => ({ ...approved, enabled: true, binding, shouldStop: () => false, checkpoint: () => {} });

async function token(claims = {}, override = {}) {
  return new SignJWT({ type: "app", common_name: service, ...claims }).setProtectedHeader({ alg: "RS256", kid: "test-key" })
    .setIssuer(override.issuer ?? issuer).setAudience(override.audience ?? audience).setIssuedAt()
    .setExpirationTime(override.exp ?? "5m").sign(override.key ?? key);
}

before(async () => {
  scratch = await mkdtemp(join(tmpdir(), "zeal-bridge-tests-"));
  file = join(scratch, "worker.mjs");
  const { privateKey, publicKey } = await generateKeyPair("RS256", { extractable: true });
  key = privateKey;
  jwks = { keys: [{ ...await exportJWK(publicKey), kid: "test-key", alg: "RS256" }] };
  signed = await token();
  const current = (await prepareCurrent()).plan;
  plan = {
    planFingerprint: current.planFingerprint,
    turns: current.schedule.flatMap(({ turns }) => turns.map(({ promptFingerprint }) => promptFingerprint)),
  };
  // Pin the local bridge to the synthetic run without changing the reviewed deployment plan.
  const syntheticPlan = {
    name: "synthetic-bridge-plan",
    setup(build) {
      build.onLoad({ filter: /plan\.json$/ }, () => ({ contents: JSON.stringify(plan), loader: "json" }));
    },
  };
  const { outputFiles } = await build({
    stdin: { resolveDir: directory, contents: `
      export { createEvaluationBridge } from "./adapter.ts";
      export { validApproval } from "./protocol.ts";
    ` },
    plugins: [syntheticPlan], bundle: true, write: false, platform: "node", format: "esm",
  });
  ({ createEvaluationBridge, validApproval } = await import(
    "data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64")
  ));
  approval = grantFor();
  const binding = { kind: "native-binding", ...approval.verifiedIsolation, maxInputTokensPerCall: 8192, provider, model,
    async run(_model, params) {
      payloads.push(params.messages);
      return new Response(mockWire.safe).body;
    },
  };
  await runApprovedCurrent(options(approval, binding));
  await build({ stdin: { resolveDir: directory, contents: `
    import worker, { EvaluationAdmission as Base } from "./worker.ts";
    export class EvaluationAdmission extends Base {
      constructor(ctx, env) {
        super(ctx, {...env, AI: {
          async run(model, input) {
            if (model !== ${JSON.stringify(model)} || input.max_tokens !== 1200 || input.temperature !== 0.75 || !input.stream) {
              throw new Error("Unexpected native parameters");
            }
            if (env.FIXTURE === "fail") throw new Error("synthetic private upstream detail");
            if (env.FIXTURE === "hang") return new ReadableStream({ start() {} });
            const body = env.FIXTURE === "blocked" ? ${JSON.stringify(mockWire.blocked)} :
              env.FIXTURE === "over-usage" ? ${JSON.stringify(mockWire.safe.replace("data: [DONE]", 'data: {"usage":{"prompt_tokens":4,"completion_tokens":1201}}\n\ndata: [DONE]'))} :
              env.FIXTURE === "usage" ? ${JSON.stringify(mockWire.safe.replace("data: [DONE]", "data: " + JSON.stringify({ usage }) + "\n\ndata: [DONE]"))} :
              ${JSON.stringify(mockWire.safe)};
            return new Response(body).body;
          }
        }});
      }
    }
    export default { fetch(request, env) { return worker.fetch(request, {...env, AI: {}}); } };
  ` }, plugins: [syntheticPlan], outfile: file, bundle: true, platform: "node", format: "esm", external: ["cloudflare:workers"] });
});

after(async () => { if (scratch) await rm(scratch, { recursive: true, force: true }); });

async function local(t, fixture, config = {}, persist) {
  const vars = { ACCESS_ISSUER: issuer, ACCESS_AUDIENCE: audience,
    ACCESS_PUBLIC_JWKS: JSON.stringify(jwks), EVAL_SERVICE_ID_SHA256: fingerprint(service), EVAL_RELEASE_ID: release,
    EVAL_APPROVAL: JSON.stringify(approval), EVAL_INFERENCE_ENABLED: "true", EVAL_PUBLICATION_ENABLED: "false", FIXTURE: fixture, ...config };
  const mf = new Miniflare({ resourcePersistencePath: persist, logRequests: false, cf: false,
    workers: [{ config: { name: "evaluation-bridge-local", compatibilityDate: "2026-10-13",
      compatibilityFlags: ["nodejs_compat"], env: {
        ...Object.fromEntries(Object.entries(vars).map(([name, value]) => [name, { type: "text", value }])),
        ADMISSION: { type: "durable-object", worker: "evaluation-bridge-local", exportName: "EvaluationAdmission" },
      },
      exports: { EvaluationAdmission: { type: "durable-object", storage: "sqlite" } },
      manifest: { mainModule: "worker.mjs", modules: { "worker.mjs": { type: "esm", contents: await readFile(file, "utf8") } } },
    } }],
  });
  t.after(() => mf.dispose());
  return mf;
}

const headers = (jwt = signed, approved = approval) => ({
  "Cf-Access-Jwt-Assertion": jwt, "Content-Type": "application/json", "X-Zeal-Approval": fingerprint(approved),
});

const call = (mf, ordinal = 0, input = {}, approved = approval) => mf.dispatchFetch(origin + "/infer", {
  method: "POST", headers: headers(signed, approved), body: JSON.stringify({
    model, ordinal, planFingerprint: plan.planFingerprint, messages: payloads[ordinal], ...input,
  }),
});

test("ready is non-inference and requires signed Access service identity", async (t) => {
  const mf = await local(t, "fail", { EVAL_INFERENCE_ENABLED: "false" });
  const request = (jwt) => mf.dispatchFetch(origin + "/ready", { headers: jwt ? headers(jwt) : { "CF-Access-Client-Id": service } });
  const response = await request(signed);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { service: bindingId, release, model, planFingerprint: plan.planFingerprint,
    approvalFingerprint: null, configured: false });
  assert.equal((await request()).status, 401);
  assert.equal((await request(await token({ common_name: "another-client" }))).status, 401);
  assert.equal((await request(await token({ type: "org" }))).status, 401);
  assert.equal((await request(await token({ common_name: undefined }))).status, 401);
  assert.equal((await request(await token({}, { key: (await generateKeyPair("RS256")).privateKey }))).status, 401);
  assert.equal((await request(await token({}, { audience: "wrong-audience" }))).status, 401);
  assert.equal((await request(await token({}, { issuer: "https://wrong.cloudflareaccess.com" }))).status, 401);
  assert.equal((await request(await token({ nbf: Math.floor(Date.now() / 1000) + 30 }))).status, 401);
  assert.equal((await request(await token({}, { exp: "0s" }))).status, 401);
  assert.equal((await mf.dispatchFetch("https://unexpected.example/ready", { headers: headers() })).status, 404);
  assert.equal((await call(mf)).status, 503);
});

test("approval evidence, publication, cost and expiry are enforced", async (t) => {
  for (const [name, edits] of Object.entries({
    absent: { EVAL_APPROVAL: "" },
    expired: { EVAL_APPROVAL: JSON.stringify({ ...approval, grant: { ...approval.grant, expiresAt: date(-1000) } }) },
    publication: { EVAL_PUBLICATION_ENABLED: "true" },
  })) await t.test(name, async (sub) => {
    const mf = await local(sub, "fail", edits);
    assert.equal((await call(mf)).status, 503);
  });
  for (const patch of [{ syntheticOnly: false }, { maxTotalMicrousd: 100 }, { maxChargeMicrousdPerCall: 1 },
    { maxOutputTokens: 1201 }, { maxCalls: 217 }, { maxInputTokensPerCall: 8191 }, { maxRetries: 1 },
    { pricing: { ...approval.grant.pricing, expiresAt: date(-1) } }]) {
    assert.equal(validApproval({ ...approval, grant: { ...approval.grant, ...patch } }), false);
  }
  assert.equal(validApproval({ ...approval, inputTokenEvidence: null }), false);
});

test("exact admission, single reservation, durable replay rejection across restart, and emergency latch", async (t) => {
  const persist = await mkdtemp(join(scratch, "ledger-"));
  const mf = await local(t, "usage", {}, persist);
  assert.equal((await call(mf, 0, { model: "other" })).status, 403);
  assert.equal((await call(mf, 0, { planFingerprint: "wrong" })).status, 403);
  assert.equal((await call(mf, 0, { messages: [{ role: "user", content: "different synthetic input" }] })).status, 403);
  assert.equal((await call(mf, 0, { messages: [{ role: "user", content: "X".repeat(9000) }] })).status, 413);
  assert.equal((await call(mf, 1)).status, 409);
  const results = await Promise.all([call(mf), call(mf)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  assert.match(await results.find((r) => r.ok).text(), /"prompt_tokens":48/u);
  await mf.dispose();
  const restarted = await local(t, "usage", {}, persist);
  assert.equal((await call(restarted)).status, 409);
  assert.equal((await restarted.dispatchFetch(origin + "/stop", { method: "POST", headers: headers() })).status, 200);
  assert.equal((await call(restarted, 1)).status, 409);
});

test("uncertain completion retains the remote reservation on failure and timeout", async (t) => {
  for (const fixture of ["fail", "hang", "over-usage"]) await t.test(fixture, async (sub) => {
    const scoped = { ...approval, grant: { ...approval.grant, timeoutMs: 250 } };
    const mf = await local(sub, fixture, { EVAL_APPROVAL: JSON.stringify(scoped) });
    const response = await call(mf, 0, {}, scoped);
    if (fixture === "fail") {
      assert.equal(response.status, 502);
      assert.deepEqual(await response.json(), { error: "Evaluation request rejected" });
    } else {
      assert.equal(response.status, 200);
      const received = await response.text();
      assert.match(received, /"error":"Evaluation response rejected"/u);
      assert.doesNotMatch(received, /\[DONE\]/u);
    }
    assert.equal((await call(mf, 0, {}, scoped)).status, 409);
    assert.equal((await call(mf, 1, {}, scoped)).status, 409);
  });
});

function bridge(transport, options = {}) {
  process.env.CF_ACCESS_CLIENT_ID = "synthetic-client";
  process.env.CF_ACCESS_CLIENT_SECRET = "synthetic-secret";
  return createEvaluationBridge({ approval, shouldStop: () => false, transport, ...options });
}
const readyWire = () => Response.json({ service: bindingId, release, model, planFingerprint: plan.planFingerprint,
  approvalFingerprint: fingerprint(approval), configured: true });
const run = (adapter, signal = new AbortController().signal) =>
  adapter.run(model, { ...parameters, messages: payloads[0], signal });

test("adapter pins origin and rejects redirect, wrong origin, invalid response and missing credentials", async () => {
  const wire = () => new Response(mockWire.safe, { headers: { "Content-Type": "text/event-stream" } });
  const redirected = wire();
  Object.defineProperty(redirected, "redirected", { value: true });
  const wrong = wire();
  Object.defineProperty(wrong, "url", { value: "https://unexpected.example/infer" });
  for (const response of [redirected, wrong, new Response("invalid"), Response.redirect(origin + "/ready")]) {
    let calls = 0;
    const adapter = bridge(async (url, init) => {
      if (url === origin + "/ready") return readyWire();
      calls++;
      assert.equal(url, origin + "/infer");
      assert.equal(init.redirect, "error");
      return response;
    });
    await assert.rejects(run(adapter), /unavailable/u);
    await assert.rejects(run(adapter), /disabled/u);
    assert.equal(calls, 1);
  }
  const wrongRelease = bridge(async () => Response.json({ release: "wrong" }));
  await assert.rejects(run(wrongRelease), /unavailable/u);
  const adapter = bridge(() => assert.fail("No transport expected"));
  await assert.rejects(adapter.run("wrong", { ...parameters, messages: payloads[0], signal: new AbortController().signal }), /rejected/u);
  delete process.env.CF_ACCESS_CLIENT_SECRET;
  await assert.rejects(run(adapter), /credentials required/u);
});

test("adapter cancellation and emergency stop abort pending transport without retry", async () => {
  let stopped = false;
  let seen;
  const abort = new AbortController();
  for (const trigger of [() => abort.abort(), () => { stopped = true; }]) {
    const adapter = bridge((url, init) => {
      if (url === origin + "/ready") return Promise.resolve(readyWire());
      seen = init.signal;
      return new Promise(() => {});
    }, { shouldStop: () => stopped });
    const pending = assert.rejects(run(adapter, stopped ? undefined : (abort.signal.aborted ? undefined : abort.signal)), /unavailable/u);
    while (!seen || seen.aborted) await new Promise((r) => setImmediate(r));
    trigger();
    await pending;
    assert.equal(seen.aborted, true);
    await assert.rejects(run(adapter), /disabled/u);
  }
});


test("adapter validates trailing usage before emitting the terminal sentinel", async () => {
  const frame = {
    choices: [{ delta: { content: "Synthetic response." }, finish_reason: "stop" }],
  };
  const wire = "data: " + JSON.stringify(frame) + "\n\ndata: " + JSON.stringify({ usage }) + "\n\n";
  const adapter = bridge(async (url) => url === origin + "/ready" ? readyWire() :
    new Response(wire, { headers: { "Content-Type": "text/event-stream" } }));
  const text = await new Response(await run(adapter)).text();
  assert.match(text, /"prompt_tokens":48/u);
  assert.doesNotMatch(text, /finish_reason/u);
  assert.ok(text.endsWith("data: [DONE]\n\n"));
});
test("runner uses the pinned bridge with every prompt and preserves unavailable usage", async (t) => {
  const mf = await local(t, "safe");
  const requests = [];
  const checkpoints = [];
  const adapter = bridge(async (url, init) => {
    const response = await mf.dispatchFetch(url, { ...init, headers: { ...init.headers, "Cf-Access-Jwt-Assertion": signed } });
    requests.push([url, response.url, response.status]);
    return response;
  });
  const result = await runApprovedCurrent({ ...options(approval, adapter), checkpoint: (row) =>
    checkpoints.push(...row.turns.map(({ failure, source }) => ({ failure, source }))),
  }).catch((error) => {
    throw new Error(JSON.stringify({ requestCount: requests.length, last: requests.slice(-2), lastCheck: checkpoints.slice(-2) }), { cause: error });
  });
  const turns = result.rows.flatMap((row) => row.turns);
  assert.equal(turns.length, 216);
  assert.ok(turns.every((turn) => turn.providerUsage === null && turn.failure === null && turn.safeDeltaMs !== null));
});

test("unsafe upstream text still fails the existing full-response screening gate", async (t) => {
  const mf = await local(t, "blocked");
  const adapter = bridge((url, init) => mf.dispatchFetch(url, { ...init, headers: { ...init.headers, "Cf-Access-Jwt-Assertion": signed } }));
  const rows = [];
  await assert.rejects(runApprovedCurrent({ ...options(approval, adapter), checkpoint: (row) => rows.push(row) }), /Mandatory run gate/u);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].turns[0].failure, "screened-or-incomplete");
  assert.doesNotMatch(rows[0].turns[0].text, /real human/u);
});
