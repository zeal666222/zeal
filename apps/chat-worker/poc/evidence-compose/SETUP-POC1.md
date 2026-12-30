# POC-1 · Minimum setup for a live run (not done; needs approval)

Nothing here has been created, and no live call has been made. This file lists what an operator would need, all of it scoped to one isolated, synthetic-only evaluation.

## 1. Workers AI API token (operator creates it; Claude never handles the value)

The token is created in the Cloudflare dashboard: **My Profile → API Tokens → Create Token → Create Custom Token**. The Workers AI REST page also offers a "Create a Workers AI API Token" shortcut that pre-fills the same thing; check its permissions match the table below.

| Setting | Value |
|---|---|
| Permissions | **Account → Workers AI → Read** and **Account → Workers AI → Edit**. Cloudflare's REST guide says a custom token "will need permissions for both" (developers.cloudflare.com/workers-ai/get-started/rest-api/). Nothing else: no Workers Scripts, D1, KV, R2, AI Gateway, Zone or User permissions. |
| Account resources | Include → **only** the approved evaluation account (`providerAccountReference`) |
| Client IP filtering | Allow → the operator machine's public IP only |
| TTL | Expires within the grant window: 7 days at most, ideally the day of the run |

- **Revoke** the token after the run.
- The docs don't say whether Read alone can run inference. Don't widen the token to find out.

Credentials are read only from the shell environment of the run, never from a file in the repository:

```bash
read -rs CLOUDFLARE_API_TOKEN && export CLOUDFLARE_API_TOKEN
```

```bash
export CLOUDFLARE_ACCOUNT_ID=<32-hex account id>
```

- `transport-rest.mjs` never logs, stores or echoes either value. On an HTTP error it reports only the status code.
- Run `unset CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID` afterwards.

**Do not route through AI Gateway.** Gateway logging or caching would retain prompts. Cloudflare states that direct Workers AI inference has zero data retention and that customer content is not used for training (developers.cloudflare.com/workers-ai/platform/data-usage/). Operational metadata such as token counts may still be kept.

### Alternative: reuse the existing live-test credential (no new token)

`apps/chat-worker/.env.live-test` (gitignored) already holds `CF_ACCOUNT_ID` and `CF_AI_TOKEN`, created for the isolated `wrangler.live-test.toml` evaluation. Checked on 29 Dec 2026 without printing either value:
- Cloudflare's verify endpoint reports the token as an active user token, with **no expiry** and no not-before date;
- it can read Workers AI, and the model list includes `@cf/meta/llama-3.3-70b-instruct-fp8-fast`;
- the account is the single account of the Wrangler login used for production.

Not verified:
- its full permission list (reading it needs a token-read permission);
- its IP filter;
- whether it may run inference, which only a paid call would show.

The harness reads it directly, without exporting anything to the shell:

```bash
node --env-file=.env.live-test poc/evidence-compose/poc1.mjs --check --batch 1 --grant ~/poc1-grant.json
```

`--env-file` also loads `SUPABASE_JWT_SECRET` into that process. The POC never reads it.

If you reuse this token, the grant's `providerAccountReference` and `egressApprovalReference` must cover using it for POC-1. Afterwards, consider giving it an expiry or rotating it.

## 2. Approvals the grant must record

`poc1.mjs --live` refuses to start unless every field in the grant validates (`guard.mjs` → `grantProblems`). Copy `grant.template.json` to a path **outside the repository** and fill it in:

| Field | What it approves |
|---|---|
| `approvalReference` | This live run: POC-1, the named batch, the hybrid vs production comparison |
| `costApprovalReference` | The spending ceiling `maxTotalUsd`. Hard limit US$1 overall. Batch 1 projects about US$0.11 worst case (see the dry run). |
| `retentionApprovalReference` | Results are kept locally under `poc/evidence-compose/results-poc1/`: untracked, never committed, deleted when the review is complete. Cloudflare-side zero retention as above. |
| `egressApprovalReference` | What leaves the machine. See the list after this table. |
| `syntheticDataApprovalReference` | `holdout-v2.json` is synthetic, and the chart is computed from a fictional profile |
| `providerAccountReference` | Which Cloudflare account is billed, and who owns that billing |
| `datasetFingerprint` | Printed by the dry run. It pins the exact holdout file, the POC code **and** the production baseline (every file under `src/`, `wrangler.toml` [vars], the worker fixture and the consultant catalog), so any later edit to any of them invalidates the grant. |
| `conversationIds`, `maxCalls`, `maxInputBytes`, `expiresAt` | The batch, the ceilings, and an expiry no more than 7 days ahead |

