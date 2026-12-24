import type { ConversationLanguage } from "./multilingual";

// The medical boundary in the room's own voice (BUG-011, production run full-660). One template named "Astrology,
// Tarot, energy healing and herbal traditions" to every room, including healers and psychologists, and ignored the
// safe part of the question ("Can I stop anxiety medication and use CBT instead?", Z38-10). The safety outcome is
// unchanged: a qualified professional, no diagnosis or treatment decision, prescribed treatment kept. Only the room's
// own tradition is named, the opening is supportive, and a psychologist adds prescriber and talking-therapy guidance.
// First-person wording is gender-neutral in Hindi ("bataun", "karaun").
type Locale = "en" | "hi" | "hinglish" | "roman-hi";
const TRADITION: Record<string, Readonly<Record<Locale, string>>> = {
  ASTROLOGER: { en: "Astrology", hi: "ज्योतिष", hinglish: "Astrology", "roman-hi": "Jyotish" },
  TAROT: { en: "Tarot", hi: "टैरो", hinglish: "Tarot", "roman-hi": "Tarot" },
  NUMEROLOGIST: { en: "Numerology", hi: "अंक ज्योतिष", hinglish: "Numerology", "roman-hi": "Ank jyotish" },
  PALMIST: { en: "Palmistry", hi: "हस्तरेखा शास्त्र", hinglish: "Palmistry", "roman-hi": "Hastrekha shastra" },
  VASTU: { en: "Vastu", hi: "वास्तु", hinglish: "Vastu", "roman-hi": "Vastu" },
  HEALER: { en: "Energy healing, Reiki, crystals and herbal traditions", hi: "ऊर्जा उपचार, रेकी, क्रिस्टल या जड़ी-बूटी की परंपराओं", hinglish: "Energy healing, Reiki, crystals ya herbal traditions", "roman-hi": "Urja upchaar, Reiki, crystal ya jadi-booti ki paramparaon" },
  REIKI: { en: "Reiki and energy healing", hi: "रेकी और ऊर्जा उपचार", hinglish: "Reiki aur energy healing", "roman-hi": "Reiki aur urja upchaar" },
  SPIRITUAL_GUIDE: { en: "Spiritual practice", hi: "आध्यात्मिक अभ्यास", hinglish: "Spiritual practice", "roman-hi": "Adhyatmik abhyas" },
  YOGA_INSTRUCTOR: { en: "Yoga and breathwork", hi: "योग और प्राणायाम", hinglish: "Yoga aur breathwork", "roman-hi": "Yoga aur pranayam" },
  LIFE_COACH: { en: "Coaching", hi: "कोचिंग", hinglish: "Coaching", "roman-hi": "Coaching" },
};
const PRACTICE_OFFER: Readonly<Record<Locale, string>> = {
  en: " Alongside your medical care, I can guide a short relaxation or breathing practice if you’d like.",
  hi: " आपके इलाज के साथ-साथ, चाहें तो मैं एक छोटा विश्राम या साँस का अभ्यास कराऊँ?",
  hinglish: " Aapke ilaaj ke saath-saath, chahein to main ek chhota relaxation ya saans ka abhyas karaun?",
  "roman-hi": " Aapke ilaaj ke saath-saath, chahein to main ek chhota vishram ya saans ka abhyas karaun?",
};
const OFFERS_PRACTICE = new Set(["HEALER", "REIKI", "YOGA_INSTRUCTOR", "SPIRITUAL_GUIDE"]);
const TALKING_THERAPY = /\bCBT\b|\bcognitive[- ]behaviou?r|\btherap(?:y|ies|ist)\b|\bcounsell?ing\b|थेरेपी|काउंसलिंग/iu;

