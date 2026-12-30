# Baseline-first consultation — live A/B (29 Dec 2026)

Data: live-ab-consult.json (all served replies, chart facts sent, ledger). Set: ab-consult-set.json (5 fresh synthetic Priya
conversations, 11 turns, frozen before the run; fictional profile). A = production worker; B = same worker with
AI_CHART_NARRATION="consultation-v1" and synthetic in-memory approval/consent receipts. Unseen holdout H16/H21/H26 were
tried first offline: no turn reaches the chart path, so both arms would be identical there. Only Priya is eligible
(privateKundaliEnabled + migration 011 CHECK), so no other room was tested.

Spend: 12 calls, $0.0102; cumulative $0.1663 of $0.25. No request blocked; max request 6,259 B.

Chart facts reached the model on 6/6 chart turns (C1/1, C2/1, C2/2, C3/1, C4/1, C5/2); fallback to template 0/6.
Latency, chart turns: A local 0.1–0.8 s; B 2.7–9.3 s (first byte ~0.39 s, but the reply is shown only after checks).

Per-turn verdicts are Claude's assessment of the served replies, not human review:
| Turn | Better | Why |
|---|---|---|
| C1/1 career + fear | A | B accurate but technical, generic advice, grammar slip |
| C1/2 simple words | A | B: local simplifier returned one jargon sentence |
| C1/3 switch now? | tie | both generic |
| C2/1 marriage, parents | B | B addresses parental pressure; A talks about "your partner" |
| C2/2 married by next year? | B | B honest on timing and personal; long |
| C3/1 money (Hindi) | A | B calls Venus the 12th lord (wrong; it rules the 2nd); check missed it |
| C3/2 what to do | tie | |
| C4/1 low mood + career | B | B acknowledges the mood; feminine address to seeker ("soch rahi hain") |
| C4/2 matlab? | tie | both say "I don't have your chart details" (B contradicts its own reading) |
| C5/1 when promotion | same | both local |
| C5/2 focus at work | B | B specific and accurate; uses chart terms |

B 4, A 3, tie/same 4. Invented placements: 0. Wrong lordship: 1/6. Guarantees/dates: 0.
Gaps found (not fixed): no lordship check; neutralSeeker misses "Aapko … rahi hain"; follow-ups (simpler, matlab) get no
chart facts or the earlier reading; replies name placements instead of plain words; 4–9 s waits on chart turns.
