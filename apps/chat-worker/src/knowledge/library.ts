export const KNOWLEDGE_VERSION = "9f-v1";

export interface KnowledgeEntry {
  id: string;
  category: string;
  tradition: string;
  topic: string;
  terms: string[];
  content: string;
  source: string;
  convention: string;
  limitation: string;
  evidence: "established-fact" | "mathematical-rule" | "cultural-tradition" | "symbolic-interpretation" | "unsupported-claim";
}

const swiss = "Astrodienst, Swiss Ephemeris documentation (astro.com/ftp/swisseph/doc/swisseph.htm)";
const tarot = "Metropolitan Museum of Art, Before Fortune-Telling (2016)";
const deck = "Zeal card deck and spread definitions, tarot/tarot-deck.ts";
const arithmetic = "Zeal documented numerology conventions, domain/numerology.ts";
const wellness = "NIH NCCIH, Meditation and Mindfulness: Effectiveness and Safety";
const coping = "American Psychological Association, Stress and Health high-school unit plan";

export const library: KnowledgeEntry[] = [
  { id: "astro-frames", category: "ASTROLOGER", tradition: "any", topic: "Zodiac reference frames",
    terms: ["tropical", "sidereal", "ayanamsa", "ayanamsha", "अयनांश", "सायन", "निरयन", "zodiac"],
    content: "Tropical (Sayana) 0° Aries is anchored to the March vernal equinox (Earth's seasons), whereas sidereal (Nirayana) is anchored to the fixed star background. An ayanamsa (such as Lahiri/Chitrapaksha, currently ~24° due to axial precession) is the angular offset between them.",
    source: swiss, convention: "State the reference frame and named offset", limitation: "Signs alone do not establish a personal placement.", evidence: "established-fact" },
  { id: "astro-vedic", category: "ASTROLOGER", tradition: "vedic", topic: "Houses and dasha",
    terms: ["lagna", "ascendant", "nakshatra", "dasha", "vimshottari", "bhav", "lunar mansion", "लग्न", "नक्षत्र", "दशा", "भाव", "चंद्र", "career", "tenth house"],
    content: "A whole-sign house starts at the beginning of its sign. In Vimshottari, the Moon’s birth nakshatra and position determine the starting lord and remaining period in the traditional sequence.",
    source: "Zeal Vedic Rashi and Vimshottari method definitions", convention: "Lahiri, whole sign, 365.25-day Dasha year", limitation: "Timing interpretations do not establish future events.", evidence: "cultural-tradition" },
  { id: "astro-western", category: "ASTROLOGER", tradition: "western", topic: "Tropical natal charts",
    terms: ["western", "tropical", "houses", "ascendant", "synastry", "पाश्चात्य", "सायन"],
    content: "A tropical natal chart uses the equinox-based zodiac. Its planetary signs and house placements answer different questions about the chart geometry.",
    source: swiss, convention: "Tropical zodiac; Phase 9F uses whole sign", limitation: "Compatibility readings are interpretive.", evidence: "cultural-tradition" },
  { id: "astro-kp-limit", category: "ASTROLOGER", tradition: "kp", topic: "KP chart limits",
    terms: ["kp", "krishnamurti", "sub-lord", "sublord", "cusp", "केपी", "उपस्वामी"],
    content: "KP cusp sub-lord calculations depend on a separate method. The local Lahiri or tropical result cannot substitute for a verified KP result.",
    source: "Zeal Phase 9F local chart tool capability contract", convention: "KP unavailable", limitation: "No personal KP values.", evidence: "unsupported-claim" },
  { id: "tarot-history", category: "TAROT", tradition: "any", topic: "Tarot cards and historical use",
    terms: ["tarot", "arcana", "cards", "card", "deck", "history", "टैरो", "कार्ड", "ताश"],
    content: "Historical Tarot packs include suits and trump cards. An individual reading uses a deck’s symbolism and the context of the question.",
    source: tarot, convention: "Deck-dependent", limitation: "Symbolism offers reflection and does not establish future outcomes.", evidence: "cultural-tradition" },
  { id: "tarot-position", category: "TAROT", tradition: "any", topic: "Spread positions and orientation",
    terms: ["spread", "reversed", "upright", "position", "journaling", "symbolism", "स्प्रेड", "उल्टा", "स्थिति", "doosra", "ulta"],
    content: "A spread assigns a role to each position. The same card can have different symbolic interpretations depending on its position and orientation.",
    source: deck, convention: "Use the app-provided positions and orientation", limitation: "A question about a spread is not a draw request.", evidence: "symbolic-interpretation" },
  { id: "tarot-rws", category: "TAROT", tradition: "rws", topic: "Rider–Waite–Smith imagery",
    terms: ["rws", "waite", "image", "imagery", "illustration", "symbolism", "चित्र"],
    content: "A reading can start with one visible motif in Rider–Waite–Smith imagery and connect it to a question for reflection.",
    source: "Zeal pilot Rhea scope and original educational summary", convention: "Rider–Waite–Smith", limitation: "Avoid describing artwork if no deck/artwork is established.", evidence: "symbolic-interpretation" },
  { id: "tarot-marseille", category: "TAROT", tradition: "marseille", topic: "Marseille visual relationships",
    terms: ["marseille", "tableau", "imagery", "gaze", "sequence", "मार्सेई", "चित्र"],
    content: "A Marseille tableau can be read by comparing the direction and relationship of images across named positions.",
    source: "Zeal pilot Sophia scope and original educational summary", convention: "Tarot de Marseille", limitation: "Do not assume the app draw uses Marseille artwork.", evidence: "symbolic-interpretation" },
  { id: "number-reduction", category: "NUMEROLOGIST", tradition: "any", topic: "Compound and reduced result",
    terms: ["number", "numerology", "reduction", "reduce", "digit", "digits", "compound", "अंक", "अंकज्योतिष", "संयुक्त", "jod", "ank"],
    content: "A compound is the unreduced total. Repeated digit sums can reduce that total to one digit under a named rule, with any exceptions stated before calculation.",
    source: arithmetic, convention: "Sum symbols first, then apply the selected reduction", limitation: "The arithmetic is reproducible; symbolic meanings do not predict outcomes.", evidence: "mathematical-rule" },
  { id: "number-pyth", category: "NUMEROLOGIST", tradition: "pythagorean", topic: "Pythagorean mapping and master-number rules",
    terms: ["pythagorean", "master number", "life path", "personal year", "अंक", "मास्टर", "अंकज्योतिष"],
    content: "This tool’s Pythagorean letter mapping cycles from 1 to 9. Its date convention sums digits before reduction and explicitly controls master-number retention.",
    source: arithmetic, convention: "Retain 11, 22 and 33 when selected", limitation: "Other schools or reduction orders can yield other results.", evidence: "mathematical-rule" },
  { id: "number-chaldean", category: "NUMEROLOGIST", tradition: "chaldean", topic: "Chaldean expression mapping",
    terms: ["chaldean", "expression", "destiny", "cheiro", "compound", "name number", "चाल्डियन", "नामांक"],
    content: "The Chaldean expression convention in this tool assigns letters to groups 1 through 8 and preserves the compound alongside its reduced value.",
    source: arithmetic, convention: "Chaldean letter table; no master-number exception", limitation: "No Chaldean date-based life path or personal-year calculation.", evidence: "mathematical-rule" },
  { id: "wellness-mindfulness", category: "HEALER", tradition: "any", topic: "Optional mindfulness practice",
    terms: ["meditation", "mindfulness", "breathing", "reflection", "stress", "ध्यान", "सांस", "saans", "dhyān", "dhyan"],
    content: "Mindfulness practices can use a short period of attention to a sound or sensation. People can choose another quiet activity if a practice feels uncomfortable.",
    source: wellness, convention: "General wellness education", limitation: "No diagnosis or replacement for care.", evidence: "established-fact" },
  { id: "wellness-energy", category: "HEALER", tradition: "any", topic: "Traditional healing vocabulary",
    terms: ["reiki", "chakra", "energy", "spiritual", "चक्र", "रेकी", "urja"],
    content: "Chakra and energy language may describe a symbolic or spiritual frame for attention and rest.",
    source: "Zeal original cultural terminology and safety scope note", convention: "Tradition-specific", limitation: "Avoid claims of measurable energy, cures, or disease detection.", evidence: "cultural-tradition" },
  { id: "psych-coping", category: "PSYCHOLOGIST", tradition: "any", topic: "Everyday coping and support",
    terms: ["stress", "coping", "overwhelmed", "school", "pressure", "तनाव", "दबाव", "tension", "pareshan"],
    content: "Coping can include adjusting a practical problem or managing how it feels. An ordinary planning exercise can start with one manageable next step and support from a trusted person.",
    source: coping, convention: "General educational support", limitation: "No diagnosis, treatment plan or substitute for a professional.", evidence: "established-fact" },
  { id: "vastu-layout", category: "VASTU", tradition: "any", topic: "Traditional layout and direction",
    terms: ["vastu", "layout", "direction", "desk", "room", "door", "वास्तु", "दिशा", "कमरा", "kamra", "disha"],
    content: "Vastu discussions commonly use orientation and layout as traditional design considerations. Practical questions about lighting, comfort and access can be discussed independently.",
    source: "Zeal original Vastu category overview and tool scope note", convention: "Direction must be supplied or measured independently", limitation: "No compass, floor-plan inspection or guaranteed outcome.", evidence: "cultural-tradition" },
  { id: "palm-lines", category: "PALMIST", tradition: "any", topic: "Traditional palm line names",
    terms: ["palm", "palmistry", "hand", "lifeline", "life line", "फाल", "हथेली", "रेखा", "rekha", "hatheli"],
    content: "Palmistry traditions assign symbolic labels to named lines. A life-line description refers to a label used in the tradition.",
    source: "Smithsonian Libraries catalogue, Cheiro’s Language of the Hand (historical attribution)", convention: "Symbolic description from text", limitation: "No image analysis, lifespan, diagnosis or verified personal traits.", evidence: "cultural-tradition" },
];
