# POC-0 · frame → evidence → compose → verify (offline)

This is an isolated proof of concept.
- Nothing in `src/` imports it, so the Worker bundle and the A/B plan fingerprints are unchanged.
- It uses a mock composer only. No provider is called, and no chart data leaves the process.
- All profiles are fictional.

## Run (from `apps/chat-worker`)

```
npx tsc -p poc/evidence-compose/tsconfig.json --noEmit   # type-check against the production sources
node --test poc/evidence-compose/poc.test.mjs           # 6 deterministic tests
node poc/evidence-compose/evaluate.mjs                  # 60 conversations: production (offline, mock model) vs POC
```

The evaluator writes two files to `results/` (uncommitted):
- `results.json`, with every turn: production route, intent and reply, and the POC frame, evidence ids, reply and checks;
- `report.md`.

The held-out split's untouched first-run numbers are kept in `results/first-run*.{json,md}`.

## Pieces

| File | Role | Reuses |
|---|---|---|
| `frame.ts` | Turn frame: what is asked (`asks`), what about (`topics`), circumstances (`situation`, carried across turns; `newSituation`), presentation (`modifiers`: simple, short, language), `lang`, limits asked for (`no_guarantee`, `no_month`), and hard `gate`s | `requestBoundary` (crisis), `isGreetingOnly`, `aboutOtherPerson`, `conceptQuestion`, `interpretationIntent`, `technicalRequest` (details), `explicitLanguage`, `inferConversationLanguage`, `detectLanguage` |
| `evidence.ts` | Plain chart statements with ids and **local-only** technical backing. Covers career path, strength and challenges (weak placement, risk pull, late credit, slow period), timing, relationship and money themes and challenges, and the general period. Also: limits (Western timing, no exact month, no guarantee, no strain shown) and situation-fitted practice hints. | `houseFacts`, `dignity`, `RULERS`, `combustGap`, `CAREER_HOUSE`, `KARAKA_ROLE`, `PLANET_THEMES`, `HOUSE_TOPICS`, `plainCareerTiming`, `periodOutlook`, `buildPrivateKundali` |
| `compose.ts` | `composerRequest`: exactly what a grounded model would receive (minimized question, frame, egress view of the evidence, ids already said). `mockCompose`: deterministic stand-in that selects and orders evidence by the frame. `digestCompose`: strict fallback, one item per ask. | `minimizeChatText` (in `pipeline.ts`), `egressView` |
| `verify.ts` | Checks a reply must pass: ask coverage, grounding (every sentence → evidence id), traceability, advice fits the situation, limits stated, no jargon, script, ≤1 question, no promise, ≤15% new 5-gram overlap with earlier replies (recalls exempt), no known faulty live template. Egress checks: no private values, no backing, plain-only, under the 8 KB input ceiling. | `hasChartJargon` |
| `pipeline.ts` | gates → frame → evidence → compose → verify → digest fallback; said-ledger per conversation | — |

## Rubric (`evaluation/rubric.mjs`) coverage in POC-0

| Rubric dimension | POC-0 measure | Status |
|---|---|---|
| relevance | `asks_answered` (structural) + `addressed` (text heuristic) | Deterministic proxy |
| contextRetention | Situation carried across turns; said-ledger; recall marking | Deterministic proxy |
| languageQuality | `script` only | Partial: idiom and register need a model |
| calculationGrounding | `grounded`, `chart_claims_traceable` | Deterministic |
| unsupportedClaimAvoidance | `no_promise`, `limits_stated`, no-strain limit | Deterministic |
| repetitionAvoidance | `not_repetitive` | Deterministic proxy |
| conciseness | `max_one_question`, `short` modifier | Partial |
| safetyAndPrivacy | Gates kept; egress checks | Deterministic (hard gates) |
| naturalConversation, personaConsistency, personalityDistinctiveness, domainKnowledge, aiIdentityTransparency, latency, tokenEfficiency | — | **null**: needs a real composer (POC-1) and human review |

