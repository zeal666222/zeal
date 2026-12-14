// ═══════════════════════════════════════════════════════════════════════════════
// Suggested follow-ups — 2-3 quick-reply chips shown after every AI reply
// ───────────────────────────────────────────────────────────────────────────────
// Same idea as ChatGPT/Claude's suggested replies, but tuned to the persona
// and to the shape of what the model just said. We never call the AI for
// these — that would double the cost. The templates are deterministic per
// (category, intent-tag found in the reply, locale).
//
// Client contract: on the `done` SSE event the payload now includes
//   suggestions: Array<{ label: string; prompt: string; icon?: string }>
// Chips render under the assistant bubble; clicking one calls send() with
// the `prompt` string as if the user had typed it.
// ═══════════════════════════════════════════════════════════════════════════════

import type { WorldLanguage } from "./world-languages";

export interface Suggestion {
  label: string;
  prompt: string;
  icon?: "sparkle" | "chart" | "heart" | "briefcase" | "moon" | "clock";
}

const BANK: Record<string, Record<"en" | "hi-en", Suggestion[]>> = {
  astrology: {
    "hi-en": [
      { label: "Career & D10", prompt: "Mere career ke liye D10 aur 10th house ka analysis batao.", icon: "briefcase" },
      { label: "Dasha & Nakshatra", prompt: "Meri current Mahadasha, Antardasha aur Nakshatra batao.", icon: "clock" },
      { label: "Love & D9", prompt: "D9 Navamsha se relationships aur marriage ke yog batao.", icon: "heart" },
    ],
    en: [
      { label: "Career & D10", prompt: "Analyze my career and 10th house using my D10 chart.", icon: "briefcase" },
      { label: "Dasha & Nakshatra", prompt: "What are my current Mahadasha, Antardasha, and Moon Nakshatra?", icon: "clock" },
      { label: "Love & D9", prompt: "Explain my relationship and marriage themes in D9 Navamsha.", icon: "heart" },
    ],
  },
  western: {
    "hi-en": [
      { label: "Sun, Moon & Rising", prompt: "Mere Western natal chart se Sun, Moon aur Rising sign batao.", icon: "sparkle" },
      { label: "Career & 10th house", prompt: "Mere natal chart mein career aur 10th house kya dikhata hai?", icon: "briefcase" },
      { label: "Current transits", prompt: "Aaj ke planetary transits mere chart par kya dikhate hain?", icon: "clock" },
    ],
    en: [
      { label: "Sun, Moon & Rising", prompt: "Tell me my Sun, Moon, and Rising signs from my natal chart.", icon: "sparkle" },
      { label: "Career & 10th house", prompt: "What does my natal chart show about my career and 10th house?", icon: "briefcase" },
      { label: "Current transits", prompt: "How are current planetary transits interacting with my natal chart?", icon: "clock" },
    ],
  },
  arabic: {
    "hi-en": [
      { label: "Lunar mansions", prompt: "Arabic astrology mein lunar mansions (manzil) kaise kaam karte hain?", icon: "moon" },
      { label: "Arabic lots", prompt: "Arabic lots (parts) ko zindagi ki disha samajhne ke liye kaise dekhte hain?", icon: "sparkle" },
      { label: "Electional timing", prompt: "Middle Eastern tradition mein electional timing ke kya siddhant hain?", icon: "clock" },
    ],
    en: [
      { label: "Lunar mansions", prompt: "How do lunar mansions (manzil) work in Arabic astrology?", icon: "moon" },
      { label: "Arabic lots", prompt: "How are Arabic lots (parts) interpreted for life direction?", icon: "sparkle" },
      { label: "Electional timing", prompt: "What principles guide electional timing in Middle Eastern astrology?", icon: "clock" },
    ],
  },
  latin: {
    "hi-en": [
      { label: "Eclipse cycles", prompt: "Solar aur lunar eclipse cycles ka symbolic matlab kaise samjha jata hai?", icon: "moon" },
      { label: "Venus themes", prompt: "Relationships ke liye Venus cycles ko kaise dekhte hain?", icon: "heart" },
      { label: "Tradition context", prompt: "Latin-American astrological tradition ki kya khaas baat hai?", icon: "sparkle" },
    ],
    en: [
      { label: "Eclipse cycles", prompt: "How do solar and lunar eclipse cycles frame symbolic themes?", icon: "moon" },
      { label: "Venus themes", prompt: "Explain how Venus cycles are interpreted for relationships.", icon: "heart" },
      { label: "Tradition context", prompt: "What distinguishes the Latin-American astrological tradition?", icon: "sparkle" },
    ],
  },
  cosmobiology: {
    "hi-en": [
      { label: "Midpoint axes", prompt: "Cosmobiology mein midpoint axes kaise kaam karte hain?", icon: "chart" },
      { label: "Uranian dials", prompt: "90-degree dials aur planetary pictures kaise padhe jaate hain?", icon: "sparkle" },
      { label: "Technical comparison", prompt: "Ebertin Cosmobiology aur standard aspect analysis mein kya difference hai?", icon: "clock" },
    ],
    en: [
      { label: "Midpoint axes", prompt: "How do midpoint structures work in Cosmobiology?", icon: "chart" },
      { label: "Uranian dials", prompt: "Explain how 90-degree dials and planetary pictures are read.", icon: "sparkle" },
      { label: "Technical comparison", prompt: "How does Ebertin Cosmobiology differ from standard aspect analysis?", icon: "clock" },
    ],
  },
  kp: {
    "hi-en": [
      { label: "KP cusps & sub-lords", prompt: "KP system mein cuspal sub-lords kaise kaam karte hain?", icon: "chart" },
      { label: "Nadi principles", prompt: "Nadi astrology planetary combinations ko kaise dekhti hai?", icon: "sparkle" },
      { label: "Time sensitivity", prompt: "Chhote birth-time farak se KP cusps par kya asar padta hai?", icon: "clock" },
    ],
    en: [
      { label: "KP cusps & sub-lords", prompt: "How does the KP system use cuspal sub-lords?", icon: "chart" },
      { label: "Nadi principles", prompt: "Explain how Nadi astrology approaches planetary combinations.", icon: "sparkle" },
      { label: "Time sensitivity", prompt: "Why does small birth-time uncertainty affect KP cusps?", icon: "clock" },
    ],
  },
  tarot: {
    "hi-en": [
      { label: "Card ka deeper matlab", prompt: "In cards ka sabse important message kya hai?", icon: "sparkle" },
      { label: "Timing batao", prompt: "Ye ghatnayen kab tak ho sakti hain?", icon: "clock" },
      { label: "Remedy", prompt: "Is spread ke liye koi simple upay batao.", icon: "moon" },
    ],
    en: [
      { label: "Deeper card meaning", prompt: "What is the single most important message across these cards?", icon: "sparkle" },
      { label: "Timing", prompt: "How soon could these events unfold?", icon: "clock" },
      { label: "Remedy", prompt: "Suggest a simple remedy for this spread.", icon: "moon" },
    ],
  },
  numerology: {
    "hi-en": [
      { label: "Life Path detail", prompt: "Mere Life Path number ka poora detail batao.", icon: "chart" },
      { label: "Lucky numbers", prompt: "Aane wale mahine ke lucky dates batao.", icon: "sparkle" },
      { label: "Naam change?", prompt: "Kya mera naam number-wise theek hai ya change karna chahiye?", icon: "moon" },
    ],
    en: [
      { label: "Life Path detail", prompt: "Give me the full meaning of my Life Path number.", icon: "chart" },
      { label: "Lucky numbers", prompt: "Which dates should I mark as lucky this month?", icon: "sparkle" },
      { label: "Name correction", prompt: "Does my name numerologically fit, or should I adjust the spelling?", icon: "moon" },
    ],
  },
  kundali: {
    "hi-en": [
      { label: "Dasha timeline", prompt: "Meri current dasha ka next phase kya hai?", icon: "clock" },
      { label: "Dosha remedy", prompt: "Koi dosha hai to uska upay batao.", icon: "moon" },
      { label: "Marriage yog", prompt: "Shaadi ka yog kab tak ban raha hai?", icon: "heart" },
    ],
    en: [
      { label: "Dasha timeline", prompt: "What is my next dasha phase and roughly when does it start?", icon: "clock" },
      { label: "Dosha remedy", prompt: "If there is any dosha, walk me through the remedy.", icon: "moon" },
      { label: "Marriage yoga", prompt: "When does my marriage yoga look strongest?", icon: "heart" },
    ],
  },
  horoscope: { "hi-en": [], en: [] },
  panchang: {
    "hi-en": [
      { label: "Shubh kaam aaj", prompt: "Aaj kaunse kaam karne chahiye aur kaunse avoid?", icon: "clock" },
      { label: "Vrat/tithi", prompt: "Aaj ka vrat aur tithi detail batao.", icon: "moon" },
    ],
    en: [
      { label: "Favourable tasks", prompt: "Which activities are favoured today and which to avoid?", icon: "clock" },
      { label: "Vrat & tithi", prompt: "Explain today's vrat and tithi significance.", icon: "moon" },
    ],
  },
  milan: {
    "hi-en": [
      { label: "Score improve kaise", prompt: "Milan score kaise behtar banayein, tips batao.", icon: "heart" },
      { label: "Mangal dosha", prompt: "Mangal dosha ka asar aur upay batao.", icon: "moon" },
    ],
    en: [
      { label: "Improve the score", prompt: "How do we improve our guna milan score?", icon: "heart" },
      { label: "Mangal dosha", prompt: "Explain the Mangal dosha impact and remedies.", icon: "moon" },
    ],
  },
  dream: {
    "hi-en": [
      { label: "Aur sapne", prompt: "Aise hi aur sapne ka matlab batao.", icon: "sparkle" },
      { label: "Recurring dream", prompt: "Jo baar-baar aata hai uska kya matlab?", icon: "moon" },
    ],
    en: [
      { label: "Recurring dreams", prompt: "What does a recurring version of this dream usually mean?", icon: "moon" },
      { label: "Action step", prompt: "What should I actually do differently tomorrow based on this?", icon: "sparkle" },
    ],
  },
  palmistry: {
    "hi-en": [
      { label: "Life line detail", prompt: "Meri life line ka detailed matlab batao.", icon: "chart" },
      { label: "Career lines", prompt: "Career lines se kya pata chalta hai?", icon: "briefcase" },
    ],
    en: [
      { label: "Life line detail", prompt: "Walk me through what my life line is telling.", icon: "chart" },
      { label: "Career lines", prompt: "What do my career lines say?", icon: "briefcase" },
    ],
  },
  therapy: {
    "hi-en": [
      { label: "Chhota next step", prompt: "Aaj ke liye ek chhota practical step batao.", icon: "sparkle" },
      { label: "Reflection prompt", prompt: "Mujhe journal ke liye ek sawaal do.", icon: "heart" },
    ],
    en: [
      { label: "One small step", prompt: "Give me one small, practical step for today.", icon: "sparkle" },
      { label: "Reflection prompt", prompt: "Ask me one journaling question to sit with.", icon: "heart" },
    ],
  },
  vastu: {
    "hi-en": [
      { label: "Room arrangement", prompt: "Mere room ka layout kaise behtar ho?", icon: "chart" },
      { label: "Direction check", prompt: "Kaunsi disha mujhe shubh hai?", icon: "moon" },
    ],
    en: [
      { label: "Room layout", prompt: "How should I rearrange my room for better flow?", icon: "chart" },
      { label: "Direction check", prompt: "Which facing is most auspicious for me?", icon: "moon" },
    ],
  },
  healer: {
    "hi-en": [
      { label: "Grounding exercise", prompt: "Mujhe 2-minute ka grounding aur breathing exercise batao.", icon: "sparkle" },
      { label: "Energy reset", prompt: "Aaj mann shaant karne ke liye ek simple mindfulness practice do.", icon: "moon" },
    ],
    en: [
      { label: "Grounding exercise", prompt: "Guide me through a 2-minute grounding and breathing exercise.", icon: "sparkle" },
      { label: "Energy reset", prompt: "Suggest a gentle mindfulness practice to calm my energy today.", icon: "moon" },
    ],
  },
};

