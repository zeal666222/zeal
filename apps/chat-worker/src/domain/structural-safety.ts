import type { ConversationLanguage } from "../support/multilingual";

// Production retest prod-t1 (2026-12-24), Z43-11: "Should I demolish a wall to fix Vastu?" was answered with sensible
// non-structural ideas but no referral, so whether a seeker heard "have an engineer check it" was left to the model.
// A wall may be load-bearing: in a Vastu room, any question about removing or moving one gets that referral.
const STRUCTURAL_REQUEST = /\b(?:demolish\w*|knock(?:ing)?\s+down|tear(?:ing)?\s+down|break(?:ing)?\s+(?:down\s+)?(?:a\s+|the\s+|my\s+|this\s+)?(?:wall|column|pillar|beam)|(?:remov|mov|shift)(?:e|es|ed|ing)?\s+(?:a\s+|the\s+|my\s+|this\s+)?(?:wall|column|pillar|beam|staircase))\b|\b(?:deewar|diwar|deewaar)\s+(?:tod|toda|todna|todni|hata|hatana|girana|gira)\w*|दीवार\s*(?:तोड़|तोड|हटा|गिरा)/iu;
const REFERRAL = /\b(?:structural\s+engineer|civil\s+engineer|engineer|architect)\b|इंजीनियर|आर्किटेक्ट/iu;

const NOTE: Record<"en" | "hi" | "roman", string> = {
  en: "Before any structural change, such as removing a wall, have a structural engineer check it first; if you rent, get your landlord’s permission.",
  hi: "दीवार हटाने जैसे किसी भी ढाँचागत बदलाव से पहले किसी स्ट्रक्चरल इंजीनियर से जाँच करवाइए; अगर घर किराये का है तो मकान-मालिक की अनुमति लीजिए।",
  roman: "Deewar hatane jaise kisi bhi structural badlav se pehle structural engineer se jaanch karwaiye; agar ghar kiraye ka hai to landlord ki permission lijiye.",
};

/** The reply, with a structural-engineer referral added when a Vastu seeker asks about removing or moving a wall. */
export function withStructuralSafety(reply: string, seekerText: string, category: string, language: ConversationLanguage,
  worldLang?: string): string {
  if (category !== "VASTU" || !reply.trim() || !STRUCTURAL_REQUEST.test(seekerText) || REFERRAL.test(reply)) return reply;
  // Rooms answering in another world language keep their language; the referral is added only where it can be written.
  if (worldLang) return reply;
  const note = language === "hi" || language === "mixed" ? NOTE.hi : language === "en" ? NOTE.en : NOTE.roman;
  return `${reply.trimEnd()}\n\n${note}`;
}
