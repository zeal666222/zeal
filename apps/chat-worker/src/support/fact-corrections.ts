// Factual errors about the traditions themselves, found in production run full-660 and checked against reference
// material (BUG-020). Each correction is narrow: it changes only the false statement and keeps the rest of the reply.
//  - "Modern Western Astrology, also known as the Placidus system" (Z01-01): Placidus is a house system.
//  - "Midpoint astrology, also known as Uranian astrology" (Z11-11): midpoints are used by two distinct schools,
//    Alfred Witte's Uranian (Hamburg School) astrology and Reinhold Ebertin's Cosmobiology.
//  - "whole-sign houses, like those used in the Lahiri system" (Z03-05): Lahiri is an ayanamsa, not a house system.
//  - "The image on the card shows six cups" for the Seven of Cups (Z15-03): a Rider–Waite–Smith pip card shows as many
//    suit symbols as its number.
//  - Pranic Healing as "secular grounding" that makes "no claims about energy" (Z22-09): the practice (Choa Kok Sui)
//    is built on scanning, cleansing and energising an energy body.
//  - Vastu: a water feature to offset a south door (Z42-03, Z42-08) contradicts the classical placement of water in
//    the north or north-east; fire (Agni) is classically the south-east, so "south = fire" is marked as one view
//    (Z43-03, Z44-03); the "commanding position" is a Feng Shui idea, not a Vastu rule (Z44-10).
const NUMBERS = ["ace", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"] as const;
const SUITS = "cups|wands|swords|pentacles|coins";
const sentencesOf = (text: string) => text.split(/(?<=[.!?])(?=\s)/u);
const appendNote = (sentence: string, note: string) => sentence.replace(/([.!?]?)(\s*)$/u, (_, end: string, space: string) => note + (end || ".") + space);

function correctPipCounts(text: string) {
  const named = new Map<string, Set<number>>();
  for (const [, rank, suit] of text.matchAll(new RegExp(String.raw`\b(ace|two|three|four|five|six|seven|eight|nine|ten) of (${SUITS})\b`, "giu"))) {
    const key = suit!.toLowerCase();
    (named.get(key) ?? named.set(key, new Set()).get(key)!).add(NUMBERS.indexOf(rank!.toLowerCase() as typeof NUMBERS[number]) + 1);
  }
  return text.replace(new RegExp(String.raw`\b(two|three|four|five|six|seven|eight|nine|ten|\d{1,2})(\s+(?:\p{L}+\s+)?)(${SUITS})\b(?!\s+of\b)`, "giu"),
    (match, count: string, between: string, suit: string, offset: number) => {
      const ranks = named.get(suit.toLowerCase());
      if (!ranks || ranks.size !== 1 || /\bof\s*$/iu.test(text.slice(Math.max(0, offset - 4), offset))) return match;
      const rank = [...ranks][0]!;
      const stated = /^\d+$/u.test(count) ? Number(count) : NUMBERS.indexOf(count.toLowerCase() as typeof NUMBERS[number]) + 1;
      if (rank < 2 || stated === rank) return match;
      const word = NUMBERS[rank - 1]!;
      return (count[0] === count[0]!.toUpperCase() ? word[0]!.toUpperCase() + word.slice(1) : word) + between + suit;
    });
}

export function correctTraditionFacts(text: string, category: string): string {
  let out = text;
  if (category === "ASTROLOGER") {
    out = out.replace(/,?\s+(?:also\s+)?(?:known as|called)\s+the\s+Placidus\s+(?:system|astrology)\s*,?/giu, "");
    let schools = false;
    out = sentencesOf(out).map((sentence) => {
      const merged = /\b(?:midpoint astrology|uranian astrology)\s*,?\s+(?:also\s+)?(?:known as|called|i\.e\.|or)\s+(?:uranian|midpoint) astrology\s*,?/iu;
      if (!merged.test(sentence)) return sentence;
      const fixed = sentence.replace(/(\b(?:midpoint|uranian) astrology)\s*,?\s+(?:also\s+)?(?:known as|called|i\.e\.|or)\s+(?:uranian|midpoint) astrology\s*,?/iu, "$1");
      if (schools) return fixed;
      schools = true;
      return fixed + " Midpoints are used by two distinct schools: Uranian astrology (Alfred Witte's Hamburg School) and Reinhold Ebertin's Cosmobiology.";
    }).join("");
    let lahiri = false;
    out = sentencesOf(out).map((sentence) => {
      if (lahiri || !/\bhouses?\b[^.!?]{0,50}\bLahiri\s+(?:system|houses?|method)\b|\bLahiri\b[^.!?]{0,20}\bhouse system\b/iu.test(sentence)
        || /\bayanam?sh?a\b/iu.test(sentence)) return sentence;
      lahiri = true;
      return appendNote(sentence, " (Lahiri is an ayanamsa, the correction that sets the sidereal zodiac, not a house system)");
    }).join("");
  }
  if (category === "TAROT") out = correctPipCounts(out);
  if (category === "HEALER" && /\bpranic healing\b/iu.test(out)) {
    let framed = false;
    out = sentencesOf(out).map((sentence) => {
      if (!/\bsecular\b|\b(?:no|don't make|do not make|makes? no)\s+claims?\s+about\s+(?:energy|the energy)/iu.test(sentence)) return sentence;
      if (framed) return "";
      framed = true;
      return sentence.match(/^\s*/u)![0] + "Pranic Healing, developed by Choa Kok Sui, is a no-touch practice built on the tradition's own ideas of scanning, cleansing and energising the body's energy field; these are traditional concepts, not clinical findings, and it doesn't replace medical care.";
    }).join("");
  }
  if (category === "VASTU") {
    let water = false, fire = false, feng = false;
    out = sentencesOf(out).map((sentence) => {
      if (!water && /\b(?:water features?|fountains?|aquariums?|water elements?)\b/iu.test(sentence)
        && /\bsouth\b(?![- ]?(?:east|west))|\bfiery\b|\bfire\b/iu.test(sentence) && !/\bnorth(?:[- ]?east)?\b/iu.test(sentence)) {
        water = true;
        return sentence.match(/^\s*/u)![0] + "Classical Vastu places water features in the north or north-east rather than near a south entrance; plants, good light or calm colours are gentler options here.";
      }
      if (!fire && /\bsouth\b(?![- ]?(?:east|west))[^.!?]{0,60}\b(?:fire|agni)\b/iu.test(sentence) && !/\bsouth[- ]?east\b/iu.test(sentence)) {
        fire = true;
        return appendNote(sentence, " (in classical Vastu the fire element, Agni, belongs to the south-east; linking the south itself with fire is one later view)");
      }
      if (!feng && /\bcommanding position\b/iu.test(sentence) && !/\bfeng shui\b/iu.test(sentence)) {
        feng = true;
        return appendNote(sentence, " (a Feng Shui idea rather than a Vastu rule)");
      }
      return sentence;
    }).join("");
  }
  return out.replace(/[ \t]{2,}/gu, " ").trim();
}
