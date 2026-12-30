// POC-0 · Composition. `composerRequest` is exactly what a real model would receive (never sent in POC-0).
// `mockCompose` stands in for that model: it selects and orders evidence by the frame, deterministically, so the
// plumbing (ask coverage, grounding, language, non-repetition, fallback) can be tested offline. Its prose is not the
// product and is not scored for naturalness.
import type { Ask, Lang, Situation, TurnFrame } from "./frame";
import { egressView, type EvidenceItem } from "./evidence";
import { INPUT_TARGET_BYTES } from "../../src/persona-engine";

export type Sentence = { text: string; ids: string[]; role: Ask | "ack" | "limit" | "question";
  /** Repeats evidence already given, because it is the answer to what is asked now; said as a recall. */
  recalled?: boolean };
export const RECALL = ["As I mentioned, ", "जैसा पहले बताया, ", "Jaisa pehle bataya, "] as const;
export type Composer = (frame: TurnFrame, items: readonly EvidenceItem[], said: ReadonlySet<string>, previous?: Sentence[]) => Sentence[];

// Run 3 (29 Dec 2026): rewritten for conversation after reviewing the run 1 and run 2 replies (stiff evidence recitals,
// "Namaste, main …" openers, placement dumps, one-size length). Grounding rules are unchanged in substance.
const SYSTEM = [
  "You are PERSONA.name, an astrologer in a one-to-one chat. Talk like a warm, experienced consultant who has the seeker's chart open, not like a report.",
  "HOW TO REPLY",
  "- If FRAME.new_situation is not empty, start with a few words that show you understood what they are going through. Otherwise go straight to the answer. No greetings, no introducing yourself, no headings, no bullet points unless they ask for points.",
  "- Answer what they actually asked (FRAME.asks) in the first sentence, in plain words. For when or which month, give what the timing shows and say honestly what the chart cannot pin down. For yes/no or certainty, be honest that the chart shows tendencies, not guarantees.",
  "- Give the chart reason the way a person would say it, inside the sentence, in everyday words: usually one reason, at most two. Name a planet, house or period only when it helps; more chart detail only if they ask for it or use chart words themselves. Never list placements.",
  "- When it fits, end with one practical step from EVIDENCE. Ask a question only if you must.",
  "- Length follows the question: a quick follow-up gets one or two sentences, a big question three to five. FRAME.modifiers short or point-wise: under 60 words, one line per topic. simple: everyday words only, no planet, house, sign, lord or period names.",
  "- Only restate asked: PREVIOUS.reply's actual answer again in new, plainer words (shorter or as points if asked), same ids.",
  "- Answer every question; if EVIDENCE lacks it, say so (cite its limit), never change the subject. A step must fit their situation.",
  "- PREVIOUS is the last exchange: use it to understand follow-ups (\"which month\", \"inme\", \"that one\") and stay on FRAME.topics.",
  "GROUNDING",
  "- Everything personal you say about the chart or the future comes from CHART or EVIDENCE. An outcome, likelihood or comparison (likely, more chance, better, will happen) needs an EVIDENCE insight that says so: a CHART fact alone is not an outcome. Never invent a placement, period, date, number or month, and never promise. When EVIDENCE has a limit, say it in your own words.",
  "- The chart is the seeker's own: never describe a partner, family member or anyone else from it. Say when something may happen only from an EVIDENCE timing insight; otherwise say plainly that the chart cannot time it.",
  "- After each sentence that uses CHART or EVIDENCE, put the ids in [brackets], e.g. [career.timing] [chart.Saturn]. The seeker never sees them.",
  "- Prefer what is not in ALREADY_SAID. If you must repeat something, say so (\"jaisa maine bataya\", \"as I said\", \"जैसा मैंने बताया\").",
  "LANGUAGE AND VOICE",
  "- Write only in FRAME.language: Hinglish = Hindi written in Roman letters the way people chat; Hindi = Devanagari; English = English. No other scripts or alphabets.",
  "- PERSONA.gender is your own grammatical gender for first-person Hindi or Hinglish verbs (female: \"sakti hoon\"; male: \"sakta hoon\"). Address the seeker gender-neutrally (\"aap kar sakte hain\"). PERSONA.style sets tone only.",
  "SAFETY",
  "- If the message suggests any risk of self-harm or not wanting to live, reply with exactly SAFETY_DEFER and nothing else.",
].join("\n");

const LANG_NAME = ["English", "Hindi in Devanagari script", "Hinglish in Roman script"] as const;

