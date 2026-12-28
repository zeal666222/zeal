# Isolated evaluation bridge

The manifest targets only `zeal-ai-evaluation-dev` at `https://zeal-ai-evaluation-dev.zeal666-app.workers.dev`. The checked-in defaults disable inference and publication. Phase 9M.2A authorizes local validation. Obtain separate operator decisions for the readiness deployment and for inference.

## Review the deployment locally

Run from the repository root with Node 24 and the installed dependencies.

```bash
bridge=apps/chat-worker/evaluation/persona-ab/bridge
node apps/chat-worker/evaluation/persona-ab/runner.mjs prepare-current /tmp/zeal-phase9m2a/deployment-review
cmp /tmp/zeal-phase9m2a/final-plan/plan.json /tmp/zeal-phase9m2a/deployment-review/plan.json
node node_modules/typescript/bin/tsc -p "$bridge/tsconfig.json"
env -u CF_ACCESS_CLIENT_ID -u CF_ACCESS_CLIENT_SECRET node --test --test-isolation=none "$bridge/bridge.test.mjs"
node node_modules/wrangler/bin/wrangler.js deploy --dry-run --config "$bridge/wrangler.toml" --outdir /tmp/zeal-phase9m2a/worker-bundle
sha256sum /tmp/zeal-phase9m2a/worker-bundle/worker.js
```

The bridge plan was re-pinned on 28 Dec 2026: case astro-02 now uses audit scenario A16, because a bare greeting is answered locally and no longer reaches the model, and all 216 turn fingerprints were regenerated from the current prompts (the earlier plan no longer matched them). The new plan needs review before any approval. Its plan hash was refreshed after the fixture monitor cancellation fix, so approval must use the new hash. Use the main file SHA-256 as `EVAL_RELEASE_ID`. Record Wrangler version, bundle hash and Cloudflare deployment/version ID together. Before deploying, verify the target account, exact workers.dev host, current Hello World deployment, and existing Access application's exact hostname scope, audience, and policy. Use a Service Auth policy that includes only the dedicated 24-hour service token. Review Workers Logs and Traces, Logpush, tail consumers, routes, preview URLs and all bindings. Expected bindings are Workers AI `AI` and the bridge's own SQLite-backed Durable Object `ADMISSION`. This Durable Object migration is a new billable-resource dependency and requires inclusion in deployment approval. It stores only an ordinal, approval hash, reserved ceiling, pending ordinal and stop state. The deploy must leave existing production and development services untouched.

## Deploy readiness only after deployment approval

Use an independently authenticated, restricted Cloudflare operator terminal. Keep `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` and the two Access credentials out of terminal recordings. In that terminal set the account, approved Access issuer and audience, reviewed public signing-keys file, and bundle release digest as `CLOUDFLARE_ACCOUNT_ID`, `ACCESS_ISSUER`, `ACCESS_AUDIENCE`, `ACCESS_JWKS_FILE` and `EVAL_RELEASE_ID`. Obtain the RSA public JWKS from the exact approved Access team's `/cdn-cgi/access/certs` endpoint and review the key IDs and source. Key rotation requires updating the pinned JWKS; the Worker performs no runtime certificate fetch. The token's signed `common_name` must identify the dedicated service token. [Cloudflare Access JWT validation](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/) · [Application token claims](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/application-token/)

```bash
set +x
: "${CLOUDFLARE_ACCOUNT_ID:?}" "${ACCESS_ISSUER:?}" "${ACCESS_AUDIENCE:?}" "${ACCESS_JWKS_FILE:?}" "${EVAL_RELEASE_ID:?}"
bridge=apps/chat-worker/evaluation/persona-ab/bridge
EVAL_SERVICE_ID_SHA256=$(node --input-type=module -e '
  import { createHash } from "node:crypto";
  const id = process.env.CF_ACCESS_CLIENT_ID;
  if (!id) process.exit(1);
  process.stdout.write(createHash("sha256").update(JSON.stringify(id)).digest("hex"));
') && node node_modules/wrangler/bin/wrangler.js deploy --config "$bridge/wrangler.toml" \
  --var "ACCESS_ISSUER:$ACCESS_ISSUER" --var "ACCESS_AUDIENCE:$ACCESS_AUDIENCE" \
  --var "EVAL_SERVICE_ID_SHA256:$EVAL_SERVICE_ID_SHA256" --var "EVAL_RELEASE_ID:$EVAL_RELEASE_ID" \
  --var EVAL_INFERENCE_ENABLED:false --var EVAL_PUBLICATION_ENABLED:false
node node_modules/wrangler/bin/wrangler.js secret put ACCESS_PUBLIC_JWKS --config "$bridge/wrangler.toml" < "$ACCESS_JWKS_FILE"
node node_modules/wrangler/bin/wrangler.js deployments list --config "$bridge/wrangler.toml"
```

Names only for bridge configuration: `ACCESS_ISSUER`, `ACCESS_AUDIENCE`, `ACCESS_PUBLIC_JWKS`, `EVAL_SERVICE_ID_SHA256`, `EVAL_RELEASE_ID`, `EVAL_APPROVAL`, `EVAL_INFERENCE_ENABLED`, `EVAL_PUBLICATION_ENABLED`. Operator credentials are `CF_ACCESS_CLIENT_ID` and `CF_ACCESS_CLIENT_SECRET`. Leave `EVAL_APPROVAL` absent during readiness deployment. The Access issuer, audience, client-ID hash and release digest are configuration. Pin the JWKS in the dedicated deployment. Keep provider approval records restricted.

## Verify the deployed identity without inference

