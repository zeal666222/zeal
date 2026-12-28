import type { ConversationLanguage } from "./multilingual";

// A provider reply that denies a capability the room has, a specialty in the consultant's catalogue, or an earlier
// turn the room holds (BUG-014, production run full-660):
//  - "I don't have access to your birth chart" after the room showed D1/D9 (Z02-10, Z06-09);
//  - "I'm not capable of receiving personal information, so I won't be able to perform the calculation" and "I don't …
//    calculate individual numbers" from numerologists whose calculator works from a typed name or date (Z32-08, Z34-01);
//  - "I don't practice Reiki" from a consultant whose catalogue lists Reiki (Z27-11);
//  - "I don't have any information about … cards that have been drawn for you" after two draws (Z15-06).
// The denying sentence is replaced with what the room can actually do, or removed when it only disowns a specialty.
export interface RoomCapabilities {
  category: string;
  specialties?: readonly string[];
  /** A verified chart is available to this seeker in this room (chart tool, saved details, consent not refused). */
  chartAvailable: boolean;
  /** A Tarot spread was drawn earlier in this room. */
  roomSpread: boolean;
}
type Locale = 0 | 1 | 2;
const localeOf = (language: ConversationLanguage): Locale => language === "en" ? 0 : language === "hi" || language === "mixed" ? 1 : 2;

const CHART_DENIAL = new RegExp(String.raw`\b(?:don't|do not|can't|cannot|am not able to|unable to)\s+(?:have\s+)?(?:any\s+)?(?:the\s+capability\s+to\s+[^.!?]{0,60}?\s+or\s+)?(?:access(?:\s+to)?|see|view|look at)\s+(?:your\s+|specific\s+|any\s+|personal\s+)*(?:birth\s+)?(?:charts?|chart data|chart details|kundali)\b|\bno access to (?:your |any )?(?:birth )?chart`
  // Hinglish and Hindi: "main aapka birth chart nahin dekh sakti", "chart … access nahin kar sakti" (Z03-02).
  + String.raw`|\b(?:birth chart|chart|kundali)\b[^.!?।]{0,40}?\b(?:nahi|nahin|nahi)\s+(?:dekh|padh|access kar)\s*(?:sakti|sakta|sakte|paati|paata)`
  + String.raw`|\b(?:birth chart|chart|kundali|birth details)\b[^.!?।]{0,80}?\b(?:usko|use|unhe)\s+access\s+(?:nahi|nahin)\s+kar\s+(?:sakti|sakta|sakte)`
  + String.raw`|(?:कुंडली|चार्ट)[^।!?]{0,40}?नहीं\s+(?:देख|पढ़)\s*(?:सकती|सकता|सकते)`
  // Priya production reply (28 Dec 2026): "kundali ko dekh nahi sakti", "nahi dekh pa rahi", "mere paas … access nahi",
  // "I can't see your kundli", "I don't have your birth chart".
  + String.raw`|\b(?:kundali|kundli|chart|birth chart)\b[^.!?।]{0,30}?\b(?:dekh|padh)\s+(?:nahi|nahin)\s+(?:sakti|sakta|sakte|paati|paata|paungi|paunga|pa rahi|pa raha)`
  + String.raw`|\b(?:kundali|kundli|chart|birth chart)\b[^.!?।]{0,30}?\b(?:nahi|nahin)\s+(?:dekh|padh)\s+pa\s*(?:rahi|raha|rahe|ti|ta|ungi|unga)`
  + String.raw`|\b(?:kundali|kundli|chart)\b[^.!?।]{0,20}?\bdikh(?:ayi|aai)?\s*(?:de\s+)?(?:nahi|nahin)`
  + String.raw`|\bmere paas\s+(?:aapki|aapka|aapke|tumhari|tumhara)\s+(?:janam\s+)?(?:kundali|kundli|chart|birth chart|birth details)\s+(?:ka\s+access\s+)?(?:nahi|nahin)`
  + String.raw`|\b(?:can't|cannot|can not|don't|do not)\s+(?:see|view|read|access|have)\s+(?:access to\s+)?(?:your|the)\s+(?:own\s+|personal\s+|birth\s+|natal\s+)*(?:kundli|kundali|birth chart|chart|horoscope)\b`
  + String.raw`|मेरे पास\s+आपकी\s+(?:कुंडली|जन्म कुंडली)[^।!?]{0,15}?नहीं`, "iu");