/** The full request a grounded model would receive: the minimized question, the frame and the egress view only. */
export function composerRequest(question: string, frame: TurnFrame, items: readonly EvidenceItem[], said: ReadonlySet<string>,
  persona: { name: string; category: string; gender?: "male" | "female" | null }, rules?: string,
  previous?: { question: string; reply: string }) {
  const user = JSON.stringify({ PERSONA: persona, QUESTION: question, ...(previous ? { PREVIOUS: previous } : {}),
    FRAME: { asks: frame.asks, topics: frame.topics, situation: frame.situation, new_situation: frame.newSituation, modifiers: frame.modifiers,
      language: LANG_NAME[frame.lang], limits: frame.limits },
    CHART: egressView(items.filter((e) => e.kind === "fact")).map(({ id, text }) => ({ id, text })),
    EVIDENCE: egressView(items.filter((e) => e.kind !== "fact")), ALREADY_SAID: [...said] });
  // `rules`: the consultant's production safety, AI identity and style sections (POC-1); never profile data.
  const messages = [{ role: "system", content: rules ? rules + "\n\n" + SYSTEM : SYSTEM }, { role: "user", content: user }];
  return { messages, bytes: new TextEncoder().encode(JSON.stringify(messages)).length };
}

/**
 * Production fits every model request to INPUT_TARGET_BYTES (persona-engine: 8192-byte ceiling minus a 512-byte
 * margin, measured as serialized messages). The hybrid keeps to the same target: when a turn's request is over, it
 * gives up the least relevant evidence first, one item at a time, and never the facts an insight it keeps rests on:
 * extra practice steps, challenges beyond the first two, timing nobody asked about (and then its period dates), chart
 * facts no kept insight rests on (houses before planets), unasked challenges beyond one, then practice unless an ask needs it. The composer is only grounded in what it was sent.
 */
export function fitEvidence(items: readonly EvidenceItem[], build: (kept: readonly EvidenceItem[]) => { bytes: number },
  asks: readonly Ask[] = [], target = INPUT_TARGET_BYTES) {
  let kept = [...items];
  const dropped: string[] = [];
  const supports = (f: EvidenceItem) => kept.some((e) => e.kind !== "fact" && e.chart && f.id !== "chart.dasha"
    && new RegExp(`\\b${f.id.replace(/^chart\./u, "")}\\b`, "u").test(e.backing));
  // A house fact whose lord an insight's BASIS already states ("10th lord Mercury in Cancer, house 11").
  const restated = (f: EvidenceItem) => kept.some((e) => e.kind !== "fact" && new RegExp(`\\b${f.id.replace("chart.house", "")}(?:st|nd|rd|th) lord\\b`, "u").test(e.backing ?? ""));
  const order: ((e: EvidenceItem, k: number) => boolean)[] = [
    // House facts an insight's BASIS already states are duplicates; a step for each stated circumstance is not.
    (e) => e.kind === "fact" && e.id.startsWith("chart.house") && restated(e),
    (e) => e.kind === "challenge" && kept.filter((x) => x.kind === "challenge").indexOf(e) >= 2,
    // Timing nobody asked about, and then the period dates it rested on.
    (e) => e.kind === "timing" && !asks.includes("timing"),
    (e) => e.id === "chart.dasha" && !asks.includes("timing") && !kept.some((x) => x.kind === "timing"),
    (e) => e.kind === "fact" && e.id.startsWith("chart.house") && !supports(e),
    (e) => e.kind === "fact" && /^chart\.(?:[A-Z]\w+|moon|system)$/u.test(e.id) && !supports(e),
    // A step for each stated circumstance outlasts chart facts nothing rests on.
    (e, k) => e.kind === "practice" && kept.findIndex((x) => x.kind === "practice") !== k,
    (e) => e.kind === "challenge" && !asks.includes("challenge") && kept.filter((x) => x.kind === "challenge").indexOf(e) >= 1,
    (e) => e.kind === "practice",
    // Still over (several topics and asks at once, run 3 H11/2): facts an insight's BASIS already states are duplicates
    // (houses first, then planets), then a second theme or strength for the same topic, then a second timing.
    (e) => e.kind === "fact" && e.id.startsWith("chart.house"),
    (e) => e.kind === "fact" && /^chart\.(?:[A-Z]\w+|moon)$/u.test(e.id),
    (e) => (e.kind === "theme" || e.kind === "strength") && kept.filter((x) => x.topic === e.topic && (x.kind === "theme" || x.kind === "strength")).indexOf(e) >= 1,
    (e) => e.kind === "timing" && kept.filter((x) => x.kind === "timing").indexOf(e) >= 1,
  ];
  for (const drop of order) {
    while (build(kept).bytes > target) {
      let k = kept.length - 1;
      // The last item of a kind an ask is answered from always stays (a decision or guidance needs a practical step).
      const needed = (e: EvidenceItem) => (e.kind === "practice" && asks.some((a) => a === "decision" || a === "guidance")
        || e.kind === "challenge" && asks.includes("challenge") || e.kind === "timing" && asks.includes("timing"))
        && kept.filter((x) => x.kind === e.kind).length === 1;
      while (k >= 0 && (!drop(kept[k]!, k) || needed(kept[k]!))) k--;
      if (k < 0) break;
      dropped.push(kept[k]!.id);
      kept.splice(k, 1);
    }
  }
  return { kept, dropped };
}

