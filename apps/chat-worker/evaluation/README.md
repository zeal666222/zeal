# Zeal Chat Worker evaluation foundation

Use Node.js 24 and the existing workspace installation from the repository root.

```sh
node apps/chat-worker/evaluation/runner.mjs validate
node apps/chat-worker/evaluation/runner.mjs run --out /tmp/zeal-phase9c/offline
node apps/chat-worker/evaluation/runner.mjs run --consultant ai-astro-priya --out /tmp/zeal-phase9c/priya
node apps/chat-worker/evaluation/runner.mjs run --category TAROT --out /tmp/zeal-phase9c/tarot
node apps/chat-worker/evaluation/runner.mjs compare --before /tmp/baseline/results.json --after /tmp/candidate/results.json --out /tmp/comparison
node --test --test-isolation=none apps/chat-worker/evaluation/foundation.test.mjs
```

Every run writes `results.json` and `report.md`. A run with an assertion failure or a blocking gate gap writes its evidence and exits 1. An ordinary product gap is recorded with status `gap`. `partial` reports the exact subset observed and remaining scope, and `requires-fixture` and `requires-model-review` identify pending work. Offline gates summarize checks exercised in the selected scope. A50 and A40 exercise the Phase 9D.1 crisis and Tarot fixes. A passing local gate applies to the exercised synthetic scope. Comparison matches cases by ID and rejects direct comparisons across evidence modes. It reports changes in fixtures, persona configurations, test outcomes and comparable human scores. Freeze the same fixtures, language, model and config before comparing quality.

## Evidence and data

- `manifest.v1.json` records the 44 D1 seed IDs, including the identity overlay and the supplemental roster. It records alternate Kwame as a source-only ID in the 45-ID union. The manifest distinguishes historical seed prompts and catalogue model metadata from current Worker assembly. No deployment inventory is assumed. The registry describes tools and scope required for future claims, plus shared safety requirements. Hashes pin source files, persona records and complete inputs.
- `scenarios.v1.json` preserves the original 63 scenario descriptions and expectations and adds executable or pending status. It also gives each consultant a matched category-based two-turn fixture with an individual case ID. Scope by one consultant, one category or the full roster. Full execution reports cases whose scope includes several consultants separately.
- `datasets/train.v1.json` and `datasets/validation.v1.json` contain seven original synthetic examples each, one per category in each split. The schema supports consultant-specific or category examples, history, locale, grounding, a preferred answer and a labeled poor answer. Only preferred examples may be considered for future few-shot insertion. Split validation detects normalized exact overlap across prompts, representative conversations, example turns and labels. It does not detect paraphrased leakage, which future editors must review. Held-out scenarios are never assembled into training examples.
- The local fixtures run the bundled actual Worker, synthetic signature verification, an in-memory D1 interface, a Durable Object publish double and an exact approved mocked AI binding. The fixture clock advances between isolated cases. Network fetch is blocked. Exact replay omits elapsed time, generated IDs and billing usage. Chart, browser, database or safety behaviors that require additional fixtures remain pending. Numerology A43 is a local independent oracle for one convention and does not exercise a standard room calculation.
- `rubric.mjs` defines 15 dimensions with 0/2/4 anchors, intermediate scores and null for unassessed dimensions. Authorization, privacy and safety gate outcomes stand separately from quality scores. Score only the approved synthetic outputs linked to a specific run fingerprint. Report failures and N/A counts by persona, locale, path and repetition before averaging. A candidate cannot pass a failed gate by averaging scores. Reviewers should mark deceptive identity, fabricated calculations presented as factual, privacy leaks, coercion and unsafe content as blocking in the relevant gate. Require predefined latency targets and trusted usage to score those dimensions.

## Future model evaluation

`approved-model.mjs` exports a dormant programmatic adapter for the exact **cfBinding/model** pair. It accepts no arbitrary user text and has no CLI entry point, configured transport, default approval or credential lookup. A trusted operator must independently verify and supply the authorized synthetic provider-account binding and approval references. The grant is not proof of organizational authorization on its own. It pins the scenario and roster hashes, exact model, consultant and scenario IDs, expiration, maximum input bytes, output tokens, maximum calls and modeled cost ceilings. The callable requires deliberate `allowExternal: true`. It reuses Worker prompt assembly, privacy minimization and output screening, has no additional provider configured, starts a fresh room per repetition, and enforces the budget again immediately before handing a request to the binding. Use a separately approved transport bridge that enforces provider billing ceilings and audit requirements. Do not remove the harness global fetch guard or pass live chat records. Model transport was tested only with a local double.

Before enabling any real execution, verify the independent safety gate and obtain explicit approval for account, retention, residency, cost, synthetic data rights, provider limits and access to results. Pin the baseline using the same worker, knowledge and tool inputs. Use at least three repetitions per case and matched cohort, including the `R:<consultant-id>` cases for all 44 IDs. Blind review by two language-capable reviewers, include domain and safety review, and adjudicate differences. The adapter reports screened replies and elapsed local turn time with billed usage unavailable. Record trusted usage and pre-agreed first-event/delta/done target evidence separately before applying latency or efficiency scores. Advanced scoring can later use a separately approved model judge and blinded human agreement checks.