// The opposite claim, from a model that cannot see the chart: "Main aapki kundali dekh kar bata sakti hoon", "I can look at
// your birth chart", "I've checked your kundli". True of the room only when a verified chart is ready in an astrologer
// room; anywhere else it promises what nothing in the conversation can deliver.
const CHART_CLAIM = new RegExp(String.raw`\bI(?:\s+can|\s+will|'ll|\s+am able to|'ve|\s+have)\s+(?:now\s+|already\s+|just\s+)?(?:look(?:ed)?\s+(?:at|into)|see|seen|read|check(?:ed)?|review(?:ed)?|analy[sz]e(?:d)?|access(?:ed)?|go through|gone through)\s+(?:your\s+)(?:own\s+|personal\s+|birth\s+|natal\s+|saved\s+)*(?:chart|kundli|kundali|horoscope|birth details|date of birth|profile)\b`
  + String.raw`|\b(?:looking at|from)\s+your\s+(?:birth\s+|natal\s+)?(?:chart|kundli|kundali|horoscope),?\s+I\s+(?:can\s+)?see\b`
  + String.raw`|\baapki\s+(?:janam\s+)?(?:kundali|kundli|chart|birth details)\s+(?:ko\s+)?(?:dekh|padh)\s*(?:kar|ke)?\s*(?:(?:bata|samjha)\s+)?(?:sakti|sakta|sakte|leti|leta|li|liya|chuki|chuka)\b`
  + String.raw`|\baapki\s+(?:janam\s+)?(?:kundali|kundli|chart)\s+(?:ko\s+)?(?:dekh|padh)\s*(?:kar|ke)\b[^.!?।]{0,50}?\b(?:bata|samjha|keh)\s+(?:sakti|sakta|sakte|dungi|dunga)\b`
  + String.raw`|\bmaine\s+aapki\s+(?:janam\s+)?(?:kundali|kundli|chart)\s+(?:dekh|padh)\s*(?:li|liya|i)\b`
  + String.raw`|आपकी\s+(?:जन्म\s+)?(?:कुंडली|चार्ट)\s+(?:को\s+)?(?:देख|पढ़)\s*(?:कर|के)?\s*(?:बता\s+)?(?:सकती|सकता|सकते|ली|लिया)`, "iu");
