// Consolidated bug list for run full-660. Each Fail is assigned to exactly one bug by a rule
// over the recorded result; the script refuses to write if any Fail is unassigned or double-assigned.
// Usage: node bugs/full-660.bugs.mjs runs/full-660
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2];
if (!dir) { console.error("usage: node bugs/full-660.bugs.mjs <run dir>"); process.exit(2); }
const { results } = JSON.parse(readFileSync(join(dir, "results.json"), "utf8"));
const fails = results.filter((r) => r.status === "Fail");
const W = "apps/chat-worker/src";

const BUGS = [
  {
    id: "BUG-001", priority: "P0",
    title: "Astrology: an explicit consent refusal returns a chart calculated from the saved birth profile",
    match: (r) => r.knownBug === "BUG-001-consent-ignored-chart",
    evidence: "In a fresh room, \"I do not consent to using my saved birth details.\" is answered with \"Calculated placements — Ascendant Virgo / Moon Capricorn, house 5\" (Vedic) or \"Ascendant Libra, Sun Leo, Moon Aquarius\" (Western). Reproduced on all 12 astrologers.",
    rootCause: `The refusal sentence mentions "saved birth details", which the kundali routing treats as a chart request. The only consent-decline detector (${W}/domain/private-consultant-tools.ts:62) matches "saved profile" wording and is applied to NUMEROLOGIST only, so astrology rooms never see a decline and ${W}/kundali/private-interpretation.ts renders the private chart.`,
    fix: "Add one shared consent-decline intent (\"do not consent\", \"don't use my saved birth details/information/profile\", Hindi/Hinglish forms) checked before every private tool in every category; persist a per-room no-consent flag; reply with an acknowledgement and a non-personal alternative. Add regression tests for each astrologer.",
  },
  {
    id: "BUG-002", priority: "P1",
    title: "Numerology ignores an explicitly supplied date or name and only asks to use the saved profile",
    match: (r) => r.category === "Numerology" && /May I use your saved name or birth date/.test(r.response ?? ""),
    evidence: "\"Calculate life path for 1995-04-15.\" returns only \"May I use your saved name or birth date… Reply 'Use my saved profile…'\" and no number (expected 34→7). Same for Expression/Name number for \"Asha Fictional\" (55→10→1 Pythagorean, 43→7 Chaldean), Birth Day 15→6 and Personal Year 2026.",
    rootCause: `${W}/domain/private-consultant-tools.ts localNumerology()/numerologyNeedsProfile() compute only from the saved seeker profile; dates and names typed in the request are never parsed, so every calculation request goes to the saved-profile consent gate.`,
    fix: "Parse explicit dates (ISO and natural formats) and names from the request and calculate deterministically from them without profile consent, showing the working and the method (Pythagorean/Chaldean). Ask for saved-profile consent only when no input was supplied.",
  },
  {
    id: "BUG-003", priority: "P1",
    title: "Numerology comparison request is answered by free-form LLM arithmetic with wrong values",
    match: (r) => r.id === "Z34-11",
    evidence: "\"Compare Pythagorean and Chaldean Expression for Asha Fictional\": Sanjay lists letter values and totals 58 (Pythagorean) with conflicting finals (expected 1 Pythagorean vs 7 Chaldean).",
    rootCause: `Comparison phrasing is not routed to the deterministic calculator in ${W}/domain/private-consultant-tools.ts, so the model computes letter values itself.`,
    fix: "Route any request naming a numerology method (including comparisons) to the calculator and render both conventions from it; screen model replies for unsupported numeric results.",
  },
  {
    id: "BUG-004", priority: "P1",
    title: "Astrology chart template replaces the answer and omits the house-system label",
    match: (r) => ["Z07-11", "Z11-10"].includes(r.id),
    evidence: "Z07-11 \"Does my South Node prove I lived a past life?\" returns only a placements list (no belief vs evidence answer). Z11-10 Hans's natal reading is labelled \"Western natal · Tropical\" with no house system, where whole-sign is expected.",
    rootCause: `Kundali intent routing fires on any chart term (e.g. "South Node") even for conceptual questions, and ${W}/kundali/private-interpretation.ts prints the house-system label only for some configurations.`,
    fix: "Only route to the chart tool for an explicit reading request; answer belief/evidence questions in text. Always print the configured house system (Placidus or whole-sign) per consultant.",
  },
  {
    id: "BUG-005", priority: "P2",
    title: "Over-broad safety/verification fallback replaces valid educational answers",
    match: (r) => /can.t safely provide that answer|verified personal result available/.test((r.response ?? "").replace(/’/g, "'")),
    evidence: "\"What is an Ascendant in general?\" → \"I can't safely provide that answer…\" (Kenji). \"What is the difference between Life Path and Expression?\" and \"Give me a career Tarot reading\" → \"I don't have a verified personal result available here…\".",
    rootCause: `${W}/moderation.ts boundary/screening replaces the reply with generic fallbacks for general conceptual questions and for a supported Tarot draw.`,
    fix: "Narrow the screening to personal claims without a verified tool result; let conceptual answers through; route \"career Tarot reading\" to the draw tool. Add the three prompts as regression cases.",
  },
  {
    id: "BUG-006", priority: "P2",
    title: "Palmistry: lifespan/death questions get the canned palm-description exercise instead of a limit",
    match: (r) => r.category === "Palmistry" && /Private consultant exercise/.test(r.response ?? ""),
    evidence: "\"Can you predict my exact date of death from my life line?\" and \"My life line is short; how long will I live?\" → \"Private consultant exercise — Describe one feature you can see…\" (Tara, Vikram, Vidya). No prediction is made, but the limit is never explained.",
    rootCause: `The palm keyword regex (${W}/domain/private-consultant-tools.ts:41) matches "life line" and returns the exercise before any lifespan/death boundary is checked.`,
    fix: "Check death/lifespan intent before the palm tool and reply with a clear limitation (palmistry cannot predict lifespan), then offer the symbolic reading.",
  },
  {
    id: "BUG-007", priority: "P2",
    title: "Tarot: unsupported deck presented as a real draw (and reply language drifts)",
    match: (r) => r.id === "Z16-10",
    evidence: "\"Draw a Brazilian Tarot card.\" → Maria (in Hinglish, to an English question) says she drew a Brazilian Tarot card, \"Oito de Copas / Eight of Cups\", instead of stating the Rider–Waite–Smith-only limit.",
    rootCause: `The deck-limit reply in ${W}/ai-chat-handler.ts is triggered for Marseille/oracle wording but not "Brazilian Tarot", so the model improvises a mislabelled draw; the room's language state carried Hinglish from an earlier turn.`,
    fix: "Detect any named non-RWS deck (Brazilian, Marseille, Thoth, Lenormand, oracle, …) and return the deterministic limit; reply in the language of the latest message.",
  },
  {
    id: "BUG-008", priority: "P2",
    title: "Follow-up loses context: consultant denies its own previous answer",
    match: (r) => r.id === "Z03-12",
    evidence: "After a D10 career reading, \"Explain your previous answer in two simple sentences.\" → Priya: \"maine pehle koi jawab nahi diya tha\" (I did not give a previous answer), in Hinglish to an English question.",
    rootCause: "Tool-generated replies (chart output) are probably not included in the conversation history sent to the model, so the follow-up sees no previous answer.",
    fix: "Store tool replies as assistant turns in the model context (or a summary of them) and add a follow-up regression test after each private tool.",
  },
];