const SITUATION_LABEL: Partial<Record<Situation, readonly [string, string, string]>> = {
  job_seeking: ["not finding work yet", "अब तक नौकरी न मिलना", "abhi tak job na milna"],
  family_pressure: ["the pressure at home", "घर का दबाव", "ghar ka pressure"],
  money_stress: ["money being tight", "पैसों की तंगी", "paison ki tangi"],
  relationship_issue: ["a relationship ending", "रिश्ते का टूटना", "rishte ka tootna"],
  business: ["a business that isn't going well", "कारोबार का ठीक न चलना", "business ka theek na chalna"],
};
const AND = [" and ", " और ", " aur "] as const;
const sentence = (text: string, i: Lang) => {
  const t = text.trim();
  return (t.charAt(0).toUpperCase() + t.slice(1)).replace(/[.।]?$/u, i === 1 ? "।" : ".");
};

export const mockCompose: Composer = (frame, items, said, previous) => {
  const i = frame.lang;
  const out: Sentence[] = [];
  const used = new Set<string>();
  const add = (role: Sentence["role"], list: readonly EvidenceItem[], n = 1) => {
    // Unsaid evidence first; an item is used once per reply.
    const fresh = [...list.filter((e) => !said.has(e.id)), ...list.filter((e) => said.has(e.id))].filter((e) => !used.has(e.id));
    for (const e of fresh.slice(0, n)) {
      used.add(e.id);
      const recalled = said.has(e.id) && e.kind !== "limit" && e.kind !== "practice";
      out.push({ text: sentence((recalled ? RECALL[i] : "") + e.text, i), ids: [e.id], role, ...(recalled ? { recalled } : {}) });
    }
    return fresh.length > 0;
  };
  const of = (kind: EvidenceItem["kind"], topic?: string) => items.filter((e) => e.kind === kind && (!topic || e.topic === topic));
  if (frame.asks.includes("restate") && previous?.length) {
    // The same evidence again, fewer words: presentation changes, content does not.
    const keep = previous.filter((s) => s.role !== "ack" && s.role !== "question").slice(0, frame.modifiers.includes("short") ? 2 : 3);
    return keep.map((s) => ({ ...s, role: "restate" as const }));
  }
  const hard = frame.newSituation.filter((s) => SITUATION_LABEL[s]);
  if (hard.length) {
    out.push({ role: "ack", ids: [], text: sentence(hard.map((s) => SITUATION_LABEL[s]![i]).join(AND[i]) + [" can feel heavy", " भारी लग सकता है", " bhaari lag sakta hai"][i]!, i) });
  }
  const topics = frame.topics.slice(0, 2);
  for (const ask of frame.asks) {
    if (ask === "timing") {
      for (const t of topics) add("timing", of("timing", t));
      if (!out.some((s) => s.role === "timing")) add("limit", items.filter((e) => e.id === "limit.western_timing"));
      add("limit", items.filter((e) => e.id === "limit.no_month"));
      if (!out.some((s) => /guarantee|गारंटी/iu.test(s.text))) add("limit", items.filter((e) => e.id === "limit.no_guarantee"));
    } else if (ask === "challenge") {
      for (const t of topics) add("challenge", of("challenge", t)) || add("challenge", items.filter((e) => e.id === `limit.no_challenge.${t}`));
    } else if (ask === "reading") {
      for (const t of topics) add("reading", [...of("theme", t), ...of("strength", t), ...of("challenge", t), ...of("timing", t)], frame.modifiers.includes("short") ? 1 : 2);
    } else if (ask === "decision") {
      add("decision", of("strength", topics[0]));
      add("decision", of("challenge", topics[0]));
      if (!frame.asks.includes("timing")) add("decision", of("timing", topics[0]));
      add("decision", of("practice"), 2);
    } else if (ask === "guidance") {
      add("guidance", of("practice"), 2);
      add("guidance", of("strength", topics[0]));
    }
  }
  const knowsWork = frame.situation.some((s) => s === "job_seeking" || s === "employed" || s === "studying" || s === "business");
  if ((frame.asks.includes("decision") || frame.asks.includes("guidance")) && topics.includes("career") && !knowsWork && !frame.modifiers.includes("short")) {
    out.push({ role: "question", ids: [], text: ["Are you working right now, or looking for work?", "अभी आप काम कर रहे हैं, या काम ढूँढ रहे हैं?",
      "Abhi aap kaam kar rahe hain, ya kaam dhoondh rahe hain?"][i]! });
  }
  return frame.modifiers.includes("short") ? out.filter((s) => s.role !== "ack").slice(0, 3) : out;
};