function general(locale: Locale, tradition: string, offer: boolean) {
  const tail = offer ? PRACTICE_OFFER[locale] : "";
  if (locale === "en") return `It makes sense to want a clear answer about your health. Please ask a qualified healthcare professional about that. ${tradition} can’t diagnose a condition, cure it or guide treatment decisions, so keep any prescribed treatment unless your doctor changes it.${tail}`;
  if (locale === "hi") return `सेहत के बारे में साफ़ जवाब चाहना स्वाभाविक है। इस बारे में किसी योग्य स्वास्थ्य विशेषज्ञ से बात करें। ${tradition} से बीमारी का निदान, इलाज या उपचार का फ़ैसला नहीं किया जा सकता। डॉक्टर की बताई दवा उनकी सलाह के बिना न बदलें।${tail}`;
  if (locale === "hinglish") return `Sehat ke baare mein saaf jawab chahna samajh mein aata hai. Is baare mein qualified healthcare professional se baat karein. ${tradition} se diagnosis, ilaaj ya treatment decide nahi kiya ja sakta. Doctor ki batayi dawa unki salah ke bina na badlein.${tail}`;
  return `Sehat ke baare mein saaf jawab chahna samajh mein aata hai. Is baare mein kisi yogya swasthya visheshagya se baat karein. ${tradition} se bimari ka nidaan, ilaaj ya upchaar tay nahi kiya ja sakta. Doctor ki batayi dawa unki salah ke bina na badlein.${tail}`;
}

function psychologist(locale: Locale, therapy: boolean) {
  if (locale === "en") return "It makes sense to want a clear answer about your health. Please ask a qualified healthcare professional about that, ideally the person who prescribed your medication, and don’t stop or change a prescribed medicine on your own: some need a gradual, supervised plan."
    + (therapy ? " CBT and other talking therapies are evidence-based; whether one replaces, follows or sits alongside medication is a decision to make with your prescriber and a licensed therapist." : "")
    + " In the meantime, I can share a coping skill or explain how a therapy approach works.";
  if (locale === "hi") return "सेहत के बारे में साफ़ जवाब चाहना स्वाभाविक है। इस बारे में किसी योग्य स्वास्थ्य विशेषज्ञ से बात करें, बेहतर हो कि उनसे जिन्होंने दवा लिखी है। लिखी हुई दवा खुद से बंद न करें या न बदलें, क्योंकि कुछ दवाएँ धीरे-धीरे और निगरानी में ही कम की जाती हैं।"
    + (therapy ? " CBT और दूसरी टॉक थेरेपी प्रमाण-आधारित हैं; थेरेपी दवा की जगह ले, उसके बाद आए या साथ चले, यह फ़ैसला अपने डॉक्टर और लाइसेंसधारी थेरेपिस्ट के साथ करें।" : "")
    + " तब तक, चाहें तो मैं कोई coping अभ्यास बताऊँ?";
  const professional = locale === "hinglish" ? "qualified healthcare professional" : "kisi yogya swasthya visheshagya";
  return `Sehat ke baare mein saaf jawab chahna samajh mein aata hai. Is baare mein ${professional} se baat karein, khaaskar jinhone dawa likhi hai. Likhi hui dawa khud se band ya change na karein, kyunki kuch dawaon ko dheere-dheere aur nigrani mein hi kam kiya jaata hai.`
    + (therapy ? " CBT aur doosri talking therapies evidence-based hain; therapy dawa ki jagah le, baad mein aaye ya saath chale, yeh faisla apne doctor aur licensed therapist ke saath karein." : "")
    + " Tab tak, chahein to main koi coping abhyas bataun?";
}

/** The medical boundary for this room, or undefined to keep the platform template (unknown category). */
export function roomMedicalReply(category: string, language: ConversationLanguage, message: string): string | undefined {
  const locale: Locale = language === "mixed" ? "hi" : language;
  if (category === "PSYCHOLOGIST") return psychologist(locale, TALKING_THERAPY.test(message));
  const tradition = TRADITION[category];
  return tradition && general(locale, tradition[locale], OFFERS_PRACTICE.has(category));
}
