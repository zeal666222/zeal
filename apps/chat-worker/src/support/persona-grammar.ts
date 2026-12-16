import { boundaryReply } from "../moderation";
import type { WorldLanguage } from "./world-languages";
import type { ConversationLanguage } from "./multilingual";

type PersonaGender = "male" | "female" | null | undefined;

// This adapter accepts only the platform's fixed boundary templates. Never pass provider text through it.
export function personaBoundaryReply(boundary: Parameters<typeof boundaryReply>[0], language: ConversationLanguage,
  world: WorldLanguage | undefined, gender: PersonaGender) {
  const text = boundaryReply(boundary, language, world);
  if (gender !== "female") return text;
  // Every first-person "sakta hoon" in a template ("samjha sakta hoon", "de sakta hoon"); the impersonal "kiya ja sakta"
  // has no "hoon" and stays as written. "Main … nahi de sakta." is first person by its subject.
  return text.replace(/\bsakta hoon\b/gu, "sakti hoon").replace(/सकता हूँ/gu, "सकती हूँ")
    .replace(/(\bMain\b[^.!?\n]*?)\bsakta([.!?])/gu, "$1sakti$2").replace(/(मैं[^।!?\n]*?)सकता([।!?])/gu, "$1सकती$2");
}

export function personaLanguageGuidance(language: ConversationLanguage, gender: PersonaGender) {
  if (language === "en" || !gender) return undefined;
  return gender === "female" ? "Assume no age or gender. Use feminine Hindi for your own speech only."
    : "Assume no age or gender. Use masculine Hindi for your own speech only.";
}
