# Activating AI_CHART_INTERPRETATION_MODE = "local-v1"

`local-v1` is implemented and tested but commented out in production `wrangler.toml`. Without it:
- "Analyse my kundali for career" only says the charts are ready, instead of giving the verified
  D10 + House 10 answer;
- D2/D3/D7/D10/D12, Panchang, Vimshottari periods and transits are unavailable;
- the Western natal tool is off for Ananya, Emma, Isabel, Kenji, Carlos, Hans and Fatima.

It is **deterministic and local**: chart answers come from the verified engine and templates. No
provider, model or credential changes, and no chart facts are sent to the model
(`AI_CHART_NARRATION` stays unset).

## Preflight (no network, no inference)
```
cd apps/chat-worker
node --test evaluation/production-workflows.test.mjs   # includes the "local-v1 activation preflight" test
npm test                                               # full regression
```
The preflight runs the real production `[vars]` plus `local-v1` and checks: grounded D10 career answer,
Western natal chart with method note for Hans, value-free chart state in the prompt, and no birth values
in any model call.

## Staging check
Run the Worker locally with `npx wrangler dev --config wrangler.local-mock.toml` (mock model, local D1, already sets `local-v1`) with a
fictional profile and walk through: Priya career kundali, Ananya natal chart, Hans natal chart,
Arjun D9, plus a KP sub-lord request (it must still be declined).

## Activate
Uncomment `AI_CHART_INTERPRETATION_MODE = "local-v1"` in `wrangler.toml`, get release approval, deploy the Worker.

## Rollback
Comment the line again and redeploy. Saved profiles and charts are unaffected.
