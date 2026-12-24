// Structured intake, chart summaries and attachments stay within Zeal. This
// redacts common identifiers in optional conversation text before model egress.
// Free-form text can still be sensitive and requires an approved destination.
const MONTH = String.raw`(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|जनवरी|फ़रवरी|फरवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|सितम्बर|अक्टूबर|नवंबर|नवम्बर|दिसंबर|दिसम्बर)`;
const DAY = String.raw`\p{Nd}{1,2}(?:st|nd|rd|th)?`;
const YEAR = String.raw`\p{Nd}{4}`;
const DATE = new RegExp(String.raw`(?<![\p{L}\p{N}])(?:\p{Nd}{1,4}[-/.]\p{Nd}{1,2}[-/.]\p{Nd}{1,4}|${DAY}\s+${MONTH}[,\s]+${YEAR}|${MONTH}\s+${DAY}[,\s]+${YEAR})(?![\p{L}\p{N}])`, "giu");
const CLOCK = /(?<![\p{L}\p{N}.:])(?:\p{Nd}{1,2}:\p{Nd}{2}(?::\p{Nd}{2})?(?:\s*[ap]\.?m\.?)?|\p{Nd}{1,2}(?:\.\p{Nd}{2})?\s*(?:[ap]\.?m\.?|baje|बजे))(?![\p{L}\p{N}])/giu;
const BIRTH_LINE = /(?:\b(?:(?:my|mera|meri|mere)\s+)?(?:d\.?o\.?b\.?|tob|pob|birth\s*(?:date|time|place|details)|place of birth|date of birth|time of birth)\b|\b(?:i (?:was )?born|born\s+(?:on|in|at)|(?:mera|meri|mere)\s+(?:janam|janm|janma|paidaish)|(?:main|mai)\s+[^.!?\n;]{0,65}?\s+paida\b)|(?:मेरा|मेरी|मेरे)\s+(?:जन्म|पैदाइश)|जन्म\s*(?:तिथि|तारीख|दिनांक|समय|स्थान|स्थल)|मैं\s+[^।.!?\n;]{0,65}?\s+पैदा)[^।!?\n;]*/giu;

export function redactBirthData(text: string) {
  const normalized = text.normalize("NFKC").replace(/\p{Cf}/gu, "");
  let disclosed = false;
  const redacted = normalized.replace(BIRTH_LINE, (clause, offset: number) => {
    // Keep intent-only references and questions about how to use the form.
    if (/^birth details (?:form|provide kar (?:deta|deti) hoon)[.\s]*$/iu.test(clause)) return clause;
    if (/^(?:birth\s*(?:date|time|place|details)|(?:date|time|place) of birth)$/iu.test(clause.trim())) return clause;
    if (/(?:what (?:is|does)|how (?:do|can)|explain)\s+(?:the\s+)?$/iu.test(normalized.slice(0, offset))
        && !/\p{Nd}|[:=]/u.test(clause)) return clause;
    const nextTopic = clause.search(/\.\s+(?=(?:I|Can|Please|What|How|Mujhe|Analy[sz]e|Tell|Show|Explain|Check|Calculate)\b)|\s+(?:and|but)\s+(?=I\s+(?:need|want|am|have been)\b)|\s+aur\s+(?=mujhe\b)|,\s*(?=(?:what|how|can|could|please|tell|explain|show|analy[sz]e|check|career|marriage|love|relationship|health|d\s*-?\s*\d+|kundal[iy]|navam|dasha|panchang|nakshatra|transit|batao|bataiye|samjhao|samjha|dekho|dikhao|meri|mera)\b)/iu);
    // "Using my saved birth details, explain…": a bare label followed by the next topic carries no value.
    if (nextTopic > 0 && /^(?:(?:my|mera|meri|mere)\s+)?(?:birth\s*(?:date|time|place|details)|(?:date|time|place) of birth)$/iu
      .test(clause.slice(0, nextTopic).trim()) && !/\p{Nd}/u.test(clause)) return clause;
    disclosed = true;
    return "[private]" + (nextTopic < 0 ? "" : clause.slice(nextTopic));
  }).replace(DATE, () => {
    disclosed = true;
    return "[private]";
  }).replace(CLOCK, () => {
    disclosed = true;
    return "[private]";
  });
  return { text: redacted, disclosed };
}

const PERSONAL_TEXT: RegExp[] = [
  /<!--tarot:[\s\S]*?-->/giu,
  /!?\[[^\]\r\n]*\]\(\s*[^)\r\n]+\)/gu,
  /(?:https?:\/\/|www\.)[^\s<>"']+/giu,
  /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/giu,
  /\b[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\b/giu,
  /(?<!\p{N})\+?\p{N}(?:[\s().-]*\p{N}){6,}(?!\p{N})/gu,
  /\b\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}\b/gu,
  /\b\d{1,2}:\d{2}(?::\d{2})?\b/gu,
  /\b(?:my name is|my (?:email|address|phone(?: number)?) is|i (?:was born|live) (?:in|at|on)|dob\s*[:=])\s+[^.!?\n;,]+/giu,
  // "Mera naam Rahul hai" discloses a name; "mera naam badalna chahiye?", "kya mera naam lucky hai?" and
  // "mera naam number-wise theek hai?" ask about it. A disclosure never starts with a verb, a judgement or a particle.
  /\bmera naam(?: hai)?\s+(?!(?:(?:badal|chang|numb|numer|spell)[\p{L}\p{M}]*|theek|thik|sahi|galat|lucky|unlucky|shubh|ashubh|kaisa|kaisi|kaise|kya|kyun|kyu|kab|kaun|kitna|achha|accha|acha|ka|ke|ki|se|mein|me|ko|bhi|to|wise|correct|right|wrong|sach|mere|meri|mera|tha)(?![\p{L}\p{M}]))[^.!?\n;,]+/giu,
  /मेरा नाम(?:\s+है)?\s+(?!(?:बदल[\p{L}\p{M}]*|ठीक|सही|ग़लत|गलत|शुभ|अशुभ|लकी|क्या|कैसा|कैसे|क्यों|का|के|की|से|में|को|भी|नंबर|अंक)(?![\p{L}\p{M}]))[^।.!?\n;,]+/gu,
];

export function minimizeChatText(text: string, privateValues: readonly (string | null | undefined)[] = []): string {
  let result = redactBirthData(text).text;
  const values = [...new Set(privateValues.map((value) => value?.trim()))]
    .filter((value): value is string => Boolean(value && value.length >= 2))
    .sort((a, b) => b.length - a.length);
  for (const value of values) {
    if (!result.toLowerCase().includes(value.toLowerCase())) continue;
    const pattern = value.replace(/[.*+?^\${}()|[\]\\]/g, "\\$&");
    result = result.replace(new RegExp(pattern, "giu"), "[private]");
  }
  for (const pattern of PERSONAL_TEXT) result = result.replace(pattern, "[private]");
  return result.trim();
}
