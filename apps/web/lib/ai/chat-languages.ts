// POLICY-1 (approved 2026-12-24): every Zeal AI consultant replies in Hinglish on request.
// The catalogue's `languages` column keeps each consultant's own languages (the chat engines use it to pick a default
// reply language), so the platform language is added only where the catalogue is shown to seekers.
export const PLATFORM_AI_LANGUAGE = "Hinglish";
export const PLATFORM_AI_LANGUAGE_NOTE = "Every Zeal AI consultant also replies in Hinglish on request.";

/** The languages to advertise for an AI consultant: its catalogue languages, then Hinglish if not already listed. */
export function advertisedAiLanguages(languages: readonly string[] | null | undefined): string[] {
  const own = (languages ?? []).map((language) => language.trim()).filter(Boolean);
  const listed = own.length ? own : ["English"];
  return listed.some((language) => language.toLowerCase() === PLATFORM_AI_LANGUAGE.toLowerCase())
    ? listed
    : [...listed, PLATFORM_AI_LANGUAGE];
}
