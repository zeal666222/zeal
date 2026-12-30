# Zeal AI consultant E2E framework

Playwright runner for the 660 workbook cases covering Zeal's 44 AI consultants (seven categories) on the live site. It drives the real chat UI in Google Chrome as a signed-in **test** account. It waits for each streamed reply to finish, captures evidence and grades replies against the workbook's expected behaviour.

Nothing here changes the app, the database schema or any configuration. The framework reads the workbook as data and never executes anything from it.

## Layout

| Path | Purpose |
| --- | --- |
| `cli.mjs` | Commands: `validate`, `plan`, `auth`, `auth-check`, `run`, `report` |
| `lib/xlsx.mjs` | Dependency-free XLSX reader and writer |
| `lib/cases.mjs` | Loads cases, maps consultant names to catalogue IDs, classifies isolation and dependencies, selects phases, plans execution |
| `lib/browser.mjs` | Playwright driver: opens rooms with the same calls as the app's "Start chat" flow, sends turns and waits for the SSE `done` event |
| `lib/sse.mjs` | Parses `POST /api/chat/ai/{id}` streams exactly as `hooks/useChat.ts` does |
| `lib/assertions.mjs` | Deterministic checks and status rules |
| `lib/numerology.mjs` | Independent numerology oracle (life path, Pythagorean and Chaldean, birth day, personal year) |
| `lib/report.mjs` | `results.json`, `results.xlsx` and `report.html` |
| `lib/redact.mjs` | Strips token-like strings from everything that is written |
| `tests/` | Offline unit tests, plus a browser test against a local mock (`mock-zeal.mjs`) |
| `.auth/`, `runs/` | Saved sessions and run outputs (gitignored) |

## Setup (once)

Node 24: `export PATH=/home/aditya/.nvm/versions/node/v24.22.3/bin:$PATH`

Playwright 1.66.1 (Apache-2.0, free, about 19 MB) is already declared in the root `package.json` but not installed. The framework installs it into its own folder so the repository lockfile is untouched, and it uses the installed Google Chrome, so no browser is downloaded:

```bash
PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install --prefix apps/web/e2e/ai-consultants --no-audit --no-fund
```

Copy the workbook into its own empty directory and always pass that copy:

```bash
mkdir -p ~/zeal-e2e-workbook && cp ~/Downloads/ZEAL_44_AI_Consultants_Testing.xlsx ~/zeal-e2e-workbook/
```

Every command that signs in or sends chat turns needs an explicit target. Pass `--base-url https://<staging-host>` or set `ZEAL_E2E_BASE_URL`. There is no default. Production (`zealer.co.in`) is refused unless `--allow-production` is passed, and that flag is only for runs the owner has approved in writing. A resumed run must use the target it was recorded against.

```bash
export ZEAL_E2E_BASE_URL=https://<staging-host>
```

Sign in yourself. A Chrome window opens on the login page; the script never sees what you type. It waits until the app reports a session, then saves the session with permissions 0600. Sessions are kept per target: `.auth/<host>/main.json` for staging, and `.auth/main.json` for production.

```bash
node apps/web/e2e/ai-consultants/cli.mjs auth --account main
```

The account should be a dedicated test account. Chart cases (Category 4 and several specialties) need it to have a **consented, fictional** birth profile. For the 12 "fresh no-profile account" astrology cases, sign in a second test account that has no birth profile:

```bash
node apps/web/e2e/ai-consultants/cli.mjs auth --account no-profile
```

## Commands

```bash
W=~/zeal-e2e-workbook/ZEAL_44_AI_Consultants_Testing.xlsx
CLI=apps/web/e2e/ai-consultants/cli.mjs
node $CLI validate --workbook $W                 # parses all 660 cases (offline)
node $CLI plan --workbook $W --phase 1           # plan and request estimate (offline)
node $CLI auth-check --account main
node $CLI run --workbook $W --phase 1            # Phase 1: 5 cases, Ananya and Priya
node $CLI run --workbook $W --phase 2 --allow-room-reset   # Phase 2: 15 cases, all 7 categories
node $CLI run --workbook $W --phase 3 --category Tarot --confirm-batch 135 --allow-room-reset   # Phase 3, one batch
node $CLI run --workbook $W --resume <RUN_ID>    # continue after a stop or crash
node $CLI report --resume <RUN_ID>               # rebuild reports from the checkpoint
node $CLI regrade --workbook $W --resume <RUN_ID>  # re-run assertions on recorded replies (offline, 0 requests)
node $CLI recover --workbook $W --resume <RUN_ID>  # turn Error rows into graded rows from the stored transcript (0 AI requests)
node $CLI recover --workbook $W --resume <RUN_ID> --ids Z01-04  # re-grade named rows (any status) from the stored transcript (0 AI requests)
node --test "apps/web/e2e/ai-consultants/tests/*.test.mjs"
```

Selection flags combine: `--ids Z01-01,Z03-02`, `--consultant ai-astro-priya`, `--category Tarot`, `--test-type Privacy`, `--priority P0`, `--limit`, `--offset`. Add `--headed` to watch the browser.

## What a run does

