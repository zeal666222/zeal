import { BRIEF, DETAILED, NO_ENDEARMENTS } from "./language";

export const COMMUNICATION_VERSION = "9g-v1";
export type ConversationLanguage = "en" | "hi" | "roman-hi" | "hinglish" | "mixed";
export type LanguageSource = "current-explicit" | "room-explicit" | "current-message" | "recent-message" | "default";

const localeName = "(roman hindi|hindi (?:in|using|with) (?:roman|latin|english) (?:script|letters)|hindi (?:roman|latin) script|devanagari hindi|hinglish|english|hindi|रोमन हिंदी|देवनागरी हिंदी|हिंग्लिश|अंग्रेज़ी|अंग्रेजी|हिन्दी|हिंदी)";
const patterns = [
  new RegExp(String.raw`(?:^|[.!?।,;:]\s*)(?:(?:please|now|actually|instead|from now on|ab|ab se)\s+)*(?:(?:can|could|would|will) you\s+(?:please\s+)?)?(?:reply|answer|respond|write|speak|continue|explain|tell me|switch|use|i (?:would )?prefer|i (?:want|would like) (?:the reply|the answer))\s+(?:(?:only|just|to me|to|this|that|again|it|in)\s+){0,4}${localeName}(?=$|[^\p{L}\p{M}])`, "giu"),
  new RegExp(String.raw`(?:^|[.!?।,;:]\s*)(?:(?:ab|ab se|sirf|please|अब|अब से|सिर्फ|कृपया|अभी)\s+)*${localeName}\s+(?:mein|me|में)\s+(?:reply|answer|batao|batana|bataiye|samjhao|samjhaiye|likho|likhiye|please|जवाब|उत्तर|बताइए|बताओ|समझाइए|लिखिए)(?=$|[^\p{L}\p{M}])`, "giu"),
  new RegExp(String.raw`(?:के बारे में|ke baare mein)\s+${localeName}\s+(?:mein|me|में)\s+(?:batao|bataiye|samjhao|बताइए|समझाइए)(?=$|[^\p{L}\p{M}])`, "giu"),
  new RegExp(String.raw`^\s*${localeName}\s*(?:only|please|hi boliye|ही बोलिए)\s*[.!।]?$`, "giu"),
  // "…in Hinglish." / "…in simple Hinglish."
  // "…in Hinglish without repeating…", "…in Hinglish, using Roman script" (once carried only by the room's earlier choice).
  new RegExp(String.raw`\bin\s+(?:(?:simple|easy|plain|basic|clear|casual|everyday|normal)\s+)?${localeName}(?=\s*(?:[.!?।,;]|$|(?:without|with|using|please|only|too|and)(?=$|[^\p{L}\p{M}])))`, "giu"),
];

