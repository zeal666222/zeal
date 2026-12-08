// Each key names a concept or convention. Ambiguous words are excluded from
// alias expansion and may still match existing category-scoped catalogue terms.
export const TERMINOLOGY_VERSION = "9g-v1";
export const DOMAIN_TERMS = {
  "astro-frames": ["ayanamsha", "aynamsh", "ayanansh", "अयनांश", "राशिचक्र", "rashi chakra"],
  "astro-vedic": ["vaidik", "kundli", "kundali", "janm kundali", "जन्म कुंडली", "कुण्डली", "कुंडली", "nakshatr", "नक्षत्र", "mahadasa", "mahadasha", "महादशा", "vimshottari", "विंशोत्तरी", "लगन", "लग्न", "lagna"],
  "astro-western": ["tropical chart", "western chart", "सायन कुंडली", "पाश्चात्य ज्योतिष"],
  "astro-kp-limit": ["sub lord", "उपस्वामी", "कृष्णमूर्ति पद्धति", "krishnamurti paddhati"],
  "tarot-history": ["major arcana", "minor arcana", "tarot ke patte", "टैरो के पत्ते", "टैरो ताश"],
  "tarot-position": ["ulta card", "ulta patta", "उल्टा पत्ता", "सीधा कार्ड", "spread ki jagah", "कार्ड का स्थान", "patte ki jagah", "teen patton ka spread"],
  "tarot-rws": ["rider waite smith", "राइडर वेट स्मिथ", "राइडर वेट"],
  "tarot-marseille": ["tarot de marseille", "marsai", "मार्सेई", "मार्सेय"],
  "number-reduction": ["ankon ka yog", "ankon ka jod", "अंकों का योग", "अंक घटाना", "sanyukt ank", "संयुक्त अंक"],
  "number-pyth": ["paithagoras", "life path", "जीवन पथ", "जीवन पथ अंक", "jeevan path ank", "personal year", "व्यक्तिगत वर्ष", "vyaktigat varsh", "master ank", "मास्टर अंक"],
  "number-chaldean": ["kaldiyan", "expression number", "नामांक", "naamank", "namank", "नाम का अंक", "naam ka ank"],
  "wellness-mindfulness": ["सचेत ध्यान", "सजगता", "sajagta", "saans par dhyan", "साँस पर ध्यान", "श्वास अभ्यास", "shvaas abhyas"],
  "wellness-energy": ["urja", "ऊर्जा केंद्र", "urja kendra", "chakra parampara", "चक्र परंपरा", "रेकी परंपरा"],
  "psych-coping": ["man ka dabav", "मानसिक दबाव", "padhai ka dabav", "पढ़ाई का दबाव", "tanav", "tanaav", "तनाव से निपटना", "tanav se nipatna"],
  "vastu-layout": ["vastu shastra", "वास्तु शास्त्र", "ishan kon", "ईशान कोण", "uttar purv", "उत्तर पूर्व", "dwaar", "द्वार"],
  "palm-lines": ["hast rekha", "हस्तरेखा", "हस्त रेखा", "jeevan rekha", "जीवन रेखा", "hriday rekha", "हृदय रेखा", "mastishk rekha", "मस्तिष्क रेखा"],
} as const;

export const CONVENTION_TERMS = {
  vedic: ["vedic", "sidereal", "parashar", "parashari", "jyotish", "lahiri", "वैदिक", "पराशर", "निरयन", "nirayan", "vaidik"],
  western: ["western", "tropical", "पाश्चात्य", "सायन", "sayan", "pashchatya"],
  kp: ["kp", "krishnamurti", "sub lord", "sublord", "केपी", "उपस्वामी", "कृष्णमूर्ति"],
  rws: ["rider", "waite", "rws", "राइडर वेट"],
  marseille: ["marseille", "marsai", "मार्सेई", "मार्सेय"],
  pythagorean: ["pythagorean", "pythagoras", "पाइथागोरस", "पाइथागोरियन", "paithagoras"],
  chaldean: ["chaldean", "cheiro", "चाल्डियन", "कैल्डियन", "kaldiyan"],
} as const;

export const AMBIGUOUS_TERMS = {
  rashi: "May denote a sign or a chart in conversation. It does not establish a reference frame.",
  patta: "May denote a card or a leaf. Require Tarot room and context or an explicit Tarot reference.",
  bhagyank: "May refer to different numerology methods. Ask which convention when a calculation depends on it.",
  urja: "May be a traditional metaphor or physical energy. Preserve that distinction in wellness.",
  lifeline: "May refer to palmistry, a phone line or help. Palmistry language cannot imply lifespan.",
} as const;

export const normalizeTerms = (text: string) => " " + text.normalize("NFKC").toLowerCase()
  .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim() + " ";
const normalizeList = (terms: readonly string[]) => terms.map(normalizeTerms);
const indexed = new Map(Object.entries(DOMAIN_TERMS).map(([key, terms]) => [key, normalizeList(terms)]));
const conventions = Object.fromEntries(Object.entries(CONVENTION_TERMS).map(([key, terms]) =>
  [key, normalizeList(terms)])) as Record<string, string[]>;

export function matchesTerminology(normalized: string, topic: string) {
  return (indexed.get(topic) ?? conventions[topic] ?? []).some((alias) => normalized.includes(alias));
}

export const PERSONAL_ASTRO_TERMS = /(?:मेरी|मेरा|मेरे|meri|mera|mere)[\s,]+(?:janm |जन्म )?(?:kund[al]*l[ie]|कुंडली|कुण्डली|महादशा|mahadasha|nakshatr[ao]?|नक्षत्र|लगन)(?:$|[^\p{L}\p{M}])/iu;
export const PERSONAL_NUMBER_TERMS = /(?:मेरी|मेरा|मेरे|meri|mera|mere)[\s,]+(?:jeevan path ank|vyaktigat varsh|naam ka ank|namank|जीवन पथ अंक|व्यक्तिगत वर्ष|नाम का अंक)(?:$|[^\p{L}\p{M}])/iu;
export const EXISTING_TAROT_TERMS = /(?:पहला|पहले|दूसरा|दूसरे|तीसरा|तीसरे|पिछला|पिछले|pehla|pehle|doosra|doosre|teesra|teesre|pichhla|pichhle)\s+(?:पत्ता|पत्ते|patta|patte)(?:$|[^\p{L}\p{M}])/iu;