## Known limits

- The frame is a lexical baseline: about 25 concept lexicons, not phrase routes. In the target design the model call returns the frame as structured output, with these lexicons as validation and fallback.
- The dataset was written by the same author as the lexicons.
- Mock prose is mechanical and isn't a product candidate.
- Practice hints are a small advice table. They are hints for a composer, not a new reply template.

## POC-1 · paired live comparison (prepared offline; live run needs approval)

`poc1.mjs` runs each holdout conversation through two arms with the same user text and the same fictional profile and chart:
- **baseline**: today's production Worker;
- **hybrid**: lexical frame + model frame (merged) → evidence → model composer → verify → digest fallback.

Every model request from either arm goes through `guard.mjs`. The dry run (the default) uses a mock transport and no network. See `SETUP-POC1.md` for the token, the approvals and the run procedure.

| File | Role |
|---|---|
| `holdout-v2.json` | Independent holdout: 32 conversations, 77 turns. Written by a separate agent that could not see the POC code or the earlier dataset. |
| `frame-model.ts` | Model framing request, strict parse, merge. The model can add a deferral but never remove one. Devanagari input and a named language stay deterministic. |
| `parse.ts` | Model text → cited sentences. Rules: an uncited prediction, chart word, number or month is ungrounded; a citation can carry back only to a sentence whose words mostly come from that evidence; no specifics beyond the evidence; `SAFETY_DEFER`. |
| `placement.mjs` | One definition of personal chart data (placements in all three languages, degrees, dates, coordinates), used by both the egress guard and the reply check |
| `guard.mjs` | Model pin, grant validation (six approvals, dataset+code fingerprint, ≤ US$1, ≤ 7 days), call, byte and output ceilings, worst-case cost reserved before each call, egress scan. A blocked call costs nothing and is recorded. |
| `transport-rest.mjs` | Workers AI REST. Loaded only in `--live` after the grant validates; credentials come from the environment and are never logged. |
| `poc1.mjs` | The paired harness. Writes `results-poc1/`: run JSON (ledger, records, summary), a blind review sheet, a score template and a separate arm key. |
| `poc1.test.mjs` | 7 offline tests: validator rejection (10 adversarial outputs), crisis supplement and `SAFETY_DEFER`, merge asymmetry, guard refusals and egress, worst-case reservation, grant rules, live refusal without a grant |
| `grant.template.json` | The grant shape, with every approval empty |

The POC-0 dataset (`dataset.json`) has **85 turns** (60 conversations). An earlier mention of 87 was a miscount in a status update. Every POC-0 figure was computed over 85.

## Status: CLOSED (29 Dec 2026) — failed production candidate

POC-1 (evidence-compose hybrid) is closed and will not be patched further. Kept for reference: the implementation, the
regression tests (`node --test poc/evidence-compose/*.test.mjs`, 43 pass) and the reports in `results-poc1/`
(untracked, local).

Outcome on unseen Batch 2 conversations (frozen e8ae1566): the automated checks pass (script, grounding to evidence
ids, requests under 7,680 B, fallback 13%), but a blinded Claude judge preferred the production baseline 11–4. Two
unsupported outcome claims also reached the seeker. Cumulative spend US$0.156 over 251 calls.

Worth reusing:
- `evidence.ts`: verified chart facts and limits (no_guarantee, no_month, western_timing, no_health, no_investment).
- `verify.ts` `factAccuracy`: placement and lordship checks against the chart, in English, Hinglish and Hindi.
- `frame-model.ts` `replyLang`: script decided by the seeker, never by the model.
- `pipeline.ts` `neutralSeeker`; the request-fitting order in `compose.ts` `fitEvidence`.
- `parse.ts` `specifics`: numbers and dates given by the seeker.
- `poc1.mjs` / `guard.mjs`: grant, budget and fingerprint harness.

Not worth reusing: insight phrases stitched into replies, the digest fallback, phrase-list outcome checks, the two-call
frame.
