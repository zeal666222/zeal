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
  + String.raw`|(?:कुंडली|चार्ट)[^।!?]{0,40}?नहीं\s+(?:देख|पढ़)\s*(?:सकती|सकता|सकते)`, "iu");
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
    if (room.category === "NUMEROLOGIST" && NUMBER_DENIAL.test(sentence)) return once("number", sentence, NUMBER_NOTE[locale]);
    if (room.roomSpread && room.category === "TAROT" && SPREAD_DENIAL.test(sentence)) return once("spread", sentence, SPREAD_NOTE[locale]);
    if (specialty?.test(sentence)) return "";
    return sentence;
  }).join("");
  return out === text ? text : out.replace(/[ \t]{2,}/gu, " ").trim();
}
