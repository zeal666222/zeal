import { boundaryReply } from "../moderation";
import type { WorldLanguage } from "./world-languages";
import type { ConversationLanguage } from "./multilingual";

type PersonaGender = "male" | "female" | null | undefined;

// This adapter accepts only the platform's fixed boundary templates. Never pass provider text through it.
export function personaBoundaryReply(boundary: Parameters<typeof boundaryReply>[0], language: ConversationLanguage,
  world: WorldLanguage | undefined, gender: PersonaGender) {
  const text = boundaryReply(boundary, language, world);
  if (gender !== "female") return text;
  return text.replace(/\b(de|kar) sakta hoon\b/gu, "$1 sakti hoon")
    .replace(/(दे|कर) सकता हूँ/gu, "$1 सकती हूँ");
}

export function personaLanguageGuidance(language: ConversationLanguage, gender: PersonaGender) {
  if (language === "en" || !gender) return undefined;
  return gender === "female" ? "Assume no age or gender. Use feminine Hindi for your own speech only."
    : "Assume no age or gender. Use masculine Hindi for your own speech only.";
}