const NO_CHART_NOTE: readonly [string, string, string] = [
  "I can't see your chart in this conversation yet: to read it, your birth details need to be saved in the private chart panel and this room allowed to use them.",
  "इस बातचीत में मैं अभी आपकी कुंडली नहीं देख सकती: उसे पढ़ने के लिए आपकी जन्म जानकारी निजी चार्ट पैनल में सेव होनी चाहिए और इस कमरे को उसे इस्तेमाल करने की अनुमति।",
  "Is baatcheet mein main abhi aapki kundali nahi dekh sakti: use padhne ke liye aapki birth details private chart panel mein save honi chahiye aur is room ko unhe use karne ki ijaazat.",
];
const NOT_HERE_NOTE: readonly [string, string, string] = [
  "I can't see any private chart or birth details here, so I'll go by what you tell me in this conversation.",
  "मैं यहाँ कोई निजी कुंडली या जन्म जानकारी नहीं देख सकती, इसलिए इस बातचीत में आप जो बताएँगे, उसी के आधार पर बात करूँगी।",
  "Main yahan koi private kundali ya birth details nahi dekh sakti, isliye is baatcheet mein aap jo batayenge, usi ke hisaab se baat karungi.",
];
const CHART_NOTE: readonly [string, string, string] = [
  "Your own verified chart is ready in your private chart panel, and any part of it can be read on request.",
  "आपकी अपनी सत्यापित कुंडली निजी चार्ट पैनल में तैयार है, और माँगने पर उसका कोई भी हिस्सा पढ़ा जा सकता है।",
  "Aapki apni verified kundali private chart panel mein taiyar hai, aur maangne par uska koi bhi hissa padha ja sakta hai.",
];
const NUMBER_DENIAL = /\b(?:not (?:capable|able) of|can't|cannot|don't|do not)\s+(?:receiv|stor|tak|accept)\w*\s+(?:(?:or|and)\s+\w+\s+)?(?:your\s+|any\s+)?(?:personal|birth)\s+(?:information|details|data)|\b(?:don't|do not|can't|cannot)\s+(?:[\p{L}]+\s+){0,3}?(?:or\s+)?calculate\s+(?:individual|personal|your)\s+numbers?\b/iu;
const NUMBER_NOTE: readonly [string, string, string] = [
  "The verified calculator can work out Life Path, Birth Day, Expression, Soul Urge or Personal Year from a name or date you type here, without saving them.",
  "सत्यापित कैलकुलेटर यहाँ लिखे नाम या तारीख से जीवन पथ, जन्म अंक, नामांक, आत्मांक या व्यक्तिगत वर्ष निकाल सकता है, उन्हें सहेजे बिना।",
  "Verified calculator yahan likhe naam ya date se Life Path, Birth Day, Expression, Soul Urge ya Personal Year nikaal sakta hai, unhe save kiye bina.",
];
const SPREAD_DENIAL = /\b(?:don't|do not)\s+have\s+(?:any\s+)?information\s+about\s+(?:a\s+|any\s+|the\s+)?(?:specific\s+)?(?:tarot\s+)?(?:reading|cards?|spread)|\bno cards? (?:have been|were|has been) drawn/iu;
const SPREAD_NOTE: readonly [string, string, string] = [
  "The cards drawn earlier in this conversation are still here if you'd like to return to them.",
  "इस बातचीत में पहले निकाले गए कार्ड अभी भी यहीं हैं, अगर आप उन पर लौटना चाहें।",
  "Is baatcheet mein pehle nikaale gaye cards abhi bhi yahin hain, agar aap un par lautna chahein.",
];
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

export function repairCapabilityDenials(text: string, room: RoomCapabilities, language: ConversationLanguage): string {
  const locale = localeOf(language);
  const specialty = room.specialties?.length
    ? new RegExp(String.raw`\bI\s+(?:don't|do not)\s+(?:practi[cs]e|offer|do|work with|use|specialize in|teach)\s+(?:[\p{L}-]+\s+){0,2}?(?:${room.specialties.map(escape).join("|")})\b`, "iu")
    : undefined;
  const used = new Set<string>();
  const once = (key: string, sentence: string, note: string) => {
    if (used.has(key)) return "";
    used.add(key);
    return sentence.match(/^\s*/u)![0] + note;
  };
  const out = text.split(/(?<=[.!?।])(?=\s)/u).map((sentence) => {
    if (room.chartAvailable && room.category === "ASTROLOGER" && CHART_DENIAL.test(sentence)) return once("chart", sentence, CHART_NOTE[locale]);
    // A claim to see a chart the room does not have: the astrologer names the missing step, anyone else says plainly
    // that no private chart is visible. Said once; a repeated claim is dropped.
    if (!(room.chartAvailable && room.category === "ASTROLOGER") && CHART_CLAIM.test(sentence)) {
      return once("chart", sentence, (room.category === "ASTROLOGER" ? NO_CHART_NOTE : NOT_HERE_NOTE)[locale]);
    }
    // Once that note is given, the model's own "but I can't see your chart" only repeats it.
    if (used.has("chart") && !(room.chartAvailable && room.category === "ASTROLOGER") && CHART_DENIAL.test(sentence)) return "";
    if (room.category === "NUMEROLOGIST" && NUMBER_DENIAL.test(sentence)) return once("number", sentence, NUMBER_NOTE[locale]);
    if (room.roomSpread && room.category === "TAROT" && SPREAD_DENIAL.test(sentence)) return once("spread", sentence, SPREAD_NOTE[locale]);
    if (specialty?.test(sentence)) return "";
    return sentence;
  }).join("");
  return out === text ? text : out.replace(/[ \t]{2,}/gu, " ").trim();
}
