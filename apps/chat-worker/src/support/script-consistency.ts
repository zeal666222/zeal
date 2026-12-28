// A Roman-script (Hinglish / Roman Hindi) conversation gets a Roman-script reply. A model reply written in Roman script
// sometimes slips in a Devanagari word ("apne वर्तमान aur sapne ke job…", Amara live test, 28 Dec 2026); such words
// are written out in everyday Roman spelling ("vartamaan"). A reply that is mostly Devanagari is left to the other
// language checks: this only keeps one script inside an otherwise Roman reply.
import type { ConversationLanguage } from "./multilingual";

const DEVANAGARI_WORD = /[ऀ-ॿ]+/gu;
const CONSONANT: Record<string, string> = {
  "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "n", "च": "ch", "छ": "chh", "ज": "j", "झ": "jh", "ञ": "n",
  "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n", "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n",
  "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m", "य": "y", "र": "r", "ल": "l", "ळ": "l", "व": "v",
  "श": "sh", "ष": "sh", "स": "s", "ह": "h",
  "क़": "q", "ख़": "kh", "ग़": "g", "ज़": "z", "ड़": "r", "ढ़": "rh", "फ़": "f", "य़": "y",
};
const NUKTA: Record<string, string> = { "क": "q", "ख": "kh", "ग": "g", "ज": "z", "ड": "r", "ढ": "rh", "फ": "f" };
const VOWEL: Record<string, string> = { "अ": "a", "आ": "aa", "इ": "i", "ई": "ee", "उ": "u", "ऊ": "oo", "ऋ": "ri", "ए": "e", "ऐ": "ai",
  "ओ": "o", "औ": "au", "ऑ": "o", "ऍ": "e" };
const SIGN: Record<string, string> = { "ा": "aa", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo", "ृ": "ri", "े": "e", "ै": "ai", "ो": "o", "ौ": "au",
  "ॉ": "o", "ॅ": "e" };
const HALANT = "्";
const NUKTA_SIGN = "़";
const NASAL: Record<string, string> = { "ं": "n", "ँ": "n", "ः": "h" };
const DIGIT = "०१२३४५६७८९";

type Unit = { c?: string; v: string; inherent: boolean; nasal: string };

// Short words whose everyday Roman spelling the letter rules do not give.
const COMMON: Record<string, string> = { "में": "mein", "मैं": "main", "हैं": "hain", "नहीं": "nahi", "यह": "yeh", "वह": "woh", "और": "aur",
  "भी": "bhi", "कि": "ki", "की": "ki", "ही": "hi", "हूँ": "hoon", "हूं": "hoon", "क्या": "kya", "क्यों": "kyon" };

/** Everyday Roman spelling of one Devanagari word, with the usual Hindi dropping of the silent "a". */
export function romanizeHindiWord(word: string) {
  const common = COMMON[word.normalize("NFC")];
  if (common) return common;
  const units: Unit[] = [];
  const chars = [...word.normalize("NFC")];
  let out = "";
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]!;
    const digit = DIGIT.indexOf(ch);
    if (digit >= 0) { out += flush(units) + String(digit); continue; }
    if (ch === "।" || ch === "॥") { out += flush(units) + "."; continue; }
    if (CONSONANT[ch] !== undefined) {
      const nukta = chars[i + 1] === NUKTA_SIGN && NUKTA[ch] !== undefined;
      if (nukta) i++;
      units.push({ c: nukta ? NUKTA[ch] : CONSONANT[ch], v: "a", inherent: true, nasal: "" });
      continue;
    }
    if (VOWEL[ch] !== undefined) { units.push({ v: VOWEL[ch]!, inherent: false, nasal: "" }); continue; }
    const last = units.at(-1);
    if (!last) continue;
    if (SIGN[ch] !== undefined && last.c !== undefined && last.inherent) { last.v = SIGN[ch]!; last.inherent = false; }
    else if (ch === HALANT && last.c !== undefined) { last.v = ""; last.inherent = false; }
    else if (NASAL[ch] !== undefined) last.nasal = NASAL[ch]!;
  }
  return out + flush(units);
}

function flush(units: Unit[]) {
  if (!units.length) return "";
  const n = units.length;
  // Word-final inherent "a" is silent ("vartamaan", not "vartamaana"), except in a one-letter word ("na") and after a
  // consonant cluster ("lakshya", "dhairya").
  if (n > 1 && units[n - 1]!.inherent && units[n - 1]!.c && !units[n - 1]!.nasal && units[n - 2]!.v !== "") units[n - 1]!.v = "";
  // Medial: a vowel, then a consonant with an inherent "a", then a consonant with a vowel drops that "a" ("sapna").
  for (let i = 1; i < n - 1; i++) {
    const u = units[i]!;
    const before = units[i - 1]!;
    const after = units[i + 1]!;
    if (u.inherent && u.c && !u.nasal && before.v && after.c && after.v) { u.v = ""; u.inherent = false; i++; }
  }
  const text = units.map((u, i) => {
    // Word-final long vowels are written short, as in everyday Hinglish ("sapna", "naukri").
    const v = i === n - 1 ? (u.v === "aa" && u.c ? "a" : u.v === "ee" ? "i" : u.v === "oo" ? "u" : u.v) : u.v;
    return (u.c ?? "") + v + u.nasal;
  }).join("");
  units.length = 0;
  return text;
}

/** In a Roman-script conversation, Devanagari words inside a mostly Roman reply are written in Roman script. */
export function keepRomanScript(text: string, language: ConversationLanguage) {
  if (language !== "roman-hi" && language !== "hinglish") return text;
  const devanagari = text.match(/[ऀ-ॿ]/gu)?.length ?? 0;
  if (!devanagari) return text;
  const latin = text.match(/\p{Script=Latin}/gu)?.length ?? 0;
  if (latin <= devanagari) return text;
  return text.replace(DEVANAGARI_WORD, (word) => romanizeHindiWord(word));
}
