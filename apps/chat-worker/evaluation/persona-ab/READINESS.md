# Phase 9M.1 current-runtime comparison

From the repository root with Node 24:

```sh
node apps/chat-worker/evaluation/persona-ab/runner.mjs prepare-current /tmp/zeal-phase9m1/review
node --test --test-isolation=none apps/chat-worker/evaluation/persona-ab/*.test.mjs
```

The preparation command only uses mocks. The plan pins the current Worker, runner,
roster, cohort, arm configurations, each outbound prompt and matched control.
Arm A uses the current source configuration with pilots off. Arm B enables
the existing six `9d1-v1` pilots. Both run Phase 9K compaction. Neither arm
uses a 9J draft or the development training pointer. The legacy preparation
commands preserve the historical runs. Comparing their output with 9M.1 would
also change runtime/context and cannot isolate a compaction effect.

The pilot switch also accepts `9j-v1`: the six pilots unchanged, plus each of
the other 38 consultants' reviewed draft voice, specialty, method and limits,
added after the shared safety, capability and category rules. Preparing a plan
now requires the offline hard gates to pass with pilots off, `9d1-v1` and
`9j-v1`. This plan's arm B stays `9d1-v1`; measuring `9j-v1` needs its own plan
and approval.

The future operator API is `runApprovedCurrent`. There is no live CLI, bridge,
endpoint discovery, or credential lookup. Review and independently attest an
isolated, restricted native binding before supplying it. Pin the exact plan,
provider and model, budget and expiry, current pricing, retention, consent for
synthetic data, and a provider-enforced conservative input token ceiling. Use
serial execution, no retries, a bounded timeout, private checkpoints and an
emergency stop. Keep `AI_TRAINING_LOCAL_PUBLICATION` unset. Reject any endpoint
substitution or fallback to production. A binding's self-description does not
prove isolation.

For future approved outputs, use `blind` with an operator-restricted random
seed, and keep the unblinding map separate from the reviewer packet.
Use `compareReviewers` for paired scores by consultant and language, missing
evidence and disagreement. The existing rubric reserves latency and token
scoring unless measurement evidence is attached in a reviewed workflow.
A failed or unverified mandatory gate blocks a quality pass. No model judge is
enabled. Any future judge needs separate approval.

Only screened SSE output enters reviewer packets. Content timing is a
first-upstream-content proxy and does not establish tokenizer-level TTFT.
Provider usage is copied only when reported. Cost derived from usage and an
approved rate is an estimate, separate from billed cost. Timeout and failure
outcomes on an aborted run go to the restricted checkpoint, not a successful
aggregate.