const quoted = (text: string) => text.normalize("NFKC")
  .replace(/```[\s\S]*?(?:```|$)|`[^`]*`|“[^”]*”|"[^"]*"|‘[^’]*’|(?<!\p{L})'[^'\n]+'|^\s*>[^\n]*/gmu, " ");

function locale(value: string): ConversationLanguage {
  if (/roman|latin|english letters|रोमन/u.test(value)) return "roman-hi";
  if (/hinglish|हिंग्लिश/u.test(value)) return "hinglish";
  if (/english|अंग्रेज/u.test(value)) return "en";
  return "hi";
}

function languageMatches(source: string) {
  const matches = patterns.flatMap((pattern) => Array.from(source.matchAll(pattern)))
    .filter((match) => !/\b(?:not|never|don[’'"]t)\s+(?:[a-z]+\s+){0,3}$/iu.test(source.slice(0, match.index)))
    .filter((match) => !/^\s+(?:grammar|literature|idioms?|terminology|words?|phrases?|se|or\s+(?:english|hindi|hinglish))\b|^\s+से(?:$|[^\p{L}\p{M}])/iu
      .test(source.slice(match.index + match[0].length)));
  // The last explicit change in the turn wins, including when it uses a different script.
  matches.sort((a, b) => a.index - b.index);
  return matches;
}

export function explicitLanguage(text: string) {
  const last = languageMatches(quoted(text)).at(-1);
  return last?.[1] ? locale(last[1].toLowerCase()) : undefined;
}

// A choice that carries to later turns: a reply-language instruction ("reply in Hinglish", "Hinglish mein likho"), a
// marked change ("from now on", "ab se", "always", "switch to") or a message that is only a language change ("Hinglish
// please"). "Explain this in simple Hinglish" asks for that one explanation; later turns follow their own language
// (BUG-007: a Tarot room answered an English request in Hinglish ten turns later).
const STANDING_VERB = /\b(?:reply|answer|respond|write|speak|talk|continue|switch|use|prefer|likho|likhiye)\b|जवाब|उत्तर|लिखिए/iu;
const STANDING_MARK = /\b(?:from now on|going forward|always|onwards|for the rest|ab se|hamesha|aage se)\b|अब से|हमेशा|आगे से/iu;
// A fixed app confirmation completes the previous request, so it keeps that request's language.
const CONFIRMATION = /^\s*(?:use my saved profile(?: for this numerology reading)?|usa mi perfil guardado para esta lectura numerológica|confirm: you can use my saved birth details|numerology ke liye meri saved profile istemal karo|अंकशास्त्र के लिए मेरी सहेजी प्रोफ़ाइल इस्तेमाल करें)[.!।\s]*$/iu;
// Asking for a language for several separate answers ("explain in Hinglish", later "introduce yourself in Hinglish")
// is still a series of one-off requests, not a stated preference: production Z06-10 and Z06-12 (Fatima) answered later
// English questions in Hinglish that way.
function standingLanguage(text: string) {
  const source = quoted(text);
  const last = languageMatches(source).filter((match) => STANDING_VERB.test(match[0])).at(-1)
    ?? (STANDING_MARK.test(source) || isDeliveryChange(text) ? languageMatches(source).at(-1) : undefined);
  return last?.[1] ? locale(last[1].toLowerCase()) : undefined;
}

export function isDeliveryChange(text: string) {
  const source = quoted(text);
  const matches = languageMatches(source);
  if (!matches.length) return false;
  let remaining = source;
  for (const match of matches.slice().reverse()) {
    remaining = remaining.slice(0, match.index) + " " + remaining.slice(match.index + match[0].length);
  }
  return /^(?:(?:actually|please|instead|now|ab|ab se|कृपया|अब|असल में|thanks|and|or|this time|from now on|only|again|जी|ही|दीजिए|दें|दो|करें)|[\p{P}\s])*$/iu.test(remaining);
}

export type CommunicationPreferences = { language: ConversationLanguage; length?: "brief" | "detailed"; noEndearments: boolean };

// Everyday Hinglish words seen in live chats ("thanks, ek practical tip do", "aur batao", "kuch bhi") (24 Dec).
const romanHindi = new Set("haan ji ki ke ka ko se jo wajah liye baat kaam karna karke ek aur sab dijiye dena dedo dedijiye thik bhi kuch koi kaun kaunsa karun karu dikhao usme isme aap ap aapko aapka aapki tum tumhe mujhe mujko mujhko mujhay hum hume hamein mera meri mere iska isko uska yeh ye woh vo kya kyaa kaise kese kaisa kyun kyu kyon kab kahan kahaan hai hain hee ho hoga hogi hua nahi nahin nhi nai nah tha thi rahe raha rahi batao btao bataiye batana samjhao samjhaiye karo karein kijiye chahiye sakte sakti sakta matlab zara bas thoda bahut bohot zaroor kripya namaste namaskar shukriya dhanyavaad theek accha achha agla pehla doosra pichhla wala wali mein baare rakho chhota lamba vistaar hoon deta deti dunga dungi".split(" "));
const english = new Set("what which why where when who would can could should is are was were the this these that those and for about with please explain tell show meaning means difference read draws need how does do did more beginner example help write use hi hello hey thanks good morning afternoon evening question answers".split(" "));
const englishMix = new Set("career focus simple short brief explain example comparison result detail practice topic today feeling pressure stress check confusing confused please context start switch important spread second position chart signs houses".split(" "));
const ambiguous = /^(?:ok(?:ay)?|h+m+|huh|yes|no|sure|yep|yup|right|got it|haan|ha|nahi|nhi|ji|theek(?: hai)?|achh?a|हाँ|हां|नहीं|जी|ठीक(?: है)?|अच्छा)$/iu;

export function inferConversationLanguage(text: string): ConversationLanguage | undefined {
  const clean = quoted(text).replace(/\[private\]|https?:\/\/\S+|\/practice-numerology/giu, " ");
  const tokens = clean.toLowerCase().match(/[\p{L}\p{M}]+/gu) ?? [];
  if (!tokens.length || ambiguous.test(tokens.join(" "))) return;
  if (/^(?:reset memory|clear (?:chat |conversation )?memory|forget (?:this|our) conversation)$/iu.test(tokens.join(" "))) return "en";
  let hindi = 0;
  let englishCount = 0;
  let mixWords = 0;
  let devanagari = 0;
  for (const token of tokens) {
    if (/\p{Script=Devanagari}/u.test(token)) devanagari++;
    else if (romanHindi.has(token)) hindi++;
    else if (english.has(token)) englishCount++;
    if (!english.has(token) && englishMix.has(token)) mixWords++;
  }
  if (devanagari) return (hindi + englishCount + mixWords >= 2) ? "mixed" : "hi";
  if (hindi) {
    // A Hindi name or isolated overlap in an English clause should not switch it.
    if (hindi === 1 && englishCount >= 2) return "en";
    if (englishCount || mixWords) return "hinglish";
    return "roman-hi";
  }
  if (englishCount || tokens.length >= 4 && tokens.every((token) => /^[a-z]+$/u.test(token))) return "en";
}

const hasRomanHindiWord = (text: string) =>
  (quoted(text).toLowerCase().match(/[\p{L}\p{M}]+/gu) ?? []).some((token) => romanHindi.has(token) && !english.has(token));

// A short request ending in "do" / "de do" / "dedo" ("advice do", "tips de do"), with no English question or subject
// word: "what should I do", "how do I start" and "I do" stay English.
const hinglishImperative = (text: string) => {
  const tokens = quoted(text).toLowerCase().match(/[\p{L}\p{M}]+/gu) ?? [];
  return tokens.length >= 2 && tokens.length <= 6 && /\b(?:do|de do|dedo)[\s?.!।]*$/iu.test(quoted(text).trim())
    && !tokens.some((token) => /^(?:i|you|we|they|he|she|it|what|how|why|which|who|should|can|could|would|will|shall|must|to|not|don|t)$/u.test(token));
};

function mostRecentLanguage(turns: string[], resolve: (turn: string) => ConversationLanguage | undefined) {
  for (const turn of turns) {
    const match = resolve(turn);
    if (match) return match;
  }
}

const DETAIL = /(?:और विस्तार से|खोलकर बताइए|तफ़सील से|tafseel se|vistaar se|detail me(?:in)?\b|poora samjhao)/iu;
const CONCISE = /(?:दो पंक्तियों में|छोटा रखिए|एक वाक्य में|do line(?:s)? mein|chhota rakho|ek jumle mein|kam shabdon mein)/iu;
const LENGTH = new RegExp([DETAIL, DETAILED, CONCISE, BRIEF].map(({ source }) => source).join("|"), "giu");

export function resolveCommunication(request: string, authorizedTurns: string[] = [], fallback: ConversationLanguage = "hinglish", persistLanguage = false) {
  const room = authorizedTurns.slice(-12);
  const explicit = explicitLanguage(request);
  const newest = room.slice().reverse();
  const previousExplicit = explicit ? undefined
    : (CONFIRMATION.test(request) && newest[0] !== undefined ? explicitLanguage(newest[0]) : undefined)
      ?? mostRecentLanguage(newest, standingLanguage);
  const inferred = inferConversationLanguage(request);
  const established = persistLanguage && !explicit && !previousExplicit
    ? mostRecentLanguage(room, (text) => /^(?:hi|hello|hey|namaste|namaskar|thanks|नमस्ते|नमस्कार)[.!।\s]*$/iu.test(text.trim())
      ? undefined : inferConversationLanguage(text)) : undefined;
  // "Thanks, ek practical tip do" in a Hinglish room: one Hindi word among English ones reads as English on its own,
  // but in a room already speaking Hinglish it continues that register instead of switching mid-conversation.
  // "Relationship advice do", "career guidance do" (owner review, 28 Dec 2026): a short request ending in the Hinglish
  // imperative "do" has no word on the Roman Hindi list ("do" is also English), so it read as English mid-conversation.
  const mixedInHinglishRoom = inferred === "en" && (hasRomanHindiWord(request) || hinglishImperative(request))
    && ["hinglish", "roman-hi"].includes(mostRecentLanguage(newest, inferConversationLanguage) ?? "");
  // "Thanks", "ok thanks", "great": an acknowledgement carries no language of its own; the room's language continues.
  const acknowledgementOnly = /^(?:(?:ok(?:ay)?|thanks?|thank you|thx|great|nice|cool|got it|sure|alright)[\s,.!]*)+$/iu.test(request.trim())
    && Boolean(room.length);
  // "Hi", "Hello", "Good morning" carry no language either: a greeting in an ongoing room is answered in its language.
  const greetingOnly = /^(?:hi+|hello+|hey+|good (?:morning|afternoon|evening))(?:[\s,]+(?:there|ji))?[\s,.!]*$/iu.test(request.trim())
    && Boolean(room.length);
  const current = explicit || previousExplicit || acknowledgementOnly || greetingOnly ? undefined : mixedInHinglishRoom ? "hinglish" : inferred;
  const recent = explicit || previousExplicit || current ? undefined
    : greetingOnly ? mostRecentLanguage(newest, (text) => hinglishImperative(text) ? "hinglish" : inferConversationLanguage(text))
    : (established ?? mostRecentLanguage(newest, inferConversationLanguage));
  const source: LanguageSource = explicit ? "current-explicit" : previousExplicit ? "room-explicit"
    : current ? "current-message" : recent ? "recent-message" : "default";
  // A preference changes delivery only. The newest recognized correction wins.
  let length: CommunicationPreferences["length"];
  let noEndearments = false;
  for (const turn of [request, ...newest]) {
    const clean = quoted(turn);
    if (!length) {
      const last = [...clean.matchAll(LENGTH)].at(-1)?.[0];
      if (last) length = DETAIL.test(last) || DETAILED.test(last) ? "detailed" : "brief";
    }
    noEndearments ||= NO_ENDEARMENTS.test(clean);
    if (length && noEndearments) break;
  }
  return { language: explicit ?? previousExplicit ?? current ?? recent ?? fallback, source, length, noEndearments };
}
