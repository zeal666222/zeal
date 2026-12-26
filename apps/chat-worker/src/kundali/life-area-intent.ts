// Which area of life a chart question names, for the life-area reading (life-area.ts). No imports: the intent parser
// uses it, and the reading's own imports would otherwise form a cycle with the parser.
export type LifeArea = "health" | "mind" | "mother" | "father" | "home" | "children" | "studies";

// Order matters: a family member before the family as a whole, studies before the mind ("padhai mein mann nahi lagta").
const AREAS: readonly (readonly [LifeArea, RegExp])[] = [
  ["mother", /\b(?:mother|mom|mum|mummy|mumma|maa|mata|mataji)\b|माँ|मां|माता|मम्मी/iu],
  ["father", /\b(?:father|dad|daddy|papa|pita|pitaji)\b|पिता|पापा/iu],
  ["children", /\b(?:children|child|kids?|bachch?e|bachcha|bachchon|santan|santaan)\b|बच्चे|बच्चों|संतान/iu],
  ["studies", /\b(?:stud(?:y|ies|ying)|padh(?:ai|aai|na|ne)|exams?|education|college|school|marks|pariksha)\b|पढ़ाई|पढाई|परीक्षा|शिक्षा|पढ़ने/iu],
  ["mind", /\b(?:stress(?:ed)?|anxi(?:ety|ous)|tension|tense|worr(?:y|ied|ies)|overthink\p{L}*|depress\p{L}*|udaas|ghabrahat|chinta|peace of mind|mental(?:ly)?)\b|तनाव|चिंता|घबराहट|उदास|टेंशन|मन की शांति/iu],
  ["health", /\b(?:health|healthy|illness|disease|sick(?:ness)?|sehat|swasthya|bimari|beemari)\b|सेहत|स्वास्थ्य|बीमारी/iu],
  ["home", /\b(?:family|parivar|home|ghar|household)\b|परिवार|घर/iu],
];
/** The life area a chart question names, if it names one of these. */
export const lifeArea = (text: string): LifeArea | undefined => AREAS.find(([, pattern]) => pattern.test(text))?.[0];