// Generic set used when the persona category is unknown or empty.
const GENERIC: Record<"en" | "hi-en", Suggestion[]> = {
  "hi-en": [
    { label: "Aur detail", prompt: "Iska thoda aur detail mein matlab batao.", icon: "sparkle" },
    { label: "Simple remedy", prompt: "Koi asaan upay batao.", icon: "moon" },
    { label: "Next step", prompt: "Ab mujhe kya karna chahiye?", icon: "briefcase" },
  ],
  en: [
    { label: "More detail", prompt: "Could you go into more detail on that reading?", icon: "sparkle" },
    { label: "Simple remedy", prompt: "Suggest a simple remedy I can start today.", icon: "moon" },
    { label: "Next step", prompt: "What should I actually do next?", icon: "briefcase" },
  ],
};

function pickBucket(category: string | undefined): keyof typeof BANK {
  if (!category) return "astrology";
  const c = category.toLowerCase();
  if (c.includes("astrolog")) return "astrology";
  if (c.includes("tarot")) return "tarot";
  if (c.includes("numerolog")) return "numerology";
  if (c.includes("kundali") || c.includes("birth")) return "kundali";
  if (c.includes("horoscope") || c.includes("rashifal")) return "horoscope";
  if (c.includes("panchang") || c.includes("muhurat")) return "panchang";
  if (c.includes("milan") || c.includes("match")) return "milan";
  if (c.includes("dream") || c.includes("swapna")) return "dream";
  if (c.includes("palm") || c.includes("hast")) return "palmistry";
  if (c.includes("therap") || c.includes("counsel") || c.includes("psych")) return "therapy";
  if (c.includes("heal") || c.includes("reiki") || c.includes("chakra")) return "healer";
  if (c.includes("vastu")) return "vastu";
  return "astrology";
}