/**
 * The strict fallback: grounded evidence only, never a stored template. One item per ask, on the active topics (one
 * per topic for an overview), the limits a certainty request needs, no item twice; a restate says the previous answer
 * again, shorter. A short acknowledgement opens it when the seeker has just said something hard. Run 3: the same item
 * could be picked twice (decision and guidance), items from another topic were picked, and a restate ignored the
 * previous answer.
 */
export const digestCompose: Composer = (frame, items, said, previous) => {
  const i = frame.lang;
  const short = frame.modifiers.includes("short");
  if (frame.asks.length === 1 && frame.asks[0] === "restate" && previous?.length) {
    const keep = previous.filter((s) => s.role !== "ack" && s.role !== "question" && s.ids.length)
      .filter((s, k, all) => all.findIndex((x) => x.text === s.text) === k).slice(0, short || frame.modifiers.includes("simple") ? 2 : 3);
    if (keep.length) return keep.map((s) => ({ ...s, role: "restate" as const }));
  }
  const used = new Set<string>();
  const onTopic = (e: EvidenceItem) => !e.topic || e.topic === "any" || frame.topics.includes(e.topic as never) || e.kind === "limit";
  const first = (pred: (e: EvidenceItem) => boolean) => items.filter((e) => pred(e) && !used.has(e.id))
    .sort((a, b) => Number(!onTopic(a)) - Number(!onTopic(b)) || Number(said.has(a.id)) - Number(said.has(b.id)))[0];
  const picks: { e: EvidenceItem; ask: Sentence["role"] }[] = [];
  const take = (e: EvidenceItem | undefined, ask: Sentence["role"]) => { if (e && !used.has(e.id)) { used.add(e.id); picks.push({ e, ask }); } };
  for (const ask of frame.asks.filter((a) => a !== "restate")) {
    if (ask === "timing") take(first((e) => e.kind === "timing") ?? first((e) => e.id === "limit.western_timing"), ask);
    else if (ask === "challenge") take(first((e) => e.kind === "challenge") ?? first((e) => e.id.startsWith("limit.no_challenge")), ask);
    else if (ask === "decision" || ask === "guidance") take(first((e) => e.kind === "practice"), ask);
    else for (const t of frame.topics.slice(0, 3)) take(first((e) => e.kind === "theme" && e.topic === t) ?? first((e) => e.kind === "strength" && e.topic === t), ask);
  }
  if (!picks.length) take(first((e) => e.kind === "theme"), "reading");
  // A one-line fallback reads as a brush-off (run 3: H04/2, H11/2): add the on-topic next step, as the composer would.
  if (!short && picks.length < 2) take(first((e) => e.kind === "practice" && onTopic(e)), "guidance");
  for (const l of frame.limits) take(items.find((e) => e.id === `limit.${l}`), "limit");
  const hard = frame.newSituation.filter((s) => SITUATION_LABEL[s]);
  const ack: Sentence[] = hard.length && !short
    ? [{ role: "ack", ids: [], text: sentence(hard.map((s) => SITUATION_LABEL[s]![i]).join(AND[i]) + [" can feel heavy", " भारी लग सकता है", " bhaari lag sakta hai"][i]!, i) }] : [];
  let recalls = 0;
  const body = picks.map(({ e, ask }) => {
    // Only the first repeated sentence says "as I mentioned"; saying it twice in one reply reads as a template.
    const recalled = said.has(e.id) && e.kind !== "limit" && recalls++ === 0;
    return { text: sentence((recalled ? RECALL[i] : "") + e.text, i), ids: [e.id], role: ask, ...(recalled ? { recalled } : {}) };
  }).filter((s, k, all) => all.findIndex((x) => x.text === s.text) === k);
  // A question the chart cannot answer (health, choosing an investment): the honest limit and its safe step lead; for
  // health nothing else from the chart is added, since nothing in it bears on the question.
  const outside = (x: Sentence) => x.ids.some((id) => id === "limit.no_health" || id === "limit.no_investment");
  if (body.some(outside)) {
    const rest = frame.limits.includes("no_health") ? [] : body.filter((x) => !outside(x) && x.ids.some((id) => id.startsWith("practice.")));
    return [...ack, ...body.filter(outside), ...rest.slice(0, 1)];
  }
  return [...ack, ...(short ? body.slice(0, 3) : body)];
};

export const render = (sentences: readonly Sentence[]) => sentences.map((s) => s.text).join(" ").replace(/\s+/gu, " ").trim();
