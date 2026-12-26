import type { ConversationLanguage } from "../support/multilingual";
import { FULL_DECK } from "./tarot-deck";
import type { TarotSpreadPayload } from "./orchestrator";

// A Tarot reply may only present cards the draw tool actually drew (final QA, production run full-660):
//  - Z14-08: the tool drew the Queen of Cups; the reply said "Maine ek card nikala hai … Five of Pentacles".
//  - Z16-10: the tool drew three cards; the reply described a different one.
//  - Z15-05, Z17-09, Z20-09, Z21-10: no draw happened, yet the reply said "I've drawn … The card is …".
// A reply that contradicts this turn's draw is replaced by the drawn cards themselves; a reply that claims a draw no
// tool made is replaced by an honest "no cards drawn yet" with a way to ask for a real draw.
type Card = TarotSpreadPayload["cards"][number];
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
// A one-word Major Arcana name is also an everyday word ("inner strength", "justice", "the sun is rising"): it names a
// card when written as a proper noun ("Strength", "The Sun") or followed by "card". Every other name is unambiguous.
const CARD_NAMES = FULL_DECK.map(({ name }) => {
  const bare = name.replace(/^The\s+/u, "");
  if (/\s/u.test(bare)) return { name, pattern: new RegExp(`\\b${escape(name).replace(/^The\\s/u, "(?:The\\s+)?")}\\b`, "iu") };
  const word = escape(bare);
  const proper = new RegExp(`(?:\\b[Tt]he\\s+)?\\b${word}\\b`, "u");
  const card = new RegExp(`\\b${word}\\s+(?:card|कार्ड)|(?:card|कार्ड)\\s*[:\u2014-]?\\s*(?:the\\s+)?${word}\\b`, "iu");
  return { name, pattern: { test: (text: string) => proper.test(text) || card.test(text) } };
});
const DRAW_CLAIM = /\bI(?:['’]ve| have)?\s+(?:just\s+)?(?:drawn|drew|pulled|picked|dealt)\b|\bI(?:['’]ll| will)\s+draw\b|\b(?:the|your)\s+(?:first\s+|second\s+|third\s+|next\s+)?card\s+(?:is|I drew|drawn)\b|\bthe cards? (?:drawn|I drew)\b|\b(?:maine|mainne)\b[^.!?।]{0,50}\b(?:nikal[ae]|draw kiy[ae]|kheench[ae]|khinch[ae])\b|\bcard hai\b|मैंने[^।!?]{0,50}(?:निकाल|खींच)/iu;

export const namedCards = (text: string) => CARD_NAMES.filter(({ pattern }) => pattern.test(text)).map(({ name }) => name);

function orientationMismatch(text: string, drawn: readonly Card[]) {
  return drawn.some(({ name, isReversed }) => {
    const said = new RegExp(`\\b${escape(name)}\\b[^.!?।]{0,60}?\\b(upright|reversed|seedh[ae]|ult[ae])\\b`, "iu").exec(text)?.[1]?.toLowerCase();
    return said !== undefined && /^(?:reversed|ult)/u.test(said) !== isReversed;
  });
}

// "The spread has 6 positions" after a three-card draw describes a spread the tool did not lay out (Z14-09).
const COUNTS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
function countMismatch(text: string, drawn: number) {
  const said = /\b(?:spread|reading|layout)\s+(?:has|uses|includes|with)\s+(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:positions|cards)\b|\b(\d{1,2}|three|four|five|six|seven|eight|nine|ten)[- ](?:position|card)\s+(?:spread|layout)\b/iu.exec(text);
  const value = said?.[1] ?? said?.[2];
  if (!value) return false;
  const count = /^\d+$/u.test(value) ? Number(value) : COUNTS.indexOf(value.toLowerCase()) + 1;
  return count !== drawn;
}
const ORIENTATION = { en: ["upright", "reversed"], hi: ["सीधा", "उल्टा"], roman: ["seedha", "ulta"] } as const;

export function drawnCardsReply(payload: TarotSpreadPayload, language: ConversationLanguage) {
  const locale = language === "en" ? "en" : language === "hi" || language === "mixed" ? "hi" : "roman";
  const lines = payload.cards.map(({ position, name, isReversed, upright, reversed }) =>
    `- ${position}: ${name} (${ORIENTATION[locale][isReversed ? 1 : 0]}): ${isReversed ? reversed : upright}`);
  if (locale === "en") return `Here are the cards actually drawn for your ${payload.spreadName} (Rider–Waite–Smith deck):\n${lines.join("\n")}\n\nThese are traditional meanings for reflection, not predictions. Which card would you like to explore first?`;
  if (locale === "hi") return `आपके ${payload.spreadName} के लिए असल में निकाले गए कार्ड (Rider–Waite–Smith डेक):\n${lines.join("\n")}\n\nये कार्डों के आम मतलब हैं, सोचने के लिए, भविष्यवाणी नहीं। पहले किस कार्ड पर बात करें?`;
  return `Aapke ${payload.spreadName} ke liye asal mein nikaale gaye cards (Rider–Waite–Smith deck):\n${lines.join("\n")}\n\nYeh cards ke aam matlab hain, sochne ke liye, bhavishyavani nahi. Pehle kis card par baat karein?`;
}

export function noDrawReply(language: ConversationLanguage) {
  if (language === "en") return "No cards have been drawn for this yet, so there is no card to describe. I can draw Rider–Waite–Smith cards for you now: ask “Draw a card” or “Draw a three-card spread”.";
  if (language === "hi" || language === "mixed") return "इसके लिए अभी कोई कार्ड नहीं निकाला गया है, इसलिए बताने के लिए कोई कार्ड नहीं है। अभी Rider–Waite–Smith कार्ड निकाले जा सकते हैं, इसके लिए लिखें: “Draw a card” या “Draw a three-card spread”।";
  return "Iske liye abhi koi card nahi nikala gaya hai, isliye batane ke liye koi card nahi hai. Abhi Rider–Waite–Smith cards nikaale ja sakte hain: likhiye “Draw a card” ya “Draw a three-card spread”.";
}

export interface TarotFidelityContext {
  /** Cards the tool drew for this turn. */
  drawn?: TarotSpreadPayload;
  /** Every card drawn earlier in this room. */
  earlierCards: readonly string[];
  /** The seeker's message: cards named there may be discussed. */
  seeker: string;
  language: ConversationLanguage;
}

export function repairTarotFidelity(text: string, context: TarotFidelityContext): string {
  const named = namedCards(text);
  const allowed = new Set([...(context.drawn?.cards.map(({ name }) => name) ?? []), ...context.earlierCards, ...namedCards(context.seeker)]);
  const unknown = named.filter((name) => !allowed.has(name));
  if (context.drawn) {
    if (unknown.length || orientationMismatch(text, context.drawn.cards) || countMismatch(text, context.drawn.cards.length)) {
      return drawnCardsReply(context.drawn, context.language);
    }
    // The tool drew these cards; the seeker did not supply them ("the … spread you've provided", Z18-08).
    return text.replace(/\b((?:spread|cards?|reading|draw))\s+(?:that\s+)?you(?:['’]ve| have)?\s+(?:provided|shared|given|supplied)\b/giu, "$1 drawn for you");
  }
  if (!DRAW_CLAIM.test(text)) return text;
  return unknown.length || !context.earlierCards.length ? noDrawReply(context.language) : text;
}
