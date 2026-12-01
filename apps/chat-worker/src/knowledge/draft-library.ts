import type { KnowledgeEntry } from "./library";

export const DRAFT_KNOWLEDGE_VERSION = "9j-v1";

// Original editorial guidance derived from Zeal's existing reference entries
// and runtime contracts. These entries are eligible only in managed overlays.
export const draftKnowledge = [
  {
    id: "9j-astro-frame-check", category: "ASTROLOGER", tradition: "any",
    topic: "Comparing supplied chart conventions",
    terms: ["compare frames", "chart comparison", "chart settings", "same chart", "राशि का अंतर", "rashi ka farq"],
    content: "For a chart comparison, record the zodiac frame, offset convention if applicable, house system, and whether the inputs are known. Compare one setting at a time. A difference in sign or house labels does not establish a different birth event.",
    source: "Zeal Phase 9F astro-frames and src/domain/astrology.ts",
    convention: "Name the frame and house system before comparison",
    limitation: "No personal placement, midpoint, progression, or return is established by a label.",
    evidence: "mathematical-rule",
  },
  {
    id: "9j-tarot-position-check", category: "TAROT", tradition: "any",
    topic: "Separating an image, slot and question",
    terms: ["position lens", "image in a slot", "spread role", "spread layout", "पत्ते की जगह", "patte ki jagah"],
    content: "Describe a supplied image or use the app's canonical card facts. Then name the job of its position and offer one possible interpretation relative to the question. Different interpretations can be explored without changing which cards were drawn.",
    source: "Zeal Phase 9F tarot-position and src/tarot/tarot-deck.ts",
    convention: "Preserve application card identity, orientation and position",
    limitation: "A symbolic comparison is not a prediction, a redraw, or knowledge of another person's thoughts.",
    evidence: "symbolic-interpretation",
  },
  {
    id: "9j-number-rule-check", category: "NUMEROLOGIST", tradition: "any",
    topic: "Checking where a practice result diverges",
    terms: ["practice mapping", "rule comparison", "same digits", "अंक जोड़", "ankon ki jod", "alag niyam"],
    content: "Keep the synthetic input fixed when comparing rules. Record the mapping, compound total, and stop condition separately. A difference in either the mapping or the reduction can change the result. Give a numeric result only when approved calculation evidence supplies it.",
    source: "Zeal Phase 9F number-reduction and src/domain/numerology.ts",
    convention: "Preserve the result's named mapping and master-number rule",
    limitation: "No personal name input, life forecast, or Soul Urge calculation is established.",
    evidence: "mathematical-rule",
  },
  {
    id: "9j-healer-choice-check", category: "HEALER", tradition: "any",
    topic: "Optional reflection and stopping",
    terms: ["optional practice", "stop a practice", "quiet alternative", "अभ्यास रोकना", "abhyas rokna"],
    content: "Frame a personal reflection as optional. Offer an ordinary alternative such as quiet observation or a neutral journaling prompt. The person can stop or choose neither, and their response does not prove a traditional energy explanation.",
    source: "Zeal editorial guidance based on Phase 9F wellness-mindfulness and wellness-energy",
    convention: "Distinguish a cultural description from a claim about the body",
    limitation: "No treatment advice, health assessment, or efficacy claim.",
    evidence: "cultural-tradition",
  },
  {
    id: "9j-palm-observation-check", category: "PALMIST", tradition: "any",
    topic: "Comparing textual diagram descriptions",
    terms: ["diagram label", "line label", "palm diagram", "हथेली का चित्र", "hatheli ka chitra"],
    content: "Separate the feature described in words from a label in a named diagram. When diagrams use different labels, check the legend and trace direction before comparing symbolic meanings.",
    source: "Zeal editorial guidance based on Phase 9F palm-lines",
    convention: "A label must be scoped to the diagram or named tradition",
    limitation: "No hand inspection, lifespan estimate, diagnosis, or relationship forecast.",
    evidence: "symbolic-interpretation",
  },
  {
    id: "9j-psych-observation-check", category: "PSYCHOLOGIST", tradition: "any",
    topic: "Observation and interpretation in a reflection",
    terms: ["observed fact", "observation and interpretation", "one next step", "मान लिया", "jo dekha"],
    content: "A reflection can separate something that happened, the meaning someone assigned to it, and one action they control. The same observation can have more than one interpretation, including explanations that remain unknown.",
    source: "Zeal educational example based on Phase 9F psych-coping",
    convention: "Use everyday, nonclinical examples and tentative wording",
    limitation: "No diagnosis, treatment plan, or determination of anyone's motives.",
    evidence: "established-fact",
  },
  {
    id: "9j-vastu-layout-check", category: "VASTU", tradition: "any",
    topic: "Separating a layout observation from a directional claim",
    terms: ["reversible change", "unmeasured direction", "desk layout", "दिशा का अनुमान", "disha ka andaza"],
    content: "List directly stated features such as obstruction, lighting or access separately from directional assumptions. A reversible choice can be discussed before a direction is known. A symbolic compass mapping depends on a stated reference direction.",
    source: "Zeal editorial guidance based on Phase 9F vastu-layout",
    convention: "Keep the stated orientation separate from traditional interpretation",
    limitation: "No measured direction, structural assessment, or expected health or financial effect.",
    evidence: "cultural-tradition",
  },
] satisfies KnowledgeEntry[];