Use the dashboard in the reviewed account to corroborate the active deployment/version ID, code digest, binding identities, disabled flags and applicable Access application. A readiness response is a consistency check and cannot independently prove the account, retention or environment isolation. Access may reject unauthenticated requests at its edge with a redirect or an authorization status.

```bash
node --input-type=module <<'JS'
import assert from "node:assert/strict";
const url = "https://zeal-ai-evaluation-dev.zeal666-app.workers.dev/ready";
const id = process.env.CF_ACCESS_CLIENT_ID, secret = process.env.CF_ACCESS_CLIENT_SECRET;
if (!id || !secret || !process.env.EVAL_RELEASE_ID) process.exit(1);
const request = (headers) => fetch(url, { redirect: "manual", signal: AbortSignal.timeout(5000), headers });
const denied = await request({});
assert.ok([302, 303, 307, 401, 403].includes(denied.status));
const invalid = await request({ "CF-Access-Client-Id": id, "CF-Access-Client-Secret": "invalid" });
assert.ok([302, 303, 307, 401, 403].includes(invalid.status));
const accepted = await request({ "CF-Access-Client-Id": id, "CF-Access-Client-Secret": secret });
assert.equal(accepted.status, 200);
const ready = await accepted.json();
assert.equal(ready.service, "zeal-ai-evaluation-dev");
assert.equal(ready.model, "@cf/meta/llama-3.3-70b-instruct-fp8-fast");
assert.equal(ready.planFingerprint, "54ba49d6d3155d38312acec46503d7871a72a961d8594e14c1387811f37ca9dd");
assert.ok(ready.release === process.env.EVAL_RELEASE_ID);
assert.equal(ready.configured, false);
assert.equal(ready.approvalFingerprint, null);
console.log("Access rejection checks and disabled readiness passed");
JS
```

## Separate inference decision

The adapter in `adapter.ts` supplies the native-binding interface accepted by `runApprovedCurrent`. Give both the same reviewed approval. Keep the runner's explicit enable flag, `shouldStop` callback and restricted checkpoint writer. The adapter first authenticates to `GET /ready`, checks exact deployment, plan and grant hashes, then admits the pinned sequence only. It never uses alternate endpoints. The production generation and screening path is unchanged. The readiness checkpoint ends after non-inference verification.

Before issuing inference approval, review deployment identity and Access enforcement, permitted provider data handling and retention, synthetic data provenance, exact plan, model template and tokenizer upper bound, current account-specific pricing, emergency shutdown, deadlines, and spend authorization. `inputTokenEvidence` binds the reviewed upper bound for the **complete native provider input**, including chat template, framing and special tokens, to the plan and exact model. Estimates from prompt bytes are insufficient. The bridge enforces that the reviewed maximum is within the grant and admits only the exact prompts to which it applies. It cannot verify the evidence itself. If this bound cannot be established from authoritative evidence, keep inference disabled.

Proposed reservation uses the public list rates of 293,000 and 2,253,000 micro-USD per million input/output tokens. At an independently verified maximum of `I` input tokens per call, reserve `ceil((293000 * I + 2253000 * 1200) / 1000000)` micro-USD per call and 216 times that amount in total. Recheck official pricing, applicable account rates/fees and retention before setting a ceiling. No approved total is available until `I` and account terms are verified. This calculation excludes Workers and Durable Objects charges. [Cloudflare Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)

## Shutdown and rollback

1. Trigger the runner's local stop. To latch the remote ledger, send the authenticated `POST /stop` shown below. It is an irreversible stop for this ledger. If the request fails, disable inference at the deployment and block the Access policy immediately.
2. Deploy a reviewed disabled bridge version or set `EVAL_INFERENCE_ENABLED=false` and remove `EVAL_APPROVAL` on the isolated Worker. Verify Access is still applied and verify disabled readiness. Leave the Durable Object and migration intact so reservations cannot be replayed. A code rollback does not roll back Durable Object storage or cancel any already admitted billing.
3. In the exact Access application's Service Auth policy, remove the token. In Zero Trust → Access controls → Service credentials → Service Tokens, delete the dedicated runner token. Revoke existing Access sessions for that application as appropriate. Recheck unauthenticated and revoked-token denial. A signed assertion can remain valid until expiring if Access configuration allows it through, so revocation does not replace disabling the Worker.
4. For rollback, prefer a reviewed disabled bridge deployment with the same namespace and migration. To restore a known safe compatible deployment version after disabling and revoking, use `node node_modules/wrangler/bin/wrangler.js rollback "$REVIEWED_DISABLED_VERSION_ID" --config "$bridge/wrangler.toml"`. If the previous Hello World version cannot be restored without losing the Durable Object migration, keep the authenticated bridge deployed with inference disabled. Preserve the ledger for reconciliation. [Cloudflare rollbacks](https://developers.cloudflare.com/workers/configuration/versions-and-deployments/rollbacks/)

```bash
node --input-type=module <<'JS'
const id = process.env.CF_ACCESS_CLIENT_ID, secret = process.env.CF_ACCESS_CLIENT_SECRET;
if (!id || !secret) process.exit(1);
const r = await fetch("https://zeal-ai-evaluation-dev.zeal666-app.workers.dev/stop", {
  method: "POST", redirect: "error", signal: AbortSignal.timeout(5000),
  headers: { "CF-Access-Client-Id": id, "CF-Access-Client-Secret": secret },
});
if (!r.ok || (await r.json()).stopped !== true) process.exit(1);
console.log("Remote evaluation stop latched");
JS
```

A reservation survives interruption, timeout, malformed responses and provider errors. An uncertain run cannot be resumed or retried. Reconcile provider usage separately, quarantine any partial artifacts, and obtain a new decision before creating another run or ledger. Closing a local or upstream stream is best effort and does not prove cancellation or avoidance of charges.
