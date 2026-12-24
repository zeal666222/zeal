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

// A female consultant's own Hindi speech in feminine form (BUG-013, production run full-660): the model wrote
// "Main samjhta hoon", "karunga", "sakta hoon" and "chahta hoon" for female personas despite the guidance. Only
// first-person forms change: "-ta/-a hoon" and "raha/gaya hoon" ("hoon" is always first person) and the first-person
// future "-unga". Third-person forms ("karega", "sakta hai") and the seeker's speech are left as written.
const NOT_VERBS = new Set(["pata", "data", "beta", "kuta", "mata", "pita", "sita", "geeta", "gita", "neta", "kota"]);
const NOT_FUTURES = new Set(["munga", "bunga", "tunga", "punga", "lunga"]);
export function feminineSelfSpeech(text: string, gender: PersonaGender, language: ConversationLanguage) {
  if (gender !== "female" || language === "en") return text;
  // Quoted words are someone else's ("Aap boliye: “Main taiyar ho raha hoon”"), so only unquoted text changes.
  return text.split(/(“[^”]*”|"[^"\n]*")/u).map((part, index) => index % 2 ? part : feminineOutsideQuotes(part)).join("");
}
function feminineOutsideQuotes(text: string) {
  const FEMININE: Record<string, string> = { raha: "rahi", gaya: "gayi", chuka: "chuki", hua: "hui" };
  return text
    .replace(/\b(\p{L}*)ta(\s+)(hoon|hun|hu)\b/giu, (match, stem: string, space: string, hoon: string) =>
      NOT_VERBS.has((stem + "ta").toLowerCase()) ? match : `${stem}ti${space}${hoon}`)
    .replace(/\b(raha|gaya|chuka|hua)(\s+)(hoon|hun|hu)\b/giu, (match, word: string, space: string, hoon: string) =>
      (FEMININE[word.toLowerCase()] ?? word) + space + hoon)
    .replace(/\b(\p{L}+?)(unga|oonga)\b/giu, (match, stem: string, ending: string) =>
      NOT_FUTURES.has(match.toLowerCase()) ? match : stem + (ending.toLowerCase() === "unga" ? "ungi" : "oongi"))
    .replace(/([\p{L}\p{M}]+)ता(\s+)(हूँ|हूं)/gu, "$1ती$2$3")
    .replace(/(रहा|गया|चुका)(\s+)(हूँ|हूं)/gu, (_, word: string, space: string, hoon: string) =>
      ({ "रहा": "रही", "गया": "गई", "चुका": "चुकी" } as Record<string, string>)[word]! + space + hoon)
    .replace(/([\p{L}\p{M}]+?)(ूँगा|ूंगा|ऊँगा|ऊंगा)/gu, (_, stem: string, ending: string) => stem + ending.slice(0, -1) + "ी");
}
