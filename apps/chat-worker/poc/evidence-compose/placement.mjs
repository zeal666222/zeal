// POC-1 · Personal chart data in text: one definition for the egress guard (what may reach the model) and the reply
// validator (what the model may say). Generic astrology words ("Saturn", "dasha") are not personal data; a placement
// (a planet in a sign or house), a degree, an ISO date or a coordinate is.
const PLANET = "sun|moon|mars|mercury|jupiter|venus|saturn|rahu|ketu|surya|chandra(?:ma)?|mangal|budh|guru|brihaspati|shukra|shani|सूर्य|चंद्र|चन्द्र|मंगल|बुध|गुरु|बृहस्पति|शुक्र|शनि|राहु|केतु";
const SIGN = "aries|taurus|gemini|cancer|leo|virgo|libra|scorpio|sagittarius|capricorn|aquarius|pisces|mesha?|vrishabha?|mithuna?|karka|simha|kanya|tula|vrischika|vrishchika|dhanu|makara?|kumbha?|meena?|मेष|वृषभ|मिथुन|कर्क|सिंह|कन्या|तुला|वृश्चिक|धनु|मकर|कुंभ|मीन";
const ORDINAL = "first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|pratham|dwitiya|dvitiya|tritiya|chaturth|pancham|shashth|saptam|ashtam|navam|dasham|ekadash|dwadash|pehl[ea]|doosr[ea]|teesr[ea]|chauth[ea]|paanchv[ea]n?|chhath[ea]|saatv[ea]n?|aathv[ea]n?|nauv[ea]n?|dasv[ea]n?|gyaarahv[ea]n?|baarahv[ea]n?|पहले|दूसरे|तीसरे|चौथे|पांचवें|पाँचवें|छठे|सातवें|आठवें|नौवें|दसवें|ग्यारहवें|बारहवें";
const HOUSE = `\\d{1,2}(?:st|nd|rd|th)?\\s*(?:house|bhava?|ghar)|(?:house|bhava?)\\s*\\d{1,2}|(?:${ORDINAL})\\s*(?:house|bhava?|ghar|भाव|घर)|\\d{1,2}\\s*(?:वें|वा)?\\s*(?:भाव|घर)`;
export const PLACEMENT_PATTERNS = {
  placement: new RegExp(`(?:${PLANET})[^.\\n"।]{0,30}?(?:${SIGN}|${HOUSE})`, "iu"),
  house: new RegExp(`(?:${ORDINAL})\\s*(?:house|bhava?|भाव)|\\d{1,2}(?:st|nd|rd|th)\\s*house`, "iu"),
  degree: /\d{1,3}(?:\.\d+)?\s*°|\b\d{1,2}\s*(?:deg|degrees)\b/iu,
  isoDate: /\b(?:19|20)\d{2}-\d{2}-\d{2}\b/u,
  coordinate: /\b\d{1,3}\.\d{3,}\b/u,
};
/** Each pattern that matches, with the matched text (shortened). */
export function placementFindings(text) {
  return Object.entries(PLACEMENT_PATTERNS).flatMap(([name, p]) => { const m = text.match(p); return m ? [`${name}: ${m[0].slice(0, 40)}`] : []; });
}
