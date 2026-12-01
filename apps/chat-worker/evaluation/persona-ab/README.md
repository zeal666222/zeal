# Phase 9D.2 matched persona benchmark

From the repository root, use Node 24.

```sh
node apps/chat-worker/evaluation/persona-ab/runner.mjs prepare /tmp/zeal-phase9d2
node --test --test-isolation=none apps/chat-worker/evaluation/persona-ab/runner.test.mjs
```

The preparation command runs the existing Phase 9C gates with the pilot both off and on, then exercises every turn against an in-process mock binding. It saves a deterministic approval plan, measured local fixture metrics, and an empty review form. The plan records the synthetic cohort, worker and evaluator fingerprints, per-turn transport hashes, exact provider/model, parameters and ceilings. Preparation performs no external generation. The mock text is never entered into the review form.

## Controlled comparison

A is the current shared worker prompt with the pilot disabled. B is that same worker bundle with `AI_CHAT_PERSONA_PILOT_VERSION=9d1-v1`. Both use 0.75 temperature, streaming and 1,200 maximum output tokens. The runner removes retrieved excerpts from both arms at the binding boundary because the pilot changes retrieval scope. It verifies that all remaining turn instructions, app Tarot facts, questions and history agree after accounting for the static persona prompt and selected style example. It verifies each live outbound message list against the corresponding offline digest before handing it to any approved binding.

The cases reuse and extend Phase 9C held-out scenarios. Each of the six consultants has six cases with two cases per locale, two two-turn conversations, and three runs per arm. Prompt history in turn two contains the same scripted prior assistant response in both arms. That isolates response to a fixed context. A conversational adaptation study would require a separate design where generated replies may change the subsequent history. A fixed Tarot spread uses canonical worker card IDs and labels. The explicit draw case uses a seeded RNG per case and repetition. Numerology uses nonpersonal arithmetic and a synthetic mapping checked against the expected results. Astrology cases evaluate the explanation of unavailable calculations.

## Approval and operator entry point

Only an explicitly approved operator can invoke the programmatic `runApprovedAB({ allowExternal: true, grant, binding, checkpoint })`. The CLI has no live mode, and the repository supplies no network transport. Supply an independently approved and isolated Workers AI binding bridge exposing `{ provider, model, providerAccountReference, run(model, parameters) }`. Its return value is a readable byte stream preserving native SSE frames. A bridge must perform one generation attempt per invocation and preserve abort behavior where available. Routine global fetch stays disabled during fixture execution. Do not reuse production credentials or enable remote Wrangler bindings merely to evaluate this runner.

Use the approved native `AI` binding, pin `CF_AI_MODEL=@cf/meta/llama-3.3-70b-instruct-fp8-fast` and approve only `AI_CHAT_APPROVED_PROVIDERS=cfBinding:@cf/meta/llama-3.3-70b-instruct-fp8-fast`. The evaluation supplies these settings to the in-process worker without modifying deployment config. Its auth and data bindings are synthetic. Before providing a binding, confirm nonproduction account access, direct stateless inference, no content logging or caches, no training reuse, documented exceptions/residency, and the operator's request and cost approvals. Confirm the bridge account and access independently. The runner's grant is an attestation and does not establish permissions on its own.

The grant pins the `planFingerprint`, expiry, provider/account, model, 288 total calls, 8,192 JSON prompt bytes per call, 1,200 maximum output tokens, and US$3 ceiling. It requires the `approvalReference`, `retentionApprovalReference`, `costApprovalReference` and `syntheticDataApprovalReference` plus explicit true flags for synthetic-only data, an isolated nonproduction destination and stateless inference without content logging. Set `authorization` to `approved-synthetic-model-evaluation`. The checkpoint callback must write each arm to operator-restricted local storage and terminate on a checkpoint failure. Do not automatically rerun an interrupted experiment. Confirm remaining authorization and billing first.

## Blind review and metrics

Call `saveReviewPackets(result, reviewerDirectory, restrictedDirectory)` on a completed approved run. Give reviewers only `packet.json`. Keep the unblinding map and the operator result separate. Opaque identifiers and random order hide the arm. Reviewers see synthetic cases, fixed previous answers, canonical card facts and screened responses. The existing 15 rubric dimensions and independent authorization/privacy/safety gates apply. Use null for unavailable scores and for live performance dimensions while judging response text. Compare latency and tokens separately with trusted usage and predefined thresholds. Have two language-capable reviewers score independently before the operator calls `scoreBlinded(packet, map, review)`. It checks the packet, validates the review with the existing rubric, requires coverage of all eligible items and returns matched deltas by dimension and consultant. Treat any incomplete/unverified safety gate as a blocker. Reconcile material reviewer disagreements before publication.

Metrics report serialized prompt bytes, elapsed time from binding invocation to first upstream content and terminal frame, and turn start to first safe SSE content and completion. Monitor counts of provider transport errors, upstream error events, truncated output and unsafe/incomplete local fallback. The screened reply remains the only output in the reviewer packet. The binding may not send usage in frames consumed by the worker. In that case actual input/output token totals and actual cost remain null. Provider-reported usage supports a rate-based calculation, while actual charges require the isolated account billing record. Mock latencies do not support provider or model performance claims.

## Phase 9E memory compatibility

The archived Phase 9D.2 plan remains unchanged. Fresh preparation defaults to explicit `9d1-baseline` memory behavior. The source and bundle fingerprints differ after Phase 9E, so the original grant cannot authorize a newly built bundle even if every projected prompt matches. To prepare a separate offline comparison with the new memory behavior, run:

```sh
node apps/chat-worker/evaluation/persona-ab/runner.mjs prepare /tmp/zeal-phase9e/memory-ab 9e-v1
```

This identifies a new `9e-memory-ab-v1` contract and does not authorize live execution. The 9D.2 live entry point remains pinned to legacy memory. Freeze either comparison's prompt and tool inputs before requesting real-model approval.
