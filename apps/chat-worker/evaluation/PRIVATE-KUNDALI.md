# Priya private chart interpretation

Phase 2B supports interpretation of verified D1 and D9 results in the existing private Kundali room. The calculator uses sidereal Lahiri, whole-sign houses, mean lunar nodes and a validated IANA local birth instant. A local intent classifier selects the division, topic and up to two named planets. The room keeps only the typed intent for follow-ups. D1 remains the source of current authorized birth inputs.

An eligible request projects up to four verified facts within 1,200 UTF-8 bytes. The projection contains the selected division, a topic enum, the calculator version and convention, and random fact IDs. Placements contain only the required planet, sign and house. The degrees request adds in-sign degrees, minutes and seconds. A shared-house fact means that both selected planets have the same calculated sign and house. It does not assert a degree-based conjunction. Period forecasts and event dates are outside this workflow.

The model selects one or two fact IDs and returns the selected division. Any additional output fields, unknown or repeated IDs, malformed JSON, wrong division, refused response or timeout yields a local unavailable response. The Worker renders facts and curated traditional reflections from the selection. It verifies room ownership and current chart inputs before the mock call, after selection and before emission. Idempotent replays validate the stored revision digest and suppress stale interpretation. Private interpretation replies remain in the authenticated room history and are omitted from model history and the conversation preview.

## Offline configuration

The standard configuration leaves chart-derived model context disabled. The synthetic fixtures explicitly set all of these values.

| Variable | Required offline value |
|---|---|
| `ENVIRONMENT` | `development` |
| `AI_CHAT_PRIVATE_KUNDALI` | `priya-v1` |
| `AI_PROVIDER_MODE` | `mock` |
| `AI_CHART_INTERPRETATION_MODE` | `offline-v1` |
| `AI_CHART_INTERPRETATION_POLICY` | `synthetic-only-v1` |
| `AI_CHART_INTERPRETATION_APPROVED_MODEL` | `mock:zeal-local-mock-v1` |

The attempt guard accepts only the in-process mock and its exact model ID. A live binding, REST route, retry or fallback must pass the same guard before transport. A failed check ends the attempt chain. No live configuration value activates chart-derived egress in this release. Do not enable synthetic mode on a deployment holding real profiles.

Run the unit and Worker fixtures from the repository root with Node 24.

```sh
node --test --test-isolation=none apps/chat-worker/evaluation/{priya-private-kundali,priya-private-interpretation,domain-tools}.test.mjs
node apps/web/tests/priya-kundali.browser.mjs
```

The browser fixture launches Chrome through CDP, uses the real chat component, intercepts network requests, and supplies a fictional authenticated Worker room. It needs a host capable of starting Chrome.

## Live release prerequisites

- Obtain management and data-processing approval for an exact provider/model, permitted fact fields, retention, residency, purpose, costs and fallback behavior. Raw birth fields, user IDs and profile-signature material stay server-side.
- Introduce an explicit, revocable consent record for model interpretation distinct from consent to save birth facts. Pin the reviewed policy version, permitted chart divisions and destination on the server. Enforce the record per transport attempt, including retries and fallbacks, and before response delivery.
- Independently compare D9 against matched-convention reference charts, including ascendant, graha placements, houses, nodes and division boundaries. Current repository anchors check selected D1 longitudes, and local D9 tests check structure and mapping. Full independent D9 verification is a live release blocker.
- Review and explicitly add the live transport authorization branch in a separate change. Keep the existing private chart rendering and unavailable response available while consent or approval is absent.

## Phase 3 profile authority and rollout

D1 owns the canonical birth fields, primary concern and AI-sharing consent. A Supabase-only legacy profile is imported once using an insert-only D1 operation. After that, Supabase is an ordered projection for existing reads. A missing canonical row with an already-mirrored Supabase revision requires operator recovery rather than re-seeding from a potentially stale projection. Registration-only fields such as hometown and phone remain in Supabase.

Readers receive a monotonic profile revision. Profile writers supply that revision as `expectedRevision`. A stale draft gets HTTP 409 and a missing precondition gets 428. Omitted fields are preserved and explicit nulls clear fields. The same D1 write nulls the cached chart and records mirror work. The Worker sends a revision-only invalidation through the owner's existing AI room sockets after commit. The browser clears older charts, rejects late responses and reloads D1 on socket reconnect and tab focus. No chart, name, concern or birth field is in the invalidation event.

The existing Worker uses its configured Supabase service identity for the ordered mirror RPC. Failed revisions remain pending in D1. The scheduled Worker retries eligible rows every minute, up to 25 per tick. Supabase ignores duplicate or older revisions. A targeted guard prevents legacy writers from overwriting canonical birth fields, while existing RLS, reader grants and registration metadata writes remain in place.

Shared intake is enabled for astrology rooms. The user can authorize eligible consultants in the private editor or by supplying their own details in an active intake after the sharing notice. Pending state remains specific to user and room, captures the profile revision and expires after 30 minutes. A changed revision, revoked consent or third-party disclosure prevents a pending write. The Vedic D1/D9 tool is separately granted to Priya, Devika, Rohan and Swati. Legacy profile consent continues to support Priya's original private chart path. Cross-consultant use of existing details requires affirmative sharing. None of these permissions grant model egress.

For a reviewed rollout, apply the additive Supabase and D1 migrations before releasing the Worker and web changes. Verify service-role projection, the scheduled retry and the room WebSocket in the deployment environment. Existing authenticated profile editors must use the canonical web route and supply the revision. The browser latency check is a local Chrome benchmark over real Worker handlers and simulated WebSocket transport. Measure real regional p95 after a separately approved deployment.
