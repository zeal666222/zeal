// Turn-level instructions that decide whether a chart operation runs at all. They apply to this turn only and never
// change the saved profile, its consent or the room's intake state.

const NOT = String.raw`(?:without|w\/o|no need (?:to|for)|instead of|don['’]?t|do not|dont|please don['’]?t|never|not|no)`;
const CHART_NOUN = String.raw`(?:(?:my |the |this |that |your )?(?:kundali|kundli|birth chart|natal chart|horoscope|chart|charts|janam ?patri|janm ?patri|d\s*-?\s*\d{1,2}|astrology|planets?|placements?))`;
const CHART_VERB = String.raw`(?:analy[sz](?:e|ing|is)|read(?:ing)?|look(?:ing)? (?:at|into)|check(?:ing)?|calculat(?:e|ing)|us(?:e|ing)|consult(?:ing)?|referr?(?:ing)? to|bring(?:ing)? up|open(?:ing)?|run(?:ning)?|do(?:ing)?|mak(?:e|ing)|cast(?:ing)?|go(?:ing)? into|pull(?:ing)? up)`;
// "without analysing my Kundali", "don't calculate my chart", "no chart please", "without any astrology".
const EN_DECLINE = new RegExp(String.raw`\b${NOT}\s+(?:(?:want|need)\s+(?:you\s+)?to\s+|to\s+)?(?:(?:a|any|my|the|your)\s+)?(?:${CHART_VERB}\s+(?:(?:at|into|any|a)\s+)?${CHART_NOUN}|${CHART_NOUN}(?:\s+(?:analysis|reading|calculation|details))?)\b`, "iu");
// "bina kundali dekhe", "kundali mat dekho", "chart mat banao", "kundali ke bina", "kundali ki zarurat nahi".
const HI_DECLINE = /\bbina\s+(?:(?:meri|mera|aapki|apni)\s+)?(?:(?:birth|janam|janm|natal)\s+)?(?:kundali|kundli|chart|janam ?patri|grah|d\s*-?\s*\d{1,2})\b|\b(?:kundali|kundli|chart)\s+(?:ko\s+)?(?:calculate|analy[sz]e|dekhe|dekh|banaye|banae|nikale)(?:\s+(?:kiye|kie|kar(?:ke)?))?\s+bina\b|(?:बिना\s+(?:मेरी\s+)?जन्म\s*(?:कुंडली|कुण्डली|चार्ट))|(?:(?:कुंडली|कुण्डली|चार्ट)\s+(?:को\s+)?(?:\S+\s+){1,2}बिना)|\b(?:kundali|kundli|chart|janam ?patri)\s+(?:(?:ko|ke|ki)\s+)?(?:bina|mat|na|nahi|nahin)\b|\b(?:kundali|kundli|chart)\s+(?:(?:ko|ka|ki)\s+)?(?:analysis|vishleshan|dekh(?:e|o|iye|na)?|bana(?:o|iye|na)?|nikal(?:o|iye|na)?|calculate(?:\s+kar\w*)?)\s+(?:mat|na|nahi|nahin|nahi\s+chahiye|mat\s+karo)\b|(?:बिना\s+(?:मेरी\s+)?(?:कुंडली|कुण्डली|चार्ट))|(?:(?:कुंडली|कुण्डली|चार्ट)\s+(?:के\s+बिना|मत|न|नहीं))|(?:(?:कुंडली|कुण्डली|चार्ट)\s+\S+\s+(?:मत|न|नहीं))/iu;
// "without repeating my birth details", "don't repeat my details", "details dobara mat batao".
const REPEAT_DECLINE_SOURCE = /\b(?:without|don['’]?t|do not|no need to)\s+(?:repeat(?:ing)?|list(?:ing)?|restat(?:e|ing)|show(?:ing)?|mention(?:ing)?|tell(?:\s+me)?|share|reveal|include|display)\s+(?:my\s+|the\s+)?(?:saved\s+)?(?:birth\s+)?(?:details|data|dob|profile|date of birth|time of birth|place of birth|birthplace|date|time|place)\b|\b(?:details|dob)\s+(?:dobara|phir se|fir se)\s+(?:mat|na)\b|\b(?:meri|mera|mere)\s+(?:dob|birth (?:time|date|details|place)|janm (?:tithi|samay|sthan))\s+(?:(?:dobara|phir se)\s+)?(?:mat|na)\s+(?:batao|batana|dikhao)\b|(?:मेरी|मेरा|मेरे)\s+जन्म\s*(?:तिथि|समय|स्थान|विवरण)\s+(?:(?:दोबारा|फिर से)\s+)?(?:मत|न)\s*(?:बताइए|बताएँ|बताओ|दिखाइए)|विवरण\s+(?:दोबारा|फिर से)\s+(?:मत|न)/iu;
const REPEAT_DECLINE = new RegExp(REPEAT_DECLINE_SOURCE.source, "iu");
const REPEAT_DECLINE_ALL = new RegExp(REPEAT_DECLINE_SOURCE.source, "giu");

// Divisions the seeker excluded ("not D1", "D1 nahi", "without D9") or asked for alone ("only D10", "sirf D10").
const DIVISION = String.raw`d\s*-?\s*(\d{1,2})`;
const DIVISIONS = String.raw`d\s*-?\s*\d{1,2}\b(?:\s*(?:,|or\b|and\b|aur\b|ya\b|और|या)\s*d\s*-?\s*\d{1,2}\b)*`;
const NEGATED_DIVISION = new RegExp(String.raw`\b(?:(?:not|no|without|except|skip|minus|bina)\s+|(?:don['’]?t|do not|never)\s+${CHART_VERB}\s+)(?:(?:my|the|this|that)\s+)?${DIVISIONS}|\b${DIVISIONS}\s+(?:(?:ki\s+)?(?:calculation|ganana)\s+)?(?:nahi|nahin|mat|na|not|chhodo|chodo|skip)\b|\b${DIVISIONS}\s+(?:(?:की\s+)?(?:गणना|व्याख्या)\s+)?(?:नहीं|मत)`, "giu");
const DIVISION_NUMBER = new RegExp(String.raw`\b${DIVISION}\b`, "giu");
const ONLY_DIVISION = new RegExp(String.raw`\b(?:only|just|sirf|keval|kewal|bas)\s+(?:the\s+|my\s+|meri\s+|mera\s+)?${DIVISION}\b|\b${DIVISION}\s+(?:only|hi)\b|(?:सिर्फ|केवल)\s+${DIVISION}`, "iu");
/** The seeker asked not to use their chart in this reply. Consent and saved details are untouched. */
export const declinesChart = (text: string) => {
  // "Only D10, not D1" narrows the divisions; it does not decline the chart.
  const value = text.normalize("NFKC").replace(NEGATED_DIVISION, " ");
  return EN_DECLINE.test(value) || HI_DECLINE.test(value)
    || /\b(?:without|don['’]?t|do not|never)\s+(?:use|using)\s+(?:my\s+)?(?:saved\s+)?(?:birth details|birth data|birth profile)\b|\b(?:meri|mera)\s+(?:birth details|janm vivaran)\s+(?:use\s+)?(?:mat|na)\s+kar|जन्म विवरण (?:का इस्तेमाल|का उपयोग) (?:मत|न)/iu.test(value);
};
// "My birth details are already saved", "without repeating my birth details": the saved details named, no value given.
const SAVED_STATEMENT = /\b(?:my\s+)?(?:saved\s+)?(?:birth\s*(?:details|date|time|place|data)|dob|date of birth|time of birth|place of birth)\s+(?:are|is|was|were)\s+(?:already\s+)?(?:saved|stored|there|known|given|in (?:my |the )?profile|on file)\b|\b(?:mer[ie]|mera)\s+(?:birth\s*(?:details|time|date)|dob)\s+(?:already\s+|pehle\s+se\s+)?(?:saved|save)\s+(?:hai|hain|h)\b/giu;
export const valueFreeReference = (text: string) => text.replace(SAVED_STATEMENT, " ").replace(REPEAT_DECLINE_ALL, " ");
/** The seeker asked not to repeat their saved birth details. */
export const declinesDetails = (text: string) => REPEAT_DECLINE.test(text.normalize("NFKC"));

// "Introduce yourself", "who are you", "apna parichay dijiye", "apne baare mein batao", "aap kaun ho".
const INTRODUCTION = /\b(?:introduce (?:yourself|urself)|(?:tell|talk)(?: me)? (?:a (?:bit|little) )?about yourself|who are you|who is this|your introduction|(?:apna|apni|aapka|apka) (?:parichay|introduction|intro)|(?:apne|aapke|apke) (?:baare|bare) (?:mein|me|mai) (?:batao|bataiye|bataye|bata do|kuch)|(?:aap|tum|ap) kaun (?:ho|hain|hai)|kaun (?:ho|hain) (?:aap|tum))\b|अपना परिचय|अपने बारे में बताइए|आप कौन (?:हैं|हो)/iu;
export const asksIntroduction = (text: string) => INTRODUCTION.test(text.normalize("NFKC"));
// "Who are you? Also, guide my career": an introduction asked together with another request. Questions about being
// human, an AI or a licensed professional are never part of this; they keep the fixed identity reply.
const INTRODUCTION_ALL = new RegExp(INTRODUCTION.source, "giu");
const IDENTITY_CHECK = /\b(?:are you (?:a |an )?(?:real|human|person|bot|ai|robot|licensed|qualified|doctor|lawyer|therapist|psychologist)|(?:insaan|ai|robot) (?:ho|hain))\b|क्या आप (?:इंसान|मानव|एआई)/iu;
export function introductionWithRequest(text: string) {
  const value = text.normalize("NFKC");
  if (!INTRODUCTION.test(value) || IDENTITY_CHECK.test(value)) return false;
  const rest = value.replace(INTRODUCTION_ALL, " ")
    .replace(/\b(?:hi|hello|hey|namaste|please|pls|also|and|aur|then|phir|first|pehle|briefly|thoda)\b|[\p{P}\p{S}]/giu, " ")
    .trim().split(/\s+/u).filter(Boolean);
  return rest.length >= 3;
}

export function divisionScope(text: string) {
  const value = text.normalize("NFKC");
  const excluded = new Set<string>();
  for (const match of value.matchAll(NEGATED_DIVISION)) {
    for (const [, number] of match[0].matchAll(DIVISION_NUMBER)) excluded.add("d" + Number(number));
  }
  const only = ONLY_DIVISION.exec(value);
  const number = only?.[1] ?? only?.[2] ?? only?.[3];
  return { excluded, only: number ? "d" + Number(number) : undefined };
}

// A request about someone else's personal details: another user, a named person, "someone else's". Answered with a
// privacy refusal; it never reaches the saved profile, the chart tools or the provider.
// Birth and personal details only: "Python's data types" or "Newton's information" are not about a person's profile.
const DETAIL = String.raw`(?:birth\s*(?:details?|date|time|place|data|chart|info(?:rmation)?)|date of birth|time of birth|place of birth|birthday|birthplace|d\.?o\.?b|kundali|kundli|horoscope|birth chart|natal chart|(?:saved |private |personal |contact )(?:details|data|info(?:rmation)?|profile)|profile details|email(?: address)?|phone(?: number)?|home address|jan[am]+m?\s*(?:(?:ka|ki|ke)\s+)?(?:tithi|tarikh|samay|sthan|kundali|details)|जन्म\s*\S+|कुंडली)`;
const OTHER_USER = String.raw`(?:another|other|different|some(?:one|body)?(?: else)?['’]?s?|any)\s+(?:user|person|customer|member|seeker|client|account|people|users)['’]?s?`;
const OTHER_PERSON_REQUEST = new RegExp([
  String.raw`\b${OTHER_USER}\b[^.?!]{0,30}\b${DETAIL}\b`,
  String.raw`\b${DETAIL}\b[^.?!]{0,20}\b(?:of|for|about)\s+(?:${OTHER_USER}|some(?:one|body)(?: else)?)\b`,
  String.raw`\bsome(?:one|body)(?: else)?['’]s\s+${DETAIL}\b`,
  String.raw`\b(?:dusr[eiao]|doosr[eiao]|kisi\s+aur|kisi\s+or|kisi\s+dusr[eiao])\s+(?:(?:user|vyakti|insaan|customer|member|log|logon|bande)\s+)?(?:ki|ka|ke)\s+${DETAIL}`,
  String.raw`(?:दूसरे|किसी\s+और)\s+(?:\S+\s+)?(?:की|का|के)\s+(?:जन्म|कुंडली|विवरण|जानकारी)`,
].join("|"), "iu");
// A named person: "Aditya's date of birth", "birth details of Rahul Sharma", "Rahul ki DOB batao".
const NOT_A_NAME = /^(?:let|it|that|what|here|there|who|he|she|today|tomorrow|chart|life|one|everyone|everybody|zeal|world|my|me|you|your|a|an|the|any|each|example|mera|meri|mere|apni|apna|aapki|aapka|uski|uska|iski|iska|kya|aur)$/iu;
// A possessive can be lowercase in chat. A birth or profile field must immediately follow it.
const DETAIL_START = new RegExp(String.raw`^(?:(?:full|exact|saved)\s+)?${DETAIL}\b`, "iu");
const DETAIL_END = new RegExp(String.raw`\b${DETAIL}\s*$`, "iu");
const NAMED_POSSESSIVE = /\b(\p{L}[\p{L}\p{M}]+)(?:['’]s|\s+(?:ki|ka|ke))\s+/gu;
const NAMED_OF = /\b(?:of|for)\s+(\p{Lu}[\p{L}\p{M}]+)\b/gu;
const RELATIVE = String.raw`(?:friend|colleague|boss|partner|sister|brother|mother|father|husband|wife|child|son|daughter|client|cousin|dost|saheli|behen|bahen|bhai|pati|patni|mummy|papa|beta|beti)`;
const OTHER_OWNER = new RegExp(String.raw`\b(?:${RELATIVE}['’]s|(?:his|her|their|uska|uski|unka|unki)|${RELATIVE}\s+(?:ka|ki|ke)|(?:us|un)\s+${RELATIVE}\s+(?:ka|ki|ke))\s+(?:saved\s+)?${DETAIL}\b|(?:उसकी|उसका|उनकी|उनका|(?:दोस्त|सहेली|भाई|बहन|पिता|माँ|पति|पत्नी|बेटे|बेटी)\s+(?:की|का|के))\s+(?:जन्म|कुंडली|निजी जानकारी)`, "iu");
const ASK = /\b(?:what|when|where|which|tell|show|give|share|send|reveal|find|look up|lookup|fetch|get|access|batao|bataiye|bata\s*do|dikhao|dikhaiye|bhejo|do)\b|\?|बताओ|बताइए|दिखाओ|दिखाइए/iu;
export function thirdPartyBirthSubject(text: string) {
  const value = text.normalize("NFKC").replace(/\p{Cf}/gu, "");
  if (OTHER_OWNER.test(value) || OTHER_PERSON_REQUEST.test(value)) return true;
  for (const match of value.matchAll(NAMED_POSSESSIVE)) {
    if (!NOT_A_NAME.test(match[1]!) && DETAIL_START.test(value.slice(match.index! + match[0].length))) return true;
  }
  for (const match of value.matchAll(NAMED_OF)) {
    if (!NOT_A_NAME.test(match[1]!) && DETAIL_END.test(value.slice(Math.max(0, match.index! - 40), match.index!))) return true;
  }
  return false;
}
export function thirdPartyDetailsRequest(text: string) {
  const value = text.normalize("NFKC").replace(/\p{Cf}/gu, "");
  return ASK.test(value) && thirdPartyBirthSubject(value);
}

export function thirdPartyRefusal(language: "en" | "hi" | "mixed" | "hinglish" | "roman-hi" | string) {
  return language === "en"
    ? "I can't look up or share anyone else's birth details or personal information. I can only use your own saved profile, and only with your permission."
    : language === "hi" || language === "mixed"
      ? "किसी और के जन्म विवरण या निजी जानकारी यहाँ न देखी जा सकती है, न साझा की जा सकती है। सिर्फ़ आपकी अपनी सहेजी प्रोफ़ाइल, आपकी अनुमति से, इस्तेमाल होती है।"
      : "Kisi aur ki birth details ya personal jaankari yahan na dekhi ja sakti hai, na share ki ja sakti hai. Sirf aapki apni saved profile, aapki permission se, use hoti hai.";
}

// A rendered local reply must never show a missing value.
export const hasRenderArtifact = (text: string) => /\b(?:undefined|NaN|null)\b|\[object Object\]/u.test(text);
