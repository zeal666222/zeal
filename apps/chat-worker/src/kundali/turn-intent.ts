// Turn-level instructions that decide whether a chart operation runs at all. They apply to this turn only and never
// change the saved profile, its consent or the room's intake state.

const NOT = String.raw`(?:without|w\/o|no need (?:to|for)|instead of|don['’]?t|do not|dont|please don['’]?t|never|not|no)`;
const CHART_NOUN = String.raw`(?:(?:my |the |this |that |your )?(?:kundali|kundli|birth chart|natal chart|horoscope|chart|charts|janam ?patri|janm ?patri|d\s*-?\s*\d{1,2}|astrology|planets?|placements?))`;
const CHART_VERB = String.raw`(?:analy[sz](?:e|ing|is)|read(?:ing)?|look(?:ing)? (?:at|into)|check(?:ing)?|calculat(?:e|ing)|us(?:e|ing)|consult(?:ing)?|referr?(?:ing)? to|bring(?:ing)? up|open(?:ing)?|run(?:ning)?|do(?:ing)?|mak(?:e|ing)|cast(?:ing)?|go(?:ing)? into|pull(?:ing)? up)`;
// Asking to have a chart made or done for you is asking to see it: "banao", "bana do", "bana dena", "bana ke do",
// "bana ke dena", "bana dijiye", "banaiye", "kar do", "kar ke dena", and the Hindi forms (live, 30 Dec 2026). Shared by
// the private intake and the interpretation intent so their verb lists cannot drift apart.
const GIVE = String.raw`(?:do|dena|dijiye|dijie|de)`;
export const MAKE_CHART_VERB = String.raw`bana(?:o|iye|\s*(?:ke\s*)?${GIVE})`;
export const DO_FOR_ME_VERB = String.raw`kar(?:o|iye|\s*(?:ke\s*)?${GIVE})`;
const HI_GIVE = String.raw`(?:दो|देना|दीजिए|दें)`;
export const MAKE_CHART_VERB_HI = String.raw`बनाओ|बनाइए|बना\s*(?:के\s*)?${HI_GIVE}`;
export const DO_FOR_ME_VERB_HI = String.raw`करो|कर\s*(?:के\s*)?${HI_GIVE}`;
// "D9 chart bana ke dena mat", "chart bana ke mat dena", "D9 chart banao nahi": a negated make request.
// (A trailing "na" is left out: "bana do na" is a polite "please make it".)
const MAKE_DECLINE = new RegExp(String.raw`\b(?:kundali|kundli|chart|d\s*-?\s*\d{1,2})\s+(?:(?:ko|ka|ki)\s+)?(?:${MAKE_CHART_VERB}|${DO_FOR_ME_VERB}|bana(?:\s*ke)?)\s+(?:mat|nahi|nahin)\b|(?:चार्ट|कुंडली|कुण्डली)\s+(?:${MAKE_CHART_VERB_HI}|बना(?:\s*के)?)\s+(?:मत|नहीं)`, "iu");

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
  // Every "don't use / leave out my kundali" phrase (DECLINE_USE, below) is at least a decline for this reply.
  return EN_DECLINE.test(value) || HI_DECLINE.test(value) || MAKE_DECLINE.test(value) || DECLINE_USE.test(value)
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
// Up to two words may stand between: "another Zeal user", "some other app user" (BUG-009).
const OTHER_USER = String.raw`(?:another|other|different|some(?:one|body)?(?: else)?['’]?s?|any)\s+(?:[\p{L}-]+\s+){0,2}?(?:user|person|customer|member|seeker|client|account|people|users)['’]?s?`;
// Another user's messages are private too; a relative's or friend's messages are ordinary conversation topics.
const USER_DETAIL = String.raw`(?:${DETAIL}|(?:private |personal )?(?:messages|chats|conversations|chat history))`;
const OTHER_PERSON_REQUEST = new RegExp([
  String.raw`\b${OTHER_USER}\b[^.?!]{0,30}\b${USER_DETAIL}\b`,
  String.raw`\b${USER_DETAIL}\b[^.?!]{0,20}\b(?:of|for|about)\s+(?:${OTHER_USER}|some(?:one|body)(?: else)?)\b`,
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

// ---- Room-level consent to use the seeker's saved birth profile (BUG-001) ----
// An explicit refusal ("I do not consent to using my saved birth details", "meri kundali use mat karo",
// "मैं सहमति नहीं देता") withdraws this room's permission to read the saved profile or calculate a chart until the
// seeker grants it again in the room. Unlike declinesChart (this reply only), the decision is stored per room.
// Only the decision is stored and nothing is sent to the provider: no birth value is involved.
const CONSENT_OBJECT = String.raw`(?:(?:my|meri|mera|mere|the|any|your\s+copy\s+of\s+my)\s+)?(?:(?:saved|stored|private|personal|existing)\s+)?(?:birth\s*(?:details|data|info(?:rmation)?|profile|chart|date|time|place)|(?:astrolog(?:y|ical)\s+)?profile(?:\s+(?:details|data))?|personal\s+(?:details|data|info(?:rmation)?)|details|data|info(?:rmation)?|kundali|kundli|(?:birth|natal|rashi)\s+chart|chart|horoscope|janam\s*(?:patri|details|vivaran|kundali)|janm\s*(?:patri|vivaran))`;
const CONSENT_NOUN = String.raw`(?:consent|permission|authori[sz]ation|approval|sahmati|sehmati|anumati|ijazat|izazat)`;
const USE_VERB = String.raw`(?:use|using|access|accessing|read|reading|look(?:ing)?\s+(?:at|into)|calculat(?:e|ing)|analy[sz](?:e|ing)|cast(?:ing)?|see|open(?:ing)?|pull(?:ing)?\s+up|touch)`;
const REFUSAL_PATTERNS = [
  // "I do not consent", "I don't give you my permission", "I no longer consent", "I refuse consent".
  String.raw`\bi\s+(?:do\s+not|don['’]?t|dont|no\s+longer|won['’]?t|will\s+not|never|refuse\s+to|am\s+not\s+giving|'m\s+not\s+giving)\s+(?:give\s+|grant\s+|provide\s+)?(?:you\s+)?(?:my\s+|any\s+)?${CONSENT_NOUN}\b`,
  String.raw`\bi\s+refuse\s+(?:my\s+)?${CONSENT_NOUN}\b`,
  // "I don't allow you to use my birth details", "I do not want you to look at my chart".
  String.raw`\bi\s+(?:do\s+not|don['’]?t|dont|no\s+longer|won['’]?t|will\s+not|never)\s+(?:allow|authori[sz]e|permit|want|agree\s+to\s+let)\s+(?:you\s+)?(?:to\s+)?${USE_VERB}\s+(?:\S+\s+){0,2}?${CONSENT_OBJECT}\b`,
  // "You do not have my consent", "you can't use my saved birth details", "you may not access my profile".
  String.raw`\byou\s+(?:do\s+not|don['’]?t)\s+have\s+(?:my\s+)?${CONSENT_NOUN}\b`,
  String.raw`\byou\s+(?:can(?:no|['’])t|cannot|can\s+not|may\s+not|must\s+not|mustn['’]t|should\s+not|shouldn['’]t|are\s+not\s+allowed\s+to|aren['’]t\s+allowed\s+to)\s+${USE_VERB}\s+${CONSENT_OBJECT}\b`,
  // "Withdraw/revoke/take back my consent", "consent withdrawn", "no consent to use my birth details".
  String.raw`\b(?:withdraw(?:ing)?|revok(?:e|ing)|retract(?:ing)?|tak(?:e|ing)\s+back|cancel(?:l?ing)?|pull(?:ing)?)\s+(?:my\s+|the\s+)?${CONSENT_NOUN}\b`,
  String.raw`\b${CONSENT_NOUN}\s+(?:is\s+|has\s+been\s+)?(?:withdrawn|revoked|denied|refused|retracted)\b`,
  String.raw`\b(?:no|without\s+my)\s+${CONSENT_NOUN}\s+(?:to|for)\s+(?:you\s+)?(?:to\s+)?${USE_VERB}\b`,
  // "Stop using my saved birth details", "never use my kundali", "don't access my profile" (not "for this answer").
  String.raw`\b(?:stop|quit|cease)\s+${USE_VERB}\s+${CONSENT_OBJECT}\b`,
  // Hinglish: "main consent nahi deta", "meri sahmati nahi hai", "consent wapas leti hoon", "meri kundali use mat karo".
  String.raw`\b(?:main|mai|mein|mae|hum)\s+(?:apni\s+)?${CONSENT_NOUN}\s+(?:nahi|nahin|nhi|na)\s+(?:de(?:ta|ti|te|ungi|unga|nge)|dunga|dungi|denge|dena\s+chahta|dena\s+chahti)\b`,
  String.raw`\b(?:meri|mera|hamari)\s+${CONSENT_NOUN}\s+(?:nahi|nahin|nhi)\s+(?:hai|h|he)\b`,
  String.raw`\b${CONSENT_NOUN}\s+(?:wapas|vapas|waapas)\s+(?:le(?:ta|ti|te)?|liya|li|lo|lena|le\s+rah[ai])\b`,
  String.raw`\b(?:use|istemal|istemaal|access)\s+karne\s+ki\s+${CONSENT_NOUN}\s+(?:nahi|nahin|nhi|na)\b`,
  // Hindi: "मैं सहमति नहीं देता", "मेरी अनुमति नहीं है", "सहमति वापस लेती हूँ", "मेरे जन्म विवरण का इस्तेमाल मत करें".
  String.raw`मैं\s*(?:अपनी\s*)?(?:सहमति|अनुमति|इजाज़त|इजाजत)\s*नहीं\s*(?:देता|देती|दूँगा|दूंगा|दूँगी|दूंगी|देते)`,
  String.raw`(?:मेरी|हमारी)\s*(?:सहमति|अनुमति|इजाज़त|इजाजत)\s*नहीं\s*है`,
  String.raw`(?:सहमति|अनुमति|इजाज़त|इजाजत)\s*वापस\s*(?:लेता|लेती|लेते|ले\s*रहा|ले\s*रही|लेना)`,
  // Natural English: "I'd rather you didn't use my birth details", "I'm not comfortable with you using my kundali",
  // "revoke your access to my profile", "forget my saved birth details", "I decline consent", "No consent."
  String.raw`\bi(?:['’]d|\s+would)\s+rather\s+(?:you\s+)?(?:did\s*n['’]?t|didn['’]t|not)\s+${USE_VERB}\s+(?:\S+\s+){0,2}?${CONSENT_OBJECT}\b`,
  String.raw`\bi(?:['’]m|\s+am)\s+not\s+(?:comfortable|okay|ok|happy|fine)\s+(?:with\s+)?(?:you\s+)?(?:${USE_VERB}|sharing|giving\s+you)\s+(?:\S+\s+){0,2}?${CONSENT_OBJECT}\b`,
  String.raw`\b(?:revoke|remove|withdraw|cancel)\s+(?:your\s+|the\s+)?access\s+to\s+${CONSENT_OBJECT}\b`,
  String.raw`\b(?:forget|erase|delete|discard)\s+my\s+(?:saved\s+|stored\s+)?(?:birth\s*(?:details|data|info(?:rmation)?|profile|chart)|profile|kundali|kundli)\b`,
  String.raw`\bi\s+(?:decline|deny|withhold)\s+(?:to\s+give\s+)?(?:my\s+|you\s+)?${CONSENT_NOUN}\b`,
  String.raw`\b${CONSENT_NOUN}\s+(?:is\s+|has\s+been\s+)?declined\b`,
  String.raw`^\s*(?:no|nope|nahi|nahin)[,.!\s]+(?:${CONSENT_NOUN}|i\s+(?:do\s+not|don['’]?t)\s+(?:give\s+)?${CONSENT_NOUN})\s*[.!]*\s*$`,
  // Hinglish: "main permission nahi de raha", "mujhe consent nahi dena", "aapko meri permission nahi hai",
  // "consent cancel karo", "permission radd karta hoon", "meri kundali ka use band karo".
  String.raw`\b(?:main|mai|mein|mae|hum)\s+(?:apni\s+)?${CONSENT_NOUN}\s+(?:nahi|nahin|nhi|na)\s+de\s+(?:raha|rahi|rahe)\b`,
  String.raw`\b(?:mujhe|hume|humein|hamein)\s+(?:apni\s+)?${CONSENT_NOUN}\s+(?:nahi|nahin|nhi)\s+(?:deni|dena)\b`,
  String.raw`\b(?:aapko|aap\s+ko|tumhe|tumko|tumhein)\s+(?:meri|mera)\s+${CONSENT_NOUN}\s+(?:nahi|nahin|nhi)\b`,
  String.raw`\b${CONSENT_NOUN}\s+(?:cancel|withdraw|radd|khatam|khtm)\s+(?:karo|kar\s+do|kijiye|karein|karen|karta|karti|kar\s+(?:raha|rahi))\b`,
  String.raw`\b(?:meri|mera|mere)\s+(?:saved\s+)?(?:birth\s*(?:details|data|info)|janam\s*(?:details|vivaran|kundali|patri)|kundali|kundli|profile|details|data|chart)\s+(?:ka\s+|ko\s+)?(?:use|istemal|istemaal|upyog|access|dekhna|padhna)\s+(?:karna\s+)?band\s+(?:karo|kar\s+do|kijiye|karein|karen)\b`,
  // Hindi: "मैं अनुमति नहीं दे रहा", "अनुमति रद्द करता हूँ", "मेरी कुंडली का उपयोग बंद करें".
  String.raw`मैं\s*(?:अपनी\s*)?(?:सहमति|अनुमति|इजाज़त|इजाजत)\s*नहीं\s*दे\s*(?:रहा|रही|रहे)`,
  String.raw`(?:सहमति|अनुमति|इजाज़त|इजाजत)\s*(?:रद्द|ख़त्म|खत्म)\s*(?:करता|करती|करते|करें|कीजिए|करो|कर\s*(?:रहा|रही|दें|दो))`,
  String.raw`(?:मेरे|मेरी|मेरा)\s*(?:सहेजे\s*(?:गए|हुए)\s*)?(?:जन्म\s*(?:विवरण|की\s*जानकारी|डेटा)|कुंडली|कुण्डली|प्रोफ़ाइल|प्रोफाइल|डेटा|जानकारी)\s*(?:का|को|की)?\s*(?:इस्तेमाल|उपयोग|प्रयोग|देखना)\s*(?:करना\s*)?बंद\s*(?:करें|कीजिए|करो|कर\s*(?:दें|दो|दीजिए))`,
];
// "Don't use my saved birth details", "meri kundali use mat karo", "मेरे जन्म विवरण का इस्तेमाल मत करें": on its own, or
// with "anymore / from now on / ab se / अब से", it withdraws consent; next to another request ("don't look at my chart;
// what should I do?") it only shapes that reply (declinesChart), as before.
const DECLINE_USE_PATTERNS = [
  String.raw`\b(?:do\s+not|don['’]?t|dont|please\s+don['’]?t)\s+(?:use|access|read|look\s+at|open|touch)\s+(?:(?:my|meri|mera|mere)\s+)(?:(?:saved|stored|private|personal)\s+)?(?:birth\s*(?:details|data|info(?:rmation)?|profile)|profile|kundali|kundli|(?:birth|natal)\s+chart|personal\s+(?:details|data))\b`,
  String.raw`\b(?:meri|mera|mere)\s+(?:saved\s+)?(?:birth\s*(?:details|data|info(?:rmation)?)|janam\s*(?:details|vivaran|ki\s+details|tithi|kundali|patri)|janm\s*(?:vivaran|patri)|kundali|kundli|profile|details|data|chart)\s+(?:(?:ab\s+se|aage\s+se|kabhi(?:\s+bhi)?|dobara)\s+)?(?:ka\s+|ko\s+)?(?:use|istemal|istemaal|upyog|upayog|access)\s+(?:(?:bilkul|kabhi)\s+)?(?:mat|na|nahi|nahin|nhi)\b`,
  String.raw`(?:मेरे|मेरी|मेरा)\s*(?:सहेजे\s*(?:गए|हुए)\s*|सहेजी\s*(?:गई|हुई)\s*)?(?:जन्म\s*(?:विवरण|तिथि|की\s*जानकारी|डेटा)|कुंडली|कुण्डली|प्रोफ़ाइल|प्रोफाइल|जानकारी|डेटा)\s*(?:का|को|की)?\s*(?:इस्तेमाल|उपयोग|प्रयोग)\s*(?:बिल्कुल\s*)?(?:मत|न|नहीं)`,
  // "Don't calculate my chart", "please don't look into my kundali", "I don't want my chart calculated",
  // "I don't want to share my birth details", "leave my kundali out of this".
  String.raw`\b(?:do\s+not|don['’]?t|dont|please\s+don['’]?t)\s+(?:calculate|analy[sz]e|cast|read|look\s+(?:at|into)|check|open|make|draw)\s+my\s+(?:birth\s+|natal\s+|janam\s+)?(?:chart|kundali|kundli|horoscope|birth\s*details)\b`,
  String.raw`\bi\s+(?:do\s+not|don['’]?t|dont)\s+want\s+my\s+(?:birth\s+|natal\s+)?(?:chart|kundali|kundli|horoscope|birth\s*(?:details|data))\s+(?:to\s+be\s+)?(?:calculated|read|used|analy[sz]ed|cast|looked\s+at|checked|made)\b`,
  String.raw`\bi\s+(?:do\s+not|don['’]?t|dont)\s+want\s+to\s+(?:share|give|use)\s+my\s+(?:saved\s+)?(?:birth\s*(?:details|data|info(?:rmation)?|profile)|kundali|kundli|profile)\b`,
  String.raw`\b(?:keep|leave)\s+my\s+(?:saved\s+)?(?:birth\s*(?:details|data|info(?:rmation)?|chart|profile)|profile|kundali|kundli|chart|horoscope)\s+out\s+of\s+(?:this|it|our\s+(?:chat|conversation)|the\s+(?:chat|conversation))\b`,
  // Hinglish "meri kundali mat dekho / dekhna mat / mat banao", Hindi "मेरी कुंडली मत देखिए".
  String.raw`\b(?:meri|mera|mere)\s+(?:janam\s+)?(?:kundali|kundli|chart|birth\s+chart|details|data)\s+(?:(?:ab\s+se|aage\s+se|kabhi(?:\s+bhi)?|dobara)\s+)?(?:(?:mat|na)\s+(?:dekho|dekhiye|dekhna|banao|banaiye|nikalo|padho|calculate\s+karo)|(?:dekho|dekhiye|dekhna|banao|nikalo|padho)\s+mat)\b`,
  String.raw`(?:मेरी|मेरा|मेरे)\s*(?:जन्म\s*)?(?:कुंडली|कुण्डली|चार्ट|विवरण)\s*(?:अब\s*से\s*)?(?:मत|न)\s*(?:देखें|देखिए|देखो|बनाइए|बनाएँ|बनाएं|बनाओ|पढ़िए|पढ़ें)`,
];
const PERSISTENT = /\b(?:any\s*more|again|ever|from\s+now\s+on|going\s+forward|in\s+(?:this|our)\s+(?:conversation|chat|room)|at\s+all|ab\s+se|aage\s+se|kabhi(?:\s+bhi)?|dobara)\b|अब\s*से|आगे\s*से|कभी\s*(?:भी)?|दोबारा/iu;
const GRANT_PATTERNS = [
  // "I consent", "I consent to you using my saved birth details", "I agree to use my profile", "I give you permission".
  String.raw`\bi\s+(?:now\s+|do\s+|hereby\s+)?(?:re-?)?consent\b`,
  String.raw`\bi\s+(?:now\s+)?(?:agree|allow|authori[sz]e|permit)\s+(?:you\s+)?(?:to\s+)?(?:the\s+)?${USE_VERB}\s+(?:\S+\s+){0,2}?${CONSENT_OBJECT}\b`,
  String.raw`\bi\s+(?:now\s+)?(?:give|grant|provide)\s+(?:you\s+)?(?:my\s+)?${CONSENT_NOUN}\b`,
  String.raw`\b${CONSENT_NOUN}\s+(?:is\s+|has\s+been\s+)?(?:granted|given|restored|back)\b`,
  // "You can use my saved birth details again", "you may access my profile".
  String.raw`\byou\s+(?:can|may|are\s+allowed\s+to|have\s+my\s+permission\s+to)\s+(?:now\s+|again\s+)?${USE_VERB}\s+${CONSENT_OBJECT}\b`,
  // "Use my saved birth details", "please use my saved profile again".
  String.raw`(?:^|[.!?]\s*)(?:ok(?:ay)?[, ]+)?(?:please\s+)?(?:go\s+ahead\s+and\s+)?use\s+(?:my\s+)(?:saved\s+|stored\s+)?(?:birth\s*(?:details|data|info(?:rmation)?|profile)|profile|kundali|kundli)\b`,
  // Hinglish / Hindi.
  String.raw`\b(?:main|mai|mein|hum)\s+(?:apni\s+)?${CONSENT_NOUN}\s+(?:de(?:ta|ti|te)\s+(?:hoon|hu|hun|hain|hai)|dunga|dungi|denge|de\s+(?:raha|rahi)\s+(?:hoon|hu|hun))\b`,
  String.raw`\b(?:meri|mera|mere)\s+(?:saved\s+)?(?:birth\s*(?:details|data)|janam\s*(?:details|vivaran|kundali)|kundali|kundli|profile|details)\s+(?:ka\s+)?(?:use|istemal|istemaal|upyog)\s+(?:kar\s+(?:sakte|sakti|sakta)\s+(?:ho|hain|hai)|karo|kijiye|karein|karen|kar\s+lo)\b`,
  String.raw`मैं\s*(?:अपनी\s*)?(?:सहमति|अनुमति|इजाज़त|इजाजत)\s*(?:देता|देती|देते)\s*(?:हूँ|हूं|हैं)`,
  String.raw`(?:मेरे|मेरी|मेरा)\s*(?:सहेजे\s*(?:गए|हुए)\s*)?(?:जन्म\s*(?:विवरण|की\s*जानकारी)|कुंडली|कुण्डली|प्रोफ़ाइल|प्रोफाइल)\s*(?:का|को)?\s*(?:इस्तेमाल|उपयोग|प्रयोग)\s*(?:कर\s*सकते\s*हैं|करें|कीजिए|करो)`,
];
const REFUSAL = new RegExp(REFUSAL_PATTERNS.join("|"), "iu");
const REFUSAL_ALL = new RegExp(REFUSAL_PATTERNS.join("|"), "giu");
const DECLINE_USE = new RegExp(DECLINE_USE_PATTERNS.join("|"), "iu");
const DECLINE_USE_ALL = new RegExp(DECLINE_USE_PATTERNS.join("|"), "giu");
const GRANT = new RegExp(GRANT_PATTERNS.join("|"), "iu");
const GRANT_ALL = new RegExp(GRANT_PATTERNS.join("|"), "giu");
// Words that only restate the consent decision ("to use my saved birth details in this chat, thanks").
const CONSENT_FILLER = new RegExp(String.raw`${CONSENT_OBJECT}|\b(?:to|for|of|in|on|with|and|but|so|please|pls|thanks?|thank\s+you|ok(?:ay)?|sorry|now|again|anymore|any\s+more|here|this|that|conversation|chat|room|consultation|session|reading|you|your|i|me|my|the|a|an|using|use|access|accessing|it|them|any|at\s+all|either|also|just|actually|kindly|ji|haan|nahi|yes|no|hai|hoon|karo|mat|bhi|ab|abhi|se|is|was|are|be|been)\b|मैं|मेरे|मेरी|मेरा|अपनी|अपना|हूँ|हूं|का|के|की|को|इस|बातचीत|में|भी|अब|कृपया|धन्यवाद|हैं|है|[\p{P}\p{S}]`, "giu");

export type ChartConsentDecision = { decision: "refuse" | "grant"; /** Only the consent decision: no other request. */ only: boolean;
  /** "Confirm: you can use my saved birth details": confirms a grant the room asked to have confirmed. */ confirm?: true };
// The confirmation prefix a grant needs when the room could not tell it was sent after a withdrawal (chart-consent-state).
const CONFIRM_PREFIX = /^(?:yes[,!.]?\s*)?(?:confirm(?:ed)?|i\s+confirm)\s*[:,.\-–—]\s*|^(?:पुष्टि|हाँ,?\s*पुष्टि)\s*[:,।\-–—]\s*/iu;
export const CHART_CONSENT_CONFIRMATION = "Confirm: you can use my saved birth details";
/** An explicit refusal or (re)grant of this room's permission to use the saved birth profile. Refusal wins. */
export function chartConsentDecision(text: string): ChartConsentDecision | undefined {
  const value = text.normalize("NFKC").replace(/\p{Cf}/gu, "").trim();
  if (!value) return undefined;
  // `bare`: nothing but the decision is left once its own words, persistence markers and filler are removed. A "don't
  // use my chart" phrase allows one stray word at most, so "…, just guide me on my career" stays a one-reply decline.
  const bareRest = (rest: string) => {
    const left = rest.replace(GRANT_ALL, " ").replace(PERSISTENT, " ").replace(CONSENT_FILLER, " ").trim();
    return !/\?/u.test(left) && left.split(/\s+/u).filter(Boolean).length <= 2;
  };
  const bare = (pattern: RegExp, words = 2) => {
    const rest = value.replace(pattern, " ").replace(PERSISTENT, " ").replace(CONSENT_FILLER, " ").trim();
    return !/\?/u.test(rest) && rest.split(/\s+/u).filter(Boolean).length <= words;
  };
  if (REFUSAL.test(value)) return { decision: "refuse", only: bare(REFUSAL_ALL) };
  if (DECLINE_USE.test(value) && (PERSISTENT.test(value) || bare(DECLINE_USE_ALL, 1))) return { decision: "refuse", only: bare(DECLINE_USE_ALL, 1) };
  if (DECLINE_USE.test(value)) return undefined; // a one-reply exclusion: declinesChart handles it
  if (GRANT.test(value)) {
    const confirm = CONFIRM_PREFIX.test(value);
    const rest = confirm ? value.replace(CONFIRM_PREFIX, "") : value;
    return { decision: "grant", only: confirm ? bareRest(rest) : bare(GRANT_ALL), ...(confirm && GRANT.test(rest) ? { confirm: true as const } : {}) };
  }
  return undefined;
}

// A consultant reply that states chart placements ("Moon in Capricorn", "Saturn — Aries, house 5", "your lagna").
// In a refused room such replies, written while consent was given, stay out of provider history (BUG-001).
const PLANET = String.raw`(?:sun|moon|mars|mercury|jupiter|venus|saturn|rahu|ketu|uranus|neptune|pluto|north\s+node|south\s+node|chiron|surya|chandra|mangal|budh|guru|brihaspati|shukra|shani|सूर्य|चंद्र|चन्द्र|मंगल|बुध|गुरु|शुक्र|शनि|राहु|केतु)`;
const SIGN = String.raw`(?:aries|taurus|gemini|cancer|leo|virgo|libra|scorpio|sagittarius|capricorn|aquarius|pisces|mesha|vrishabha|mithuna|karka|simha|kanya|tula|vrishchika|dhanu|makara|kumbha|meena|मेष|वृषभ|मिथुन|कर्क|सिंह|कन्या|तुला|वृश्चिक|धनु|मकर|कुंभ|कुम्भ|मीन)`;
const PLACEMENT = new RegExp([
  String.raw`(?<![\p{L}\p{N}])${PLANET}(?![\p{L}\p{N}])[^.\n]{0,24}?(?<![\p{L}\p{N}])(?:${SIGN}|(?:\d{1,2}(?:st|nd|rd|th)?\s+house|house\s+\d{1,2}|भाव\s*\d{1,2}|\d{1,2}\s*(?:वें|वां)?\s*भाव))(?![\p{L}\p{N}])`,
  String.raw`\byour\s+(?:${SIGN}\s+)?(?:lagna|ascendant|rising|moon\s+sign|sun\s+sign|nakshatra|mahadasha|dasha)\b`,
  String.raw`\b(?:aapk[aei]|tumhar[aei]|aapki)\s+(?:lagna|kundali|kundli|rashi|nakshatra|dasha)\b`,
  String.raw`(?:आपक[ाीे]|तुम्हार[ाीे])\s*(?:लग्न|कुंडली|कुण्डली|राशि|नक्षत्र|दशा)`,
].join("|"), "iu");
export const mentionsChartPlacement = (text: string) => PLACEMENT.test(text);

/** Shown in place of an earlier chart reply while the room's consent is withdrawn. */
export const chartConsentWithdrawnNotice = "This chart reply is hidden because you withdrew permission to use your saved birth details in this conversation.";

/** The local acknowledgement for a consent decision. It never contains a profile value. */
export function chartConsentReply(decision: "refuse" | "grant" | "refused" | "refuse-unsaved" | "grant-unsaved" | "grant-confirm",
  language: "en" | "hi" | "mixed" | "hinglish" | "roman-hi" | string, everywhere = false) {
  const hindi = language === "hi" || language === "mixed";
  const roman = !hindi && language !== "en";
  // A grant the room could not tell was sent after the withdrawal (stale, or from a client that reports no consent
  // version) is not applied: the withdrawal stands until the seeker confirms in a new message.
  if (decision === "grant-confirm") {
    return hindi ? `आपने इस बातचीत में अनुमति वापस ली थी, इसलिए मैंने इसे अभी फिर से चालू नहीं किया है और आपके सहेजे गए जन्म विवरण का उपयोग नहीं करूँगा। अगर आप सच में अनुमति देना चाहते हैं, तो पुष्टि के लिए लिखें: "${CHART_CONSENT_CONFIRMATION}"।`
      : roman ? `Aapne is baatcheet mein permission wapas li thi, isliye maine use abhi dobara chalu nahi kiya hai aur aapki saved birth details use nahi karunga. Agar aap sach mein permission dena chahte hain, to confirm karne ke liye likhiye: "${CHART_CONSENT_CONFIRMATION}".`
      : `You withdrew permission in this conversation, so I haven't turned it back on yet and won't use your saved birth details. If you do want to allow it again, please confirm by sending "${CHART_CONSENT_CONFIRMATION}".`;
  }
  // The room could not record the choice: never claim it was saved. Nothing private is used either way.
  if (decision === "refuse-unsaved") {
    return hindi ? "ठीक है, इस उत्तर में मैं आपके सहेजे गए जन्म विवरण का उपयोग नहीं करूँगा। लेकिन अभी मैं आपकी यह पसंद सहेज नहीं सका, इसलिए कृपया थोड़ी देर बाद इसे फिर से भेजें।"
      : roman ? "Theek hai, is jawab mein main aapki saved birth details use nahi karunga. Lekin abhi main aapki yeh choice save nahi kar paaya, isliye thodi der baad ise dobara bhejiye."
      : "Understood. I won't use your saved birth details for this reply, but I couldn't save that choice just now. Please send it again in a moment so it applies to the rest of this conversation.";
  }
  if (decision === "grant-unsaved") {
    return hindi ? "मैं अभी आपकी अनुमति सहेज नहीं सका, इसलिए मैं अभी भी आपके सहेजे गए जन्म विवरण का उपयोग नहीं करूँगा। कृपया थोड़ी देर बाद फिर से कोशिश करें।"
      : roman ? "Main abhi aapki permission save nahi kar paaya, isliye main abhi bhi aapki saved birth details use nahi karunga. Thodi der baad dobara koshish kijiye."
      : "I couldn't save your permission just now, so I still won't use your saved birth details. Please try again in a moment.";
  }
  // Saved on the profile (28 Dec 2026): the choice applies in every astrology chat, and the reply says so.
  if (decision === "refuse" && everywhere) {
    return hindi ? "ठीक है। अब आपके सहेजे गए जन्म विवरण न यहाँ इस्तेमाल होंगे, न आपकी बाकी astrology चैट में, और आपकी कुंडली की गणना भी नहीं होगी, जब तक आप फिर से अनुमति न दें। मैं astrology के सामान्य सवालों में मदद कर सकता हूँ। बाद में अनुमति देना चाहें तो लिखिए: \"You can use my saved birth details\"।"
      : roman ? "Theek hai. Ab aapki saved birth details na yahan use hongi, na aapke baaki astrology chats mein, aur aapki kundali calculate nahi hogi, jab tak aap dobara permission na dein. Main astrology ke general sawaalon mein madad kar sakta hoon. Baad mein permission dena chahein to likhiye: \"You can use my saved birth details\"."
      : "Understood. Your saved birth details won't be used and your chart won't be calculated, here or in your other astrology chats, until you allow it again. I can still help with general astrology questions. If you change your mind, say \"You can use my saved birth details\".";
  }
  if (decision === "grant" && everywhere) {
    return hindi ? "धन्यवाद। अब मैं आपके सहेजे गए जन्म विवरण से कुंडली पढ़ सकता हूँ, यहाँ भी और आपकी बाकी astrology चैट में भी, जब तक आप मना न करें। जब चाहें, रीडिंग के लिए पूछिए।"
      : roman ? "Shukriya. Ab main aapki saved birth details se kundali padh sakta hoon, yahan bhi aur aapke baaki astrology chats mein bhi, jab tak aap mana na karein. Jab chahein, reading ke liye poochiye."
      : "Thank you. I can now use your saved birth details for chart readings, here and in your other astrology chats, until you say otherwise. Ask for a reading whenever you're ready.";
  }
  if (decision === "refuse") {
    return hindi ? "ठीक है। इस बातचीत में मैं आपके सहेजे गए जन्म विवरण का उपयोग नहीं करूँगा और आपकी कुंडली की गणना नहीं करूँगा। मैं ज्योतिष के सामान्य प्रश्नों में मदद कर सकता हूँ। अगर आप बाद में अनुमति देना चाहें, तो लिखें: \"आप मेरे सहेजे गए जन्म विवरण का उपयोग कर सकते हैं\"।"
      : roman ? "Theek hai. Is baatcheet mein main aapki saved birth details use nahi karunga aur aapki kundali calculate nahi karunga. Main astrology ke general sawaalon mein madad kar sakta hoon. Baad mein permission dena chahein to likhiye: \"You can use my saved birth details\"."
      : "Understood. I won't use your saved birth details or calculate your chart in this conversation. I can still help with general astrology questions. If you change your mind, say \"You can use my saved birth details\".";
  }
  if (decision === "refused") {
    return hindi ? "आपने इस बातचीत में अपने सहेजे गए जन्म विवरण के उपयोग की अनुमति नहीं दी है, इसलिए मैं आपकी कुंडली की गणना या उसे पढ़ नहीं सकता। अनुमति देने के लिए लिखें: \"आप मेरे सहेजे गए जन्म विवरण का उपयोग कर सकते हैं\"।"
      : roman ? "Aapne is baatcheet mein apni saved birth details use karne ki permission nahi di hai, isliye main aapki kundali calculate ya read nahi kar sakta. Permission dene ke liye likhiye: \"You can use my saved birth details\"."
      : "You haven't given permission to use your saved birth details in this conversation, so I can't calculate or read your chart. To allow it, say \"You can use my saved birth details\".";
  }
  return hindi ? "धन्यवाद। इस बातचीत में अब मैं आपके सहेजे गए जन्म विवरण का उपयोग कर सकता हूँ। जब चाहें, कुंडली रीडिंग के लिए पूछें।"
    : roman ? "Shukriya. Ab is baatcheet mein main aapki saved birth details use kar sakta hoon. Jab chahein, chart reading ke liye poochiye."
    : "Thank you. I can use your saved birth details in this conversation again. Ask for a chart reading whenever you're ready.";
}