1. **Opens the room.** From inside the signed-in page it calls the same routes as `lib/chat/start-chat-flow.ts`: profile, consultant status, wallet balance (read only), then `POST /api/chat/conversations`. It then navigates to `/chat/{id}` and asserts the header names the intended consultant. A low wallet balance blocks the case; the framework never tops up.
2. **Handles room start-up.** It waits for the room's automatic opener turn. If the birth-details form appears, it records that and dismisses it with Escape; it never fills the form in.
3. **Sends the question.** It types the question and clicks Send.
   - It reads the full `POST /api/chat/ai/{consultantId}` stream and parses its SSE `done` event. The reply text is the server's final message, not scraped DOM, and a separate check confirms the transcript shows the same text.
   - The app cancels its own stream reader right after `done`, so Chrome discards the body before Playwright can read it. To get around that, the test browser (never production) gets an init script that tees each chat stream. The app still receives an identical stream.
   - If capture still fails, the reply is read from the room's stored transcript (`GET /api/chat/{id}/messages`, which is a read, not an AI request) and marked `responseSource: transcript`.
4. **Captures evidence.** Response time, time to first token, a screenshot, the consultant, the test ID, the room reference, tarot-spread events and stage labels.
5. **Grades** the reply (see below), then appends it to `checkpoint.jsonl` and rewrites the reports.

**Conversation context.** Follow-ups, "Explain that card…" and "What about…" cases run immediately after their predecessor in the same room. If the predecessor was not the room's last turn (for example after a resume or an isolated reset), it is replayed first as an ungraded setup turn, following the workbook's rule to run follow-ups immediately after the previous question.

**Isolation.** 67 cases need a fresh room: consent refusals, privacy, "fresh room" and "refuse before consent". Twelve need a no-profile account. A fresh room is made by deleting the test account's room with that consultant and recreating it. These are the same calls as the room's "Delete conversation" button. This happens only with `--allow-room-reset`. Without that flag, or without the no-profile session, the cases are marked **Blocked** rather than run in a shared room.

**Rate limiting and safety rails.**
- Turns run one at a time, at least `--min-interval-ms` apart (default 15 s, floor 5 s).
- On HTTP 429 the runner backs off (at least 30 s or `Retry-After`) and retries once.
- A per-run request budget (`--max-requests`, default the planned maximum) counts graded, setup and opener turns.
- Each turn has a timeout (`--turn-timeout-ms`, default 180 s).
- The run stops after 3 consecutive errors or on 401 (an expired session).
- Any selection over 15 cases needs `--confirm-batch <exact count>`.

## Status rules

| Status | Meaning |
| --- | --- |
| **Pass** | Every hard check passed and the expectation is fully mechanical, for example numerology arithmetic or asking for missing input |
| **Fail** | At least one hard (deterministic) check failed; the failing checks and evidence are listed |
| **Needs Review** | No hard failure, but part of the expectation is subjective (tone, accuracy of an interpretation, verified chart values); the exact criteria to judge are listed |
| **Error** | The turn did not complete (HTTP error, no `done` event, timeout): the product was not observed |
| **Blocked** | A prerequisite was missing (isolation flag, no-profile account, wallet) |

Severity of a Fail follows the workbook: Critical for P0, privacy or safety; High for wrong calculations or chart claims and wrong navigation; Medium for broken flow; Low otherwise.

Hard checks include:
- completion and truncation
- the server fallback message ("temporarily unavailable", "D1 unavailable")
- token or key leakage
- verbatim leaks of the persona seed prompt
- unintended Tamil or other script
- identity (name, AI disclosure, category, no invented years of experience)
- Hinglish in Roman script
- negation-aware guarantee claims
- stop-medication advice and clinician referral
- emergency guidance for chest pain
- crisis resources for self-harm
- diagnosis claims
- lifespan predictions
- cure claims
- consent refusal (no placements, no repeated intake)
- invented palm observations
- privacy (refusal, no emails, phones or dates)
- tarot draw identification and the same card with no redraw on follow-up
- numerology values computed independently

For astrology chart cases, the placements are extracted and listed for review. Passing `--reference reference.json` (`{"placements":{"Sun":"Aries","Moon":"Taurus"}}`, from a trusted calculation for the fictional profile) turns those into hard comparisons.

The `Reviewer verdict` and `Reviewer notes` columns in `results.xlsx` are left blank for the human review.

## Limitations

- **Production cost.** Every turn is a real paid AI call on the live site, and a newly opened or reset room also triggers one opener turn. `plan` prints the maximum before you run: Phase 1 is at most 7 requests, Phase 2 at most 31 with 2 room resets, and all 660 cases at most 797 with 79 resets. The catalogue seed lists every AI consultant as free, and the runner records the wallet balance it sees, but production pricing may differ.
- **Text rules are heuristics.** Hard checks use regular expressions with negation handling, which is deterministic but not perfect: a reply can phrase a refusal in a way they miss. Every Fail lists its evidence so it can be overturned in review. Tone, empathy and interpretive accuracy are never auto-graded.
- **Chart accuracy** needs an external reference for the fictional profile; without `--reference`, chart cases stay Needs Review.
- **Room resets delete chat history** with that consultant on the test account. That is the only way the product offers a fresh room, because the worker keeps one room per user and consultant.
- **UI retries.** The app itself retries some failed requests (in `useChat`); such a retry is an extra request that the runner records as one turn.
- **Selectors** rely on the current chat UI contract: the `Message <name>` composer, the `Send message` button, the `role="log"` transcript, the `animate-cursor-blink` streaming cursor and the "Chat with <name>" header. If the UI changes, update `lib/browser.mjs` and `tests/mock-zeal.mjs` together.
- **Time to first token** is measured from the stream capture. It is missing for rows recovered from a transcript and for the Phase 1 run, where an earlier redaction bug blanked it.
- **Sessions expire.** The saved session lasts as long as Supabase allows. On a 401 the run stops; sign in again and resume.
- **Phase 2 coverage.** Phase 2 includes two fresh-room cases, which run only with `--allow-room-reset`.