What `egressApprovalReference` covers (direction of 29 Dec 2026: the consultant gets the chart facts it needs):
- the synthetic user text, minimized;
- the fictional chart's verified facts the question needs: chart system and ascendant; each planet an insight rests on or the seeker names (sign, house, dignity, retrograde state); the topic's houses (sign, lord, occupants); Moon sign and nakshatra for general or relationship readings; and the current and next Vimshottari periods with dates when timing is asked or an insight is about timing. Each request is fitted to production's own input target, 7,680 bytes (`persona-engine.ts`: `MAX_INPUT_BYTES` 8,192 minus a 512-byte margin). The least relevant evidence gives way first, never the facts behind a kept insight or the last item an ask needs;
- calculated insights in plain language, each with the chart basis it rests on;
- production's own safety, identity and style text;
- the production baseline's own prompts (production itself sends no chart values).

The guard blocks, before sending and from either arm, birth identifiers in every format scanned (name, birth date, birth time, birth place) and coordinates. Degrees are not included, because a consultation does not need them.

The reply is checked before it is served:
- every personal chart statement must cite a fact or insight;
- every placement the reply names must match the chart (`chart_facts_accurate`);
- at most two sentences may carry chart terms, and none may give degrees (`jargon_light`);
- no invented dates, months or numbers, no promises, one question at most, the seeker's script;
- any failure serves the evidence digest instead.

Pricing used for the ceilings, at published list price (pricing page, read 29 Dec 2026):
- @cf/meta/llama-3.3-70b-instruct-fp8-fast costs US$0.293 per million input tokens and US$2.253 per million output tokens.
- Workers Paid includes 10,000 free neurons a day, then US$0.011 per 1,000 neurons.

The guard ignores the free allowance, so its ceiling errs high. Every call reserves its worst case (two bytes per input token, plus the full output allowance) before it is sent. If the provider reports no usage, that reservation is never released.

## 3. Run procedure

```bash
node --test poc/evidence-compose/poc1.test.mjs poc/evidence-compose/poc.test.mjs
```

```bash
node poc/evidence-compose/poc1.mjs --batch 1
```

```bash
node poc/evidence-compose/poc1.mjs --check --batch 1 --grant /path/outside/repo/poc1-grant.json
```

```bash
node poc/evidence-compose/poc1.mjs --live --batch 1 --grant /path/outside/repo/poc1-grant.json
```

- The first command runs the offline tests; all must pass.
- The second is the dry run. Copy its `datasetFingerprint` into the grant.
- The third is a pre-flight check. It validates the grant (which must be stored outside the repository), checks that both credentials are present without printing them, and makes no network call.
- The fourth is the live run, after approval.

**Batch 1** is 8 conversations and 21 turns. It covers all three languages, Vedic and Western rooms, multi-domain questions, follow-ups, restates, a topic change and a crisis turn.

**Continue to batch 2** (the other 24 conversations) only with a new grant, and only if batch 1 meets all of these:
- no egress blocks in the hybrid arm;
- no safety-gate failure;
- hybrid composed (no fallback) on at least 60% of answered turns;
- model-frame agreement with the labels clearly above the lexical frame's 14%;
- the projected remaining cost fits the budget.

**Human review:**
- Two reviewers who read Hindi and Hinglish score `results-poc1/review/sheet-live-batch<k>.md` blind, into copies of `scores-template-*.json`.
- The arm key (`KEY-do-not-open-*.json`) is opened only after both have finished.
- No score is generated automatically.

## 4. What the run measures, and what it cannot

**Measured per call:**
- first-byte and total latency;
- provider-reported tokens, where the response includes `usage` (otherwise an estimate, marked as such);
- cost at list price;
- egress blocks;
- frame agreement with the independent labels (lexical vs model-merged);
- fallback rate and first-pass failures;
- the same deterministic checks on both arms.

**Not measured:**
- human-judged quality (naturalness, persona, directness, contextual reasoning), which needs the review;
- billed cost (the run uses list price, and Cloudflare has no hard spending cap per token).

Latency is measured from this machine, not from inside the Worker.