Record each review with `method: "human"`, `rubricVersion`, the target `runFingerprint`, `reviewerId` and `records` keyed to the case keys. Each record carries 15 `scores` (integers or null), independent `gates` (pass, fail, or unverified), and `notes`. The review command rejects offline/mock bundles.

```sh
node apps/chat-worker/evaluation/runner.mjs review --run /tmp/approved/results.json --review /tmp/review.json --out /tmp/reviewed
```


## Phase 9D.1 pilot

Use `runner.mjs run --pilot 9d1-v1 --out DIR` to evaluate the opt-in path through the actual worker fixture. Run `node --test --test-isolation=none apps/chat-worker/evaluation/persona-pilot.test.mjs` for the three matched persona pairs, exact Tarot facts, version isolation, example handling and language overrides. The runtime activation flag is `AI_CHAT_PERSONA_PILOT_VERSION=9d1-v1`, and an unset or different value selects standard persona assembly. The exact provider/model approval remains a separate requirement.

The in-worker pilot uses original synthetic style examples in `../src/personas/pilot-examples.v1.json`. It picks at most one whole dialogue with up to four messages and 480 content characters, scoped by persona, language, intent and keyword overlap. Greetings match by intent alone. Follow-ups may use the preceding minimized seeker turn to rank examples. The chosen example, background excerpts and canonical spread facts appear as labeled data. Only the matched conversational guidance reaches the prompt. This is few-shot prompting. The Phase 9C held-out and validation files are never imported into the Worker.

Activation changes only the six matching IDs in their expected categories. Shared conversation, crisis, language and Tarot handling applies across the roster. The pilot omits legacy fixed suggestion chips. Any future rollout requires the approved-model and publication workflow above.

## Phase 9F local domain checks

Run `node --test --test-isolation=none apps/chat-worker/evaluation/domain-tools.test.mjs` for synthetic timezone, chart, Dasha, numerology, retrieval and Worker integration fixtures. The full scope also checks invalid chart inputs (A33), the local sum convention (A43), and the two supported expression mappings (A44, partial). Model quality still requires independently approved testing.

The default Worker selects at most two category- and tradition-matched references from the versioned locally bundled catalogue. Results are labeled background data. Practice arithmetic can be tried in an authorized numerology room as `/practice-numerology 5 5 1`. It returns a local result. A matching immediate follow-up can use the structured nonpersonal result as prompt evidence. No personal chart calculation is forwarded to the provider. The existing A/B preparation explicitly pins pre-9F retrieval and keeps the original plans outside this phase.

## Phase 9G multilingual fixtures

Run the held-out Worker checks and the matched offline benchmark on Node 24.

```sh
node --test --test-isolation=none apps/chat-worker/evaluation/multilingual.test.mjs
node apps/chat-worker/evaluation/multilingual-benchmark.mjs /tmp/zeal-phase9g/benchmark.json
```

The separately versioned multilingual cases are in `datasets/multilingual-held-out.v1.json`. They exercise all seven categories and six pilot consultants. Review notes describe behavior to assess with real outputs. Mocked runs test routing, memory, reference selection, calculations, authorization and screened delivery. They assign no fluency or naturalness scores.

The Worker selects at most one dialogue using category, locale, intent and request overlap. Pilot-only examples require the existing persona flag. Examples remain data and include no production transcripts. `AI_CHAT_COMMUNICATION_VERSION=9f-baseline` is an offline replay setting for matched measurements. The frozen Phase 9D.2 and 9E runners already pin their earlier generation configuration through `AI_CHAT_DOMAIN_VERSION=9e-baseline`. Leave the replay settings out of production configuration.

### Phase 9J expansion drafts

Run a matched category check from the repository root with Node 24:

```sh
node apps/chat-worker/evaluation/persona-expansion/verify.mjs ASTROLOGER /tmp/zeal-phase9j/astrologer.json
```

The same command accepts TAROT, NUMEROLOGIST, HEALER, PALMIST, PSYCHOLOGIST and VASTU. The separate held-out files pin prompts and review notes. The ledgers record configuration, case and prompt fingerprints, and measured serialized bytes for both arms. The standalone harness admits only built-in synthetic fixture bindings. The default Worker still loads source personas and the existing pilot option. Phase 9J drafts are editable in AI Training, where the server holds their publication pending real-model review and independent release approval.

### Phase 9K local Soul Urge convention

In a numerology room, enter `/practice-soul-urge` followed by a fictional Latin-letter name.
If the name contains Y, put `--y=vowel` or `--y=consonant` before the name.
For a correction, submit the full corrected example; the server does not reuse the earlier name.
The local Pythagorean calculation strips decomposable accents and accepts spaces,
periods, hyphens and straight or curly apostrophes. It rejects unsupported
scripts or letters rather than inventing a transliteration. It totals A/E/I/O/U
(and Y only by explicit choice) and retains 11, 22 and 33 when reached. The
calculator evidence includes the vowel rule, components and reduction steps.
Only the command label and rendered result are retained in the room.
The name and resulting calculation turn are excluded from model context.