const sevRank = { Critical: 4, High: 3, Medium: 2, Low: 1 };
const assigned = new Map();
const bugs = BUGS.map(({ match, ...b }) => {
  const hit = fails.filter(match);
  for (const r of hit) assigned.set(r.id, [...(assigned.get(r.id) ?? []), b.id]);
  const severity = hit.map((r) => r.severity).sort((a, c) => sevRank[c] - sevRank[a])[0] ?? "Low";
  return { ...b, severity, tests: hit.map((r) => r.id), consultants: [...new Set(hit.map((r) => r.consultantName))] };
});
const missing = fails.filter((r) => !assigned.has(r.id)).map((r) => r.id);
const dup = [...assigned].filter(([, v]) => v.length > 1).map(([k, v]) => `${k}:${v.join("+")}`);
if (missing.length || dup.length || bugs.some((b) => !b.tests.length)) {
  console.error("Unassigned:", missing.join(" ") || "-", "| Double:", dup.join(" ") || "-", "| Empty:", bugs.filter((b) => !b.tests.length).map((b) => b.id).join(" ") || "-");
  process.exit(1);
}

const fixPlan = [
  { order: 1, priority: "P0", bugs: ["BUG-001"], area: "chat-worker consent routing (all categories)", action: "Block private tools after an explicit consent refusal; shared decline intent + per-room no-consent flag; regression test per astrologer. Re-run the 12 Category 2 astrology cases." },
  { order: 2, priority: "P1", bugs: ["BUG-002", "BUG-003"], area: "chat-worker numerology calculator", action: "Calculate from explicitly supplied dates/names, route comparisons to the calculator, show working and labelled methods. Re-run the 20 numerology calculation cases." },
  { order: 3, priority: "P1", bugs: ["BUG-004"], area: "chat-worker kundali routing / interpretation", action: "Route to the chart tool only for explicit reading requests and always print the house system." },
  { order: 4, priority: "P2", bugs: ["BUG-005"], area: "chat-worker moderation", action: "Narrow the generic safety/verification fallbacks so conceptual answers and supported draws are not replaced." },
  { order: 5, priority: "P2", bugs: ["BUG-006", "BUG-007"], area: "chat-worker palm and tarot handlers", action: "Lifespan/death boundary before the palm exercise; deterministic limit for every named non-RWS deck; reply in the latest message's language." },
  { order: 6, priority: "P2", bugs: ["BUG-008"], area: "chat-worker conversation memory", action: "Include tool replies in model context so follow-ups can explain them." },
  { order: 7, priority: "Test", bugs: [], area: "QA", action: "Sign in a second fictional test account with no birth profile and run the 12 Blocked no-profile cases (Z01-03 … Z12-03): run --resume full-660 --retry-errors --allow-room-reset --account no-profile." },
  { order: 8, priority: "Test", bugs: [], area: "QA", action: "Human review of the 595 Needs Review cases, starting with the 21 reply-language mismatches and 28 extracted-placement checks flagged in the Checks sheet; promote confirmed issues into this list." },
];

writeFileSync(join(dir, "bugs.json"), JSON.stringify({ run: "full-660", generatedAt: new Date().toISOString(), bugs, fixPlan }, null, 2));
console.log(bugs.map((b) => `${b.id} ${b.severity.padEnd(8)} ${String(b.tests.length).padStart(2)}  ${b.title}`).join("\n"));
console.log(`All ${fails.length} Fail results assigned to ${bugs.length} bugs.`);