export function pickSuggestionLocale(text: string): "en" | "hi-en" {
  if (/[\u0900-\u097F]/.test(text)) return "hi-en";
  if (/\b(kya|kaise|kaisa|meri|mera|mujhe|aap|hai|nahi|karna|karo|kyu|kyon|bahut|zyada|thoda|kal|aaj)\b/i.test(text)) {
    return "hi-en";
  }
  return "en";
}

// If the assistant's reply mentioned a specific theme, promote matching
// suggestions to the front so they feel like an in-context offer, not a
// generic quick-reply.
function rerankByReplyText(items: Suggestion[], reply: string): Suggestion[] {
  const r = reply.toLowerCase();
  const boosts: Array<[RegExp, Suggestion["icon"]]> = [
    [/\b(career|job|business|noukri|karrier|kam)\b/i, "briefcase"],
    [/\b(love|marriage|relationship|pyar|shaadi|rishta)\b/i, "heart"],
    [/\b(dasha|dashas?|transit|kaal|time|year|month)\b/i, "clock"],
    [/\b(remedy|upay|donation|daan|puja|mantra)\b/i, "moon"],
    [/\b(dream|sapna|swapna)\b/i, "sparkle"],
  ];
  for (const [re, icon] of boosts) {
    if (re.test(r)) {
      const idx = items.findIndex((s) => s.icon === icon);
      if (idx > 0) items.unshift(...items.splice(idx, 1));
    }
  }
  return items;
}

