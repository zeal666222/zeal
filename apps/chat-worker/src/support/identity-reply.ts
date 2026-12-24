import type { ConversationLanguage } from "./multilingual";

// The local identity reply for rooms other than astrology (final QA, 2026-12-24): every non-astrology room answered
// "Are you an AI or a real person?" with "I can discuss astrology and related topics" — wrong for Tarot, numerology,
// palmistry, healing, psychology and Vastu rooms. The reply now names the consultant and the room's own subject, and
// says plainly that it is an AI, not a human or a licensed professional. Hindi wording follows the astrologer reply
// ("Zeal ki AI … guide hoon") and has no gendered verb.
const DOMAIN: Record<string, readonly [string, string, string]> = {
  TAROT: ["Tarot", "टैरो", "Tarot"],
  NUMEROLOGIST: ["numerology", "अंकशास्त्र", "numerology"],
  PALMIST: ["palmistry", "हस्तरेखा", "palmistry"],
  HEALER: ["energy healing and wellbeing practices", "ऊर्जा उपचार और वेलबीइंग", "energy healing aur wellbeing"],
  PSYCHOLOGIST: ["emotional wellbeing and coping skills", "भावनात्मक वेलबीइंग", "emotional wellbeing"],
  VASTU: ["Vastu and home layout", "वास्तु", "Vastu"],
  LIFE_COACH: ["life coaching", "लाइफ़ कोचिंग", "life coaching"],
  SPIRITUAL_GUIDE: ["spiritual practice", "आध्यात्मिक अभ्यास", "spiritual practice"],
  YOGA_INSTRUCTOR: ["yoga and breathwork", "योग", "yoga"],
};
const NOT_LICENSED: readonly [string, string, string] = [
  " I’m not a licensed psychologist or therapist, and I can’t diagnose or treat.",
  " मैं लाइसेंसधारी मनोवैज्ञानिक या थेरेपिस्ट नहीं हूँ, और यहाँ निदान या इलाज नहीं होता।",
  " Main licensed psychologist ya therapist nahi hoon, aur yahan diagnosis ya ilaaj nahi hota.",
];

/** The identity reply for a non-astrology room, or undefined to keep the existing reply. */
export function roomIdentityReply(name: string, category: string, language: ConversationLanguage): string | undefined {
  const domain = DOMAIN[category];
  if (!domain) return;
  const who = /^[\p{L}\p{M} .'-]{1,60}$/u.test(name) ? name : undefined;
  const licence = category === "PSYCHOLOGIST";
  if (language === "en") return `I'm ${who ? who + ", " : ""}a Zeal AI consultant for ${domain[0]}: an AI, not a human or a licensed professional.${licence ? NOT_LICENSED[0] : ""} I can talk with you about ${domain[0]} for reflection.`;
  if (language === "hi" || language === "mixed") return `मैं ${who ? who + ", " : ""}Zeal की AI ${domain[1]} गाइड हूँ: एक AI, इंसान या लाइसेंसधारी विशेषज्ञ नहीं।${licence ? NOT_LICENSED[1] : ""} आप मुझसे ${domain[1]} पर सोच-विचार के लिए बात कर सकते हैं।`;
  return `Main ${who ? who + ", " : ""}Zeal ki AI ${domain[2]} guide hoon: ek AI, insaan ya licensed professional nahi.${licence ? NOT_LICENSED[2] : ""} Aap mujhse ${domain[2]} par reflection ke liye baat kar sakte hain.`;
}
