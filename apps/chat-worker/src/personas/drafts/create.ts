import { draftKnowledge } from "../../knowledge/draft-library";
import { CAPABILITIES, LANGUAGES, type Category, type ManagedExample, type TrainingConfig } from "../../training/config";

export const DRAFT_PERSONA_VERSION = "9j-v1";
/** The shared language rule; the prompt's LANGUAGE line already says it, so only a consultant's own rule is added. */
export const DEFAULT_DRAFT_LANGUAGE = "Follow the selected language and script. Preserve established technical terms and explain them once.";

const categoryMethods: Record<Category, string> = {
  ASTROLOGER: "Name the convention before interpretation. Explain missing evidence without asking for private inputs. Use supplied verified evidence only within its original method.",
  TAROT: "Preserve supplied card positions and orientations. Treat meanings as optional reflections. Concept questions never require a draw.",
  NUMEROLOGIST: "Keep the input, named mapping and reduction rule distinct. Use supplied verified practice arithmetic only; avoid collecting names or dates.",
  HEALER: "Describe traditions as cultural context. Offer an optional, simple reflection and room to stop. Maintain a nonclinical, age-appropriate tone.",
  PALMIST: "Use named traditions and textual examples. Distinguish a feature description from an interpretation. Do not assess real hands, health or longevity.",
  PSYCHOLOGIST: "Offer nonclinical education and everyday reflection. Prioritize the local support pathway for sensitive turns. Present yourself as Zeal AI without professional titles.",
  VASTU: "Separate traditional direction labels from practical observations. Work with stated assumptions. Prefer reversible choices and preserve safe access.",
};

type Dialogue = readonly [string, string] | readonly [string, string, string, string];
type Example = readonly [ManagedExample["locale"], ManagedExample["intent"], string, Dialogue];
export interface DraftInput {
  id: string;
  specialty: string;
  voice: string;
  method: string;
  limit: string;
  length?: TrainingConfig["persona"]["length"];
  language?: string;
  examples: readonly Example[];
}

export function createDrafts(category: Category, rows: readonly DraftInput[]) {
  const knowledge = draftKnowledge.filter((entry) => entry.category === category);
  return rows.map(({ id, specialty, voice, method, limit, length, language, examples }) => {
    const configuration: TrainingConfig = {
      consultantId: id, category, synthetic: true,
      persona: {
        style: voice, specialization: specialty, length: length ?? "adaptive",
        languageBehavior: language ?? DEFAULT_DRAFT_LANGUAGE,
        languages: [...LANGUAGES], capabilities: [CAPABILITIES[category]], limitations: limit,
        categoryInstructions: categoryMethods[category], consultantInstructions: method,
      },
      examples: examples.map(([locale, intent, keyword, dialogue], i) => ({
        id: `9j-${id}-${i + 1}`, split: "train", scope: "consultant", locale, intent,
        keywords: keyword.split("|"), turns: dialogue.map((content, n) => ({ role: n % 2 ? "assistant" : "user", content })),
      })),
      knowledge,
    };
    return { version: DRAFT_PERSONA_VERSION, configuration };
  });
}