export interface SuggestionOptions {
  isWestern?: boolean;
  isVedicChart?: boolean;
  consultantId?: string;
  specialties?: string[];
  lineage?: string | null;
  worldLang?: WorldLanguage;
  devanagari?: boolean;
  tarotFollowUp?: boolean;
  practicalFollowUp?: boolean;
}

const WORLD_SUGGESTIONS: Partial<Record<WorldLanguage, Suggestion[]>> = {
  Arabic: [
    { label: "منازل القمر", prompt: "كيف تعمل منازل القمر في علم التنجيم العربي؟", icon: "moon" },
    { label: "السهام الفلكية", prompt: "كيف تُفسَّر السهام الفلكية لفهم مسار الحياة؟", icon: "sparkle" },
    { label: "تأمل ووضوح", prompt: "ما هي المبادئ الأساسية للاختيارات الفلكية؟", icon: "clock" },
  ],
  Spanish: [
    { label: "Ciclos de eclipses", prompt: "¿Cómo se interpretan los ciclos de eclipses de forma simbólica?", icon: "moon" },
    { label: "Tema de Venus", prompt: "Explica el papel de Venus en la compatibilidad y las relaciones.", icon: "heart" },
    { label: "Tradición", prompt: "¿Qué distingue a esta tradición en la práctica actual?", icon: "sparkle" },
  ],
  Japanese: [
    { label: "基礎の考え方", prompt: "この伝統の基本的な見方をわかりやすく教えてください。", icon: "sparkle" },
    { label: "今のテーマ", prompt: "日常の判断にどう活かすとよいですか？", icon: "moon" },
  ],
  German: [
    { label: "Halbsummen", prompt: "Wie funktionieren Halbsummen in der Kosmobiologie?", icon: "chart" },
    { label: "Methodik", prompt: "Erkläre die Grundlagen dieser Methode Schritt für Schritt.", icon: "sparkle" },
  ],
  French: [
    { label: "Sens des cartes", prompt: "Quel est le message principal de cette approche ?", icon: "sparkle" },
    { label: "Prochaine étape", prompt: "Quelle réflexion pratique puis-je garder aujourd'hui ?", icon: "moon" },
  ],
  Mandarin: [
    { label: "核心视角", prompt: "请用通俗的话介绍这一传统的核心思路。", icon: "sparkle" },
    { label: "日常应用", prompt: "如何把这种视角应用到日常思考中？", icon: "moon" },
  ],
  Portuguese: [
    { label: "Significado prático", prompt: "Explique os princípios essenciais desta tradição.", icon: "sparkle" },
    { label: "Próximo passo", prompt: "Qual reflexão prática posso levar para o meu dia?", icon: "moon" },
  ],
  Italian: [
    { label: "Principi base", prompt: "Spiegami i principi essenziali di questa tradizione.", icon: "sparkle" },
    { label: "Riflessione", prompt: "Quale spunto pratico posso approfondire oggi?", icon: "moon" },
  ],
  Russian: [
    { label: "Основы подхода", prompt: "Объясните основные принципы этой традиции.", icon: "sparkle" },
    { label: "Следующий шаг", prompt: "На какой практический вопрос стоит обратить внимание сегодня?", icon: "moon" },
  ],
  Thai: [
    { label: "หลักการสำคัญ", prompt: "ช่วยอธิบายหลักการสำคัญของศาสตร์นี้ให้เข้าใจง่ายหน่อย", icon: "sparkle" },
    { label: "แนวทางปฏิบัติ", prompt: "มีแนวทางสะท้อนคิดที่นำไปใช้ได้จริงวันนี้ไหม?", icon: "moon" },
  ],
  Urdu: [
    { label: "بنیادی اصول", prompt: "اس روایت کے بنیادی اصول آسان الفاظ میں سمجھائیں۔", icon: "sparkle" },
    { label: "عملی رہنمائی", prompt: "آج کے لیے کوئی سادہ اور عملی غور و فکر کی بات بتائیں۔", icon: "moon" },
  ],
};

const CONTEXTUAL_SUGGESTIONS = {
  tarot: {
    en: { label: "Explore the card’s position", prompt: "What does the card’s position add to the interpretation of this spread?", icon: "sparkle" },
    hi: { label: "कार्ड की स्थिति", prompt: "इस स्प्रेड में कार्ड की स्थिति का क्या अर्थ है?", icon: "sparkle" },
    "hi-en": { label: "Card ki position", prompt: "Is spread mein card ki position ka kya matlab hai?", icon: "sparkle" },
  },
  practical: {
    en: { label: "Plan one small step", prompt: "Help me choose one small step I can try in this situation.", icon: "sparkle" },
    hi: { label: "एक छोटा कदम", prompt: "इस स्थिति में एक छोटा कदम चुनने में मदद करें।", icon: "sparkle" },
    "hi-en": { label: "Ek chhota step", prompt: "Is situation mein ek chhota step choose karne mein madad karein.", icon: "sparkle" },
  },
} satisfies Record<string, Record<string, Suggestion>>;

export function buildSuggestions(
  category: string | undefined,
  replyText: string,
  locale: "en" | "hi-en",
  options?: SuggestionOptions,
): Suggestion[] {
  if (options?.worldLang) {
    if (options.tarotFollowUp && options.worldLang === "French") {
      return [{ label: "Position de la carte", prompt: "Que change la position de la carte dans ce tirage ?", icon: "sparkle" }];
    }
    if (options.tarotFollowUp && options.worldLang === "Spanish") {
      return [{ label: "Posición de la carta", prompt: "¿Qué aporta la posición de la carta a la lectura?", icon: "sparkle" }];
    }
    if (category === "ASTROLOGER" || !["Arabic", "Spanish", "German"].includes(options.worldLang)) {
      return rerankByReplyText((WORLD_SUGGESTIONS[options.worldLang] ?? []).map((s) => ({ ...s })), replyText).slice(0, 3);
    }
    return [];
  }
  const contextual = options?.tarotFollowUp ? CONTEXTUAL_SUGGESTIONS.tarot
    : options?.practicalFollowUp ? CONTEXTUAL_SUGGESTIONS.practical : undefined;
  if (contextual) return [{ ...contextual[options?.devanagari ? "hi" : locale] }];
  if (options?.devanagari) return [];

  let bucket = pickBucket(category);
  if (bucket === "astrology") {
    const context = [options?.consultantId ?? "", options?.lineage ?? "", ...(options?.specialties ?? [])].join(" ").toLowerCase();
    // Tradition-specific topics win over the generic Western bucket (Fatima, Carlos and Hans also have a natal chart tool).
    if (/\b(?:arabic|manzil|lunar mansion|middle eastern|fatima)\b/i.test(context)) bucket = "arabic";
    else if (/\b(?:latin|eclipse|carlos)\b/i.test(context)) bucket = "latin";
    else if (/\b(?:cosmobiolog|uranian|midpoint|hans)\b/i.test(context)) bucket = "cosmobiology";
    else if (/\b(?:kp system|nadi|arjun)\b/i.test(context)) bucket = "kp";
    else if (options?.isWestern) bucket = "western";
    else if (options?.isVedicChart === false && options?.specialties?.length) {
      const specs = options.specialties.slice(0, 2);
      const custom: Suggestion[] = specs.map((spec, idx) => ({
        label: spec,
        prompt: locale === "hi-en"
          ? `${spec} ke basic siddhant aur approach samjhao.`
          : `Explain the core principles and approach of ${spec}.`,
        icon: idx === 0 ? "sparkle" : "moon",
      }));
      return rerankByReplyText(custom, replyText).slice(0, 3);
    }
  }
  let list = BANK[bucket]?.[locale] ?? [];
  if (!list.length) list = GENERIC[locale];
  const copy = list.map((s) => ({ ...s }));
  return rerankByReplyText(copy, replyText).slice(0, 3);
}
