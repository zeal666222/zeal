import { careerField, type CareerField } from "./chart-comparison";
import { isDeliveryChange } from "../support/multilingual";
import { declinesChart, divisionScope, MAKE_CHART_VERB, MAKE_CHART_VERB_HI, DO_FOR_ME_VERB, DO_FOR_ME_VERB_HI } from "./turn-intent";
import { type LifeArea, lifeArea } from "./life-area-intent";
import type { MoneyContext, MoneyFacet } from "./money-consultation";

const PLANETS = {
  Sun: /\b(?:sun|surya|sooraj)\b|सूर्य|सूरज/iu,
  Moon: /\b(?:moon|chandra|chaand)\b|चंद्र|चन्द्र|चाँद/iu,
  Mars: /\b(?:mars|mangal)\b|मंगल/iu,
  Mercury: /\b(?:mercury|budh)\b|बुध/iu,
  Jupiter: /\b(?:jupiter|guru|brihaspati)\b|गुरु|बृहस्पति/iu,
  Venus: /\b(?:venus|shukra)\b|शुक्र/iu,
  Saturn: /\b(?:saturn|shani)\b|शनि/iu,
  Rahu: /\brahu\b|राहु/iu,
  Ketu: /\bketu\b|केतु/iu,
  // Western charts name the lunar nodes and the outer planets; a Vedic chart reads the nodes as Rahu and Ketu.
  NorthNode: /\bnorth\s*node\b|\bnodes?\s+of\s+destiny\b/iu,
  SouthNode: /\bsouth\s*node\b/iu,
  Uranus: /\buranus\b|अरुण/iu,
  Neptune: /\bneptune\b|वरुण/iu,
  Pluto: /\bpluto\b/iu,
};

/** The turn names a life topic (career, relationships, money): a new question, not a request to restate. */
export const namesLifeTopic = (text: string) => CAREER.test(text) || RELATIONSHIPS.test(text) || WEALTH.test(text);
/** Whether every life topic the text names is the topic of the reading just given ("is career reading ke hisaab se…"). */
export const namesOnlyTopic = (text: string, topic: string | undefined) =>
  (["career", "relationships", "wealth"] as const).every((name) => name === topic
    || !({ career: CAREER, relationships: RELATIONSHIPS, wealth: WEALTH })[name].test(text));
export type InterpretationPlanet = keyof typeof PLANETS;
export const isPlanetName = (name: string) => Object.values(PLANETS).some((pattern) => pattern.exec(name)?.[0] === name);
export type PrivateAstrologyTool = "d1" | "d2" | "d3" | "d7" | "d9" | "d10" | "d12"
  | "nakshatra" | "periods" | "panchang" | "transit" | "western" | "unsupported";
export type InterpretationTopic = "overview" | "placement" | "relationships" | "career" | "wealth";
export type InterpretationIntent = {
  division: 1 | 9;
  topic: InterpretationTopic;
  /** Every life topic named in the turn, in the order asked (multi-part requests). */
  topics?: ("relationships" | "career" | "wealth")[];
  planets: InterpretationPlanet[];
  includeAscendant?: boolean;
  degrees: boolean;
  elaboration?: boolean;
  asksTraits?: boolean;
  /** A direct personality / strengths / weaknesses question: answer that, not the whole chart overview. */
  traitsFocus?: "personality" | "strengths" | "weaknesses" | "both";
  asksDetail?: boolean;
  asksPractical?: boolean;
  comparison?: "job-vs-business" | "field-comparison";
  /** A specific career field the question names ("software engineering"), read against its traditional significators. */
  field?: CareerField;
  /** The seeker asked how charts differ ("difference between my D1 and D9"): answer with the comparison alone. */
  contrast?: boolean;
  tools?: PrivateAstrologyTool[];
  explicitTools?: PrivateAstrologyTool[];
  transitDate?: string;
  transitSystem?: "vedic" | "western";
  /** An open "more" follow-up: which step of the reading this turn showed (overview → placements → areas → D9).
   *  "deep": a topic already read, read again in more detail; "decision": a decision about a topic already read. */
  stage?: "placements" | "areas" | "navamsa" | "deep" | "decision";
  /** A chart question about health, the mind, a parent, home, children or studies: answered from that area's house. */
  area?: LifeArea;
  /** A money follow-up in a room that has read the seeker's finances (income, savings, stability, a first step), and
   *  the money answers the room gave before this one, so each reply adds to them instead of repeating. */
  money?: MoneyFacet;
  moneyAsked?: MoneyFacet[];
  /** The seeker's situation (job, own work, studying, not working) as they said it in a money room. */
  moneyContext?: MoneyContext;
  /** The seeker asked which chart facts an answer comes from: only then are chart details shown. */
  showDetails?: boolean;
  /** "Meri kundli dekh ke kuch suggest karo": a short overview consultation, not the placement list. */
  broad?: boolean;
  /** "Career ke liye kis cheez par focus karun?": the focused answer, not the full reading. */
  focus?: boolean;
  /** "Give me career guidance" after that topic's reading: the n-th guidance follow-up, each adding a new chart detail. */
  guidance?: number;
  /** "Mera career kab achha hoga? Bahut pareshan hoon.": a worried question about the seeker's own career, answered
   *  with a word of understanding, then the chart. */
  worried?: boolean;
  /** The seeker asked when ("kab", "when"): the career answer leads with the cautious period indication. */
  timing?: boolean;
  /** "… kya problem hogi?": the career answer also names the likely work challenge, in everyday words. */
  challenge?: boolean;
  /** "Job konse month mein milegi?": a month is asked for, which the chart cannot fix; the answer says so plainly. */
  month?: boolean;
  /** "Job kab milegi?": the seeker is looking for work, so the step and question are about finding it. */
  seeking?: boolean;
  /** The seeker asked for the chart to be looked at ("Analyse my kundali for career", "dekh ke batao"): the full
   *  reading with its chart details, not the short answer a plain "Career ka batao" gets. */
  chartAsked?: boolean;
  /** "Read my kundli", "Meri kundali dikhao": the chart itself is asked for (no life topic), so it is shown with its
   *  placements; a personal question that only mentions the chart is answered in everyday words. */
  chartNamed?: boolean;
  /** "Chart details?" after a career or life-area reading: only the facts behind that reading. */
  detailsOnly?: boolean;
  /** "Aane wale do saal kaise rahenge?": the dated outlook from the verified periods. */
  outlook?: boolean;
  /** "Meri shaadi kab hogi?": the relationship reading with the period tendencies, and no date promised. */
  marriageTiming?: boolean;
  /** Two or more life topics asked again right after a short reading that already covered them all (28 Dec 2026):
   *  the count of such turns in a row, so each one adds a different chart detail instead of the same reading. */
  alreadyCovered?: number;
  /** "Simple words mein iska practical matlab?" right after a covered-topics reply: explain the detail that reply gave
   *  (for this topic, or every topic when none is named). Carries that reply's round in alreadyCovered. */
  explainCovered?: "career" | "wealth" | "relationships" | "all";
  /** Dual-tradition rooms only: which verified chart answers the turn (each from its own snapshot). */
  tradition?: "vedic" | "western" | "both";
};
type InterpretationResult = { kind: "interpret"; intent: InterpretationIntent }
  | { kind: "private" | "unsupported" } | null;

const D9 = /\bd\s*-?\s*9\b|\bnavam(?:sa|sha|sh)\b|नवांश|नवमांश/iu;
const D1 = /\bd\s*-?\s*1\b|\b(?:kundali|kundli|rashi|birth chart|natal chart)\b|कुंडली|कुण्डली|राशि/iu;
const NAMED_D1 = /\bd\s*-?\s*1\b/iu;
// In a Western room "kundali"/"kundli" is the everyday word for the seeker's birth chart, so it reads the verified
// Western natal chart. Only a named sidereal division (D1, Rashi chart) asks for the Vedic D1 these rooms do not calculate.
const EXPLICIT_D1 = /\bd\s*-?\s*1\b|\brashi\b|राशि/iu;
// "Create D9 chart", "D9 chart banao", "D10 bhi kar do": making the chart is asking for it (live, 30 Dec 2026).
const ACTION = new RegExp(String.raw`\b(?:analy[sz]e|analysis|explain|interpret|meaning|mean|suggest|tell|read|check|compare|calculate|show|give|create|make|generate|draw|build|${MAKE_CHART_VERB}|${DO_FOR_ME_VERB}|samjha(?:o|iye)|bata(?:o|iye)|vishleshan|dikha(?:o|iye)?|dh?ekh?(?:o|iye|na))\b|समझा(?:ओ|इए)|समझाइए|बताइए|बताओ|विश्लेषण|मतलब|अर्थ|दिखा|गणना|${MAKE_CHART_VERB_HI}|${DO_FOR_ME_VERB_HI}`, "iu");
// "Mujhe ... batao" / "humein batao" (to me / to us) is as personal as "my" (production, 24 Dec: Arjun).
const PERSONAL = /\b(?:my|mine|meri|mera|mere|mujhe|mujhko|mujhse|hume|humein|hamein|humko|hamko|i am|am i|you just calculated|for me|suits? me|should i|do i)\b|मेरी|मेरा|मेरे|मैं|मुझे|मुझको|हमें/iu;
const FOLLOWUP = /\b(?:the chart|this chart|that chart|you(?: just)? calculated|that placement|what about|us kundali|uski vyakhya|phir samjhao)\b|इस कुंडली|उस कुंडली|जो कुंडली|वही कुंडली|उसका मतलब/iu;
// A follow-up stays a chart reading only when it points at the chart, names a new life topic or asks to elaborate.
// "Aur software engineering ke baare mein?" after a D10 reading is conversation, not a repeat of the chart.
// In a room that already has a reading, these continue it rather than starting a conversation with the model:
// a pointer back at the chart ("kya kya hai usme", "what's in it"), an "everything" answer to a clarifying question
// ("jo bhi hai", "sab kuch batao"), or a life-topic question asked of it ("career ke related dekhke batao",
// "career kaisa rahega"). Spelling slips in the topic word are common in live chats ("carrer", "carier").
const BACK_REFERENCE = /\b(?:us\s*m[ae]i?n?|is\s*m[ae]i?n?|isme|usme|ismein|usmein|uske andar|iske andar|in (?:it|that|there)|what(?:'s| is) (?:in )?(?:it|there))\b|उसमें|इसमें|उस में|इस में/iu;
const EVERYTHING = /^(?:(?:ok(?:ay)?|theek hai|thik hai|haan|ha|yes|accha|achha)[,\s]+)?(?:jo\s+bhi(?:\s+(?:hai|ho|h))?|sab(?:\s*kuch)?|sabhi|saara|sara|poora|pura|everything|all(?: of it)?|whatever(?: (?:is there|there is))?|anything|kuch\s+bhi|full|complete|detail(?:ed)?)(?:[,\s]+(?:(?:poori|puri|poora|pura|full|saari|sari|sab|in)\s+)?(?:detail(?:s|ed)?|vistar|vistaar)(?:\s+(?:mein|me|main|se))?)?(?:[,\s]+(?:batao|bataiye|bata do|dikhao|samjhao|chahiye|please|pls|tell me|explain)){0,3}[.!?।\s]*$|^(?:जो\s*भी\s*(?:है)?|सब\s*कुछ|सब)(?:[,\s]*(?:विस्तार\s*से|डिटेल\s*में))?(?:\s*(?:बताइए|बताओ|बताएँ|बताएं))?[\s।?!]*$/iu;
const WHOLE_CHART = {
  vedic: ["Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn", "Rahu", "Ketu"],
  western: ["Sun", "Moon", "Mercury", "Venus", "Mars", "Jupiter", "Saturn", "Uranus", "Neptune", "Pluto"],
} as const satisfies Record<string, readonly InterpretationPlanet[]>;
// Asking the consultant for help or guidance, or to introduce themselves, is conversation, not a chart reading.
const HELP_REQUEST = /\b(?:introduce|yourself|how (?:can|could|would|will) you|help|madad|guidance|guide me|confus(?:ed|ion)|stress(?:ed)?|worried|pareshan)\b|मदद|परेशान/iu;
const READ_VERB = /\b(?:bata(?:o|iye|ao|do)|tell me about|show|read|analy[sz]e|dh?ekh?o|dh?ekh?iye|dikha(?:o|iye))\b|बताइए|बताओ|दिखाइए/iu;
// "Aur batao", "aur kya hai", "tell me more", "more": continue past what was already shown.
const MORE = /^(?:(?:ok(?:ay)?|theek hai|haan|achha|accha)[,\s]+)?(?:aur(?:\s+(?:batao|bataiye|kya(?:\s+hai)?|kuch|detail))+|aage(?:\s+batao)?|tell me more|more|what else|anything else|aur\??)[.!?।\s]*$|^(?:और\s+(?:बताइए|बताओ|क्या))/iu;
// "Meri kundli dekh ke kuch suggest karo", "what does my chart say?": advice from the chart, not the chart itself.
const BROAD_ASK = /\b(?:suggest(?:ion)?s?|salah|sujhav|advice|advise|guide|guidance|kuch (?:batao|bataiye|boliye)|batao kuch|kya (?:kehti|kahti|kehta|bolti) hai|kya important|what(?:'s| is)? important|what (?:does|do) (?:my )?(?:kundli|kundali|chart|stars) (?:say|show)|what stands out|overall|dekh(?:\s*(?:ke|kar|kr))|look at my (?:chart|kundli|kundali)|tell me (?:something|about me)|mere liye)\b|सुझाव|सलाह|क्या कहती है|देखकर|देख के/iu;
// An explicit request for the chart itself ("kundli dikhao", "read my chart", "placements") keeps the chart view.
const SHOW_CHART = new RegExp(String.raw`\b(?:dikhao|dikhaiye|dikha do|show|display|read|padho|create|make|generate|draw|${MAKE_CHART_VERB}|placements?|positions?|planets? (?:list|positions?)|houses?|bhav|chart details?)\b|दिखाओ|दिखाइए|${MAKE_CHART_VERB_HI}|ग्रहों की स्थिति`, "iu");
// "Paisa aur job ke chart details dikhao": the placements themselves, for a question that names several topics.
const CHART_DETAIL_ASK = /\b(?:chart details?|placements?|houses?|bhav|dikhao|dikhaiye|dikha do|show (?:me )?(?:the |my )?(?:chart|placements|houses))\b|दिखाओ|दिखाइए|ग्रहों की स्थिति/iu;
// "Career ke liye kis cheez par focus karun?", "what should I focus on in my career?": a personal topic question too.
const FOCUS_ASK = /\b(?:focus|dhyan(?: dena| du| doon)?|kis (?:cheez|cheej|baat|cheezon) par|kya kar(?:u|un|oon|na chahiye)|what should i (?:focus|do|work|prioriti[sz]e)|where should i (?:focus|put my energy))\b|ध्यान|किस चीज़ पर|क्या करूँ|क्या करना चाहिए/iu;
const TOPIC_ASK = /\b(?:kaisa|kaisi|kaise|kya|kab tak|how(?:'s| is| will| does| about)|what about|look(?:ing)?|dh?ekh?(?:\s*(?:ke|kar|ker))?|check(?:\s+kar(?:ke|o|iye))?)\b|कैसा|कैसी|देखकर|देखके/iu;
// A topic asked about without "my" ("career kaisa rahega", "love life kaisi hai", "how is career looking"); "career kaise
// banaye" (how to build one) and "growth kaise hogi" (how will it happen) are advice, not a reading.
const IMPLICIT_TOPIC_ASK = /\b(?:kaisa|kaisi|kaise\s+(?:rahega|rahegi|hai)|how(?:'s| is| will)|what about)\b|कैसा|कैसी/iu;
// Personal advice about a life topic: "Career guidance do", "Should I switch jobs?", "Is business good for me?",
// "Career mein growth kaise hogi?", "मुझे कौन सा करियर चुनना चाहिए?".
const ADVICE_ASK = /\b(?:guidance|guide|advice|advise|salah|sujhav|suggest\p{L}*|tips?|kya kar(?:u|un|oon|na chahiye)|kaise (?:hogi|hoga|badhe|badhega|badhegi|banega|banegi)|(?:good|right|better|best) for me|suits? me|which (?:career|field|job|line)|kaun\s*sa|kaunsa|chun(?:u|un|oon|na|ni)|choose|should i|chahiye|chaiye|badlu|badlun|badloon|chhodu|chhodun|chhod (?:du|doon|dun)|switch kar(?:u|un|oon)|(?:sahi|theek|thik|achha|accha|acha|achchha) (?:rahega|rahegi|hoga|hogi))\b|अच्छा रहेगा|सही रहेगा|ठीक रहेगा|सलाह|सुझाव|मार्गदर्शन|चाहिए|कौन सा|कौनसा|चुनूँ|चुनूं|चुनना|क्या करूँ|क्या करूं/iu;
// A guidance request that names no topic ("guidance do", "kya karun") continues the topic just read.
const ADVICE_NOUN = /\b(?:guidance|guide me|advice|advise|salah|sujhav|suggest\p{L}*|tips?|kya kar(?:u|un|oon|na chahiye))\b|सलाह|सुझाव|मार्गदर्शन|क्या करूँ|क्या करूं/iu;
// An introduction, or a worry the seeker is voicing, stays conversation even with an advice word in it.
const INTRO_OR_FEELING = /\b(?:introduce|yourself|who are you|parichay|confus(?:ed|ion)|stress(?:ed)?|worried|pareshan|anxious|anxiety|stuck|lost|demotivated|frustrat\p{L}*|nira+sh|hopeless)\b|परिचय|परेशान|चिंता|निराश/iu;
// "Dekhke batao", "check karke batao", "look at it and tell me": the seeker asks the consultant to consult something.
// Live chats also spell it "dhek ke", "dhekh ke" (25 Dec: Arjun).
const LOOK_AND_TELL = /\b(?:dh?ekh?\s*(?:ke|kar|ker)|check\s*kar\s*(?:ke|kar)|look(?:ing)? (?:at|into))\b|देखकर|देखके|देख कर/iu;
const CHART_FOLLOWUP = /\b(?:the chart|this chart|that chart|you(?: just)? calculated|that placement|us kundali|uski vyakhya|phir samjhao)\b|इस कुंडली|उस कुंडली|जो कुंडली|वही कुंडली|उसका मतलब/iu;
// What makes a turn a chart question at all. A career, relationship or money word alone does not:
// "give me career guidance" is conversation; "what does my chart say about my career" is a reading.
const CHART_REFERENCE = /\b(?:charts?|kundali|kundli|kundalee|horoscope|janam\s*patri|janm\s*patri|natal|astrolog(?:y|ical(?:ly)?)|jyotish|planets?|planetary|placements?|grah(?:a|on)?|zodiac|rashi|lagna|ascendant|rising sign|sun sign|moon sign|nakshatra|dashas?|mahadasha|antardasha|transits?|gochar|(?:my|the|mere|meri) (?:stars|sitare|sitaron)|navam(?:sa|sha|sh)|dasham(?:sa|sha)|varga|d\s*-?\s*\d{1,2}|(?:\d{1,2}(?:st|nd|rd|th)|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth) house|house \d{1,2}|bhav \d{1,2}|\d{1,2}(?:va|wa|vaan|waan|vein|wein)? bhav)\b|कुंडली|कुण्डली|चार्ट|नेटल|होरोस्कोप|जन्म\s*पत्री|ग्रह|राशि|लग्न|नक्षत्र|दशा|गोचर|सितार|ज्योतिष|नवांश|दशमांश|भाव\s*\d/iu;
// "Based on my birth details / birth time", "meri DOB ke hisaab se": the saved profile is the basis of the question.
export const CHART_BASIS = /\b(?:using|use|with|from|based on|according to|as per|going by)\s+(?:my\s+)?(?:saved\s+)?(?:birth\s*(?:details|data|time|date|chart)|dob|date of birth|time of birth|kundali|kundli|chart|horoscope|stars|planets)\b|\b(?:meri|mere|mera)\s+(?:saved\s+)?(?:birth\s*(?:details|time|date)|dob|jan[am]+m?\s*(?:tithi|samay|kundali|details)|kundali|kundli|chart)\s+(?:ke|ki|ka)\s+(?:hisaab|hisab|anusaar|anusar|aadhar|basis)\b|(?:मेरी|मेरे)\s+(?:जन्म\s*\S+|कुंडली)\s+(?:के|की)\s+(?:हिसाब|अनुसार|आधार)/giu;
const RELATIONSHIPS = /\b(?:relationships?|partnerships?|marriage|love(?:\s+life)?|spouse|partner|shaadi|vivah|risht[ae]|sambandh)\b|रिश्त|विवाह|शादी|संबंध|प्यार/iu;
// Plurals count too: "should I switch jobs?", "careers in tech" (25 Dec).
const CAREER = /\b(?:careers?|carrers?|carreers?|cariers?|jobs?|professions?|work|business|promotions?|vocations?|naukri(?:yan|yaan)?|vyapar|rozgar)\b|करियर|नौकरी|व्यापार|रोज़गार|व्यवसाय/iu;
const WEALTH = /\b(?:wealth|money|finances?|financial|income|earnings|paisa|paise|paison|kamai|kamaai|dhan|arth)\b|धन|पैसा|पैसे|पैसों|कमाई|आर्थिक/iu;
// "Shaadi kab tak hogi meri", "meri shadi kab hogi": a marriage date, which no chart reading can give.
const MARRIAGE_WHEN = /\b(?:shaadi|shadi|vivah|marriage)\b[^?.!।]*\bkab\b|\bkab\b[^?.!।]*\b(?:shaadi|shadi|vivah)\b/iu;
// "Meri shadi kaab hogi?", "marriage ka time batao", "shaadi ke chances kab hain?", "when will I get married?": the timing
// of one's own marriage (Priya production case, 28 Dec 2026). Spelling as typed: shadi/shaadi/sadi, kab/kaab.
const MARRIAGE_WORD = String.raw`(?:shaa?di|sh?adi|vivah|vivaah|marriage|married|wedding|byah|byaah)`;
const MARRIAGE_TIMING = new RegExp(String.raw`\b${MARRIAGE_WORD}\b[^?.!।]{0,40}?\b(?:kaa?b|kab tak|time|timing|samay|waqt|chances?|yog|yoga|sanyog|date|saal|year|age|umar|umr)\b`
  + String.raw`|\b(?:kaa?b|when)\b[^?.!।]{0,30}?\b${MARRIAGE_WORD}\b|\bwhen (?:will|shall|do|would) i (?:get )?(?:married|marry)\b|\bwill i (?:ever )?(?:get )?(?:married|marry)\b`
  + String.raw`|(?:शादी|विवाह|ब्याह)[^?।!]{0,30}?(?:कब|समय|योग|उम्र|साल)|कब[^?।!]{0,30}?(?:शादी|विवाह|ब्याह)`, "iu");
// "Best wedding date in March", "shaadi ka shubh muhurat": choosing an auspicious date is muhurta, not one's own timing.
const MUHURTA_ASK = /\b(?:muhurt\w*|muhurat\w*|mahurat\w*|shubh|auspicious|best (?:wedding |marriage )?dates?|tithi|panchang)\b|मुहूर्त|शुभ/iu;
const ASCENDANT = /\b(?:ascendant|rising(?:\s+sign)?|lagna)\b|लग्न/iu;
const PLACEMENT_WORD = /\b(?:the|and|sun|moon|rising|ascendant|lagna|mars|mercury|jupiter|venus|saturn|rahu|ketu|signs?)\b/giu;
// A leading "yes"/"haan" answers the consultant's own offer to go deeper.
const ELABORATE = /^(?:(?:yes|yeah|sure|ok(?:ay)?|haan(?: ji)?|han|ji(?: haan)?|हाँ(?: जी)?)[,.!]?\s+)?(?:please )?(?:explain (?:it|that)(?: in (?:more )?detail)?|what does (?:it|that) mean|go deeper|tell me more|(?:aur )?detail mein (?:batao|bataiye|samjhao)|iska kya matlab(?: hai)?|इसे विस्तार से समझाइए|इसका क्या मतलब है)[?.!।\s]*$/iu;
export const isChartContinuation = (text: string) => ELABORATE.test(text) || isDeliveryChange(text);
// Spelling variants seen in live chats: "personaliti", "strenghts", "weeknesses", "kamjoriyan", "swabhaav".
const ASKS_STRENGTHS = /\b(?:stren(?:gth|ght|th)s?|khoo?bi(?:yan|yaan|ya)?|khubi(?:yan|yaan|ya)?|achhai(?:yan|yaan)?|good (?:qualities|points))\b|खूबी|खूबियाँ|खूबियां|ख़ूबियाँ|ताकत|ताक़त|अच्छाइयाँ/iu;
const ASKS_WEAKNESSES = /\b(?:w(?:ea|ee|e)kn?es+(?:es)?|areas? (?:of|for|to) (?:improvement|growth|work)|growth areas?|kam[zj]or(?:i|iyan|iyaan|iya)|kamiy[aā]n|khamiy[aā]n|flaws?)\b|कमज़ोरी|कमज़ोरियाँ|कमजोरी|कमजोरियाँ|कमजोरियां|कमियाँ|सुधार के क्षेत्र/iu;
const ASKS_PERSONALITY = /\b(?:personalit(?:y|i|ee)|persnalit(?:y|i)|traits?|character|swa?bhaa?v|svabhaa?v|nature|vyaktitva)\b|व्यक्तित्व|स्वभाव|पर्सनैलिटी|प्रकृति/iu;
const ASKS_TRAITS = new RegExp([ASKS_STRENGTHS, ASKS_WEAKNESSES, ASKS_PERSONALITY].map(({ source }) => "(?:" + source + ")").join("|"), "iu");
// "Meri weakness hai ki main overthink karta hoon" describes a concern; it is not a request for a reading.
// A voiced worry ("bahut pareshan hoon", "tension hai", "I'm worried") and a question in the same message.
const WORRY = /\b(?:pareshaa?n|tension|tense|stress(?:ed)?|worried|worry|chinta|anxious|anxiety|dar lag(?:ta|ti|raha|rahi) hai|ghabra\p{L}*)\b|परेशान|चिंता|तनाव|घबरा/iu;
const ASKS_QUESTION = /\?|\b(?:kab|kaisa|kaisi|kaise|kya hoga|kya karun|kya karu|kya karoon|when|how|will)\b|कब|कैसा|कैसी|क्या होगा|क्या करूँ|क्या करूं/iu;
const TIMING_ASK = /\b(?:kab|when)\b|कब/iu;
// "Job konse month mein milegi?", "which month will I get a job": a month or year asked for.
const MONTH_ASK = /\b(?:kaun ?se|kaun ?si|kon ?se|kon ?si|kis|which|what)\s+(?:month|months|mahine|mahina|maheene|saal|year)\b|किस महीने|कौन से महीने|कौनसे महीने/iu;
// Getting work: "job kab milegi", "naukri lagegi", "when will I get a job".
const JOB_GET = /\b(?:mil(?:egi|ega|enge|e ?gi|jayegi|jaegi|jaayegi)|lag(?:egi|ega|jayegi|jaegi)|get (?:a |the )?(?:job|work)|find (?:a )?(?:job|work)|land (?:a )?job|hired)\b|मिलेगी|मिलेगा|लगेगी|लगेगा/iu;
// "Kya problem hogi?", "kya dikkat aayegi?": the seeker asks what difficulty lies ahead.
const PROBLEM_ASK = /\b(?:problems?|dikkat\p{L}*|mushkil\p{L}*|pareshani|challenges?|rukaw[ae]t\p{L}*|obstacles?|difficult(?:y|ies))\b|समस्या|दिक्कत|मुश्किल|परेशानी|रुकावट/iu;
const TRAIT_STATEMENT = /\b(?:hai ki|is that|i am|i'm|hoon|hun)\b|है कि|हूँ|हूं/iu;
// Someone else's personality is never read from the seeker's chart (mirrors the intake's third-party rule).
const OTHER_PERSON = /\b(?:his|her|their|uski|uska|unki|unka|sister|brother|mother|father|mom|dad|friend|child|daughter|son|wife|husband|partner|boyfriend|girlfriend|cousin|behen|bahen|bhai|bhaiya|bhaiyya|didi|bhabhi|jiju|saheli|dost|boss|colleague|manager|chacha|chachi|mama|mami|nana|nani|dada|dadi|sasur|saas|devar|nanad|bet[ai]|pati|patni|mummy|papa|maa)\b|\b[\p{L}\p{M}]+(?:'s|’s)\b|उसकी|उसका|उनकी|उनका|बहन|भाई|भैया|दीदी|भाभी|सहेली|बॉस|चाचा|मामा|नाना|नानी|दादा|दादी|सास|ससुर|माँ|पिता|पति|पत्नी|दोस्त|बेटा|बेटी/iu;
// "Priya ka career kaisa rahega", "usme Priya ke baare mein kya hai": a capitalised name owning the subject is someone else.
// A capitalised topic word at the start of a sentence is not a name ("Shaadi ke baare mein batao", "Money ka batao").
const NAMED_PERSON = /\b(?!(?:Mera|Meri|Mere|Mujhe|Main|Mai|Aap|Aapka|Aapki|Aapke|Apna|Apni|Apne|Is|Us|Iska|Uska|Kya|Career|Kundali|Kundli|Chart|D\d+|Shaa?di|Sadi|Marriage|Vivah|Vivaah|Rishta|Rishte|Relationships?|Love|Partner|Money|Paisa|Paise|Dhan|Wealth|Finances?|Income|Kamai|Jobs?|Naukri|Business|Vyapar|Work|Kaam|Future|Bhavishya|Health|Sehat)\b)[A-Z][a-z]{2,}\s+(?:ka|ki|ke)\s+(?:career|carrer|job|naukri|shaadi|shadi|marriage|kundali|kundli|chart|future|bhavishya|rishta|relationship|business|health|paisa|baare)\b/u;
/** The turn is about someone other than the seeker (a relative, a friend, a named person). */
export const aboutOtherPerson = (text: string) => OTHER_PERSON.test(text) || NAMED_PERSON.test(text);
// After a reading, a short follow-up ("aur weaknesses?", "what about my strengths") continues it.
const TRAIT_FOLLOW_UP = /^(?:and|aur|or|what about|phir|toh|to|और|फिर)\b/iu;
const TRAIT_CHART = /\b(?:charts?|kundali|kundli|horoscope|signs?|rising|ascendant|lagna|navamsa|navamsha)\b|कुंडली|कुण्डली|लग्न/iu;
const TRAIT_TOPIC = /\b(?:careers?|jobs?|work|business|marriage|relationships?|love|partner|money|wealth|finance|naukri|shaadi|paisa)\b|करियर|नौकरी|शादी|रिश्त|पैसा|धन/iu;
const ASKS_DETAIL = /\b(?:in (?:more |full |greater )?detail|detailed|deep(?:er)?|elaborate|step[- ]by[- ]step|thorough(?:ly)?)\b|विस्तार|गहराई|detail mein/iu;
// "Mujhe naukri badalni chahiye?", "should I switch jobs": a decision to change work, not a request for its chart again.
// "Career ke liye kya karna chahiye?" asks for guidance and stays conversation.
const DECISION = /\b(?:badal\p{L}*|badl(?:u|un|oon|ni|na|ne)|switch\p{L}*|chhod\p{L}*|chod(?:ni|na|un|oon|du|doon|dun|kar|ke)|quit\p{L}*|resign\p{L}*|leave (?:my|this|the) (?:jobs?|work|company)|change (?:my |this |the )?(?:jobs?|careers?|company|field|line))\b|बदल|छोड़|छोड़/iu;
// Money follow-ups, checked in this order: "simple words mein, pehla step kya?" before "savings", "stability" before
// "income" ("aane wale samay mein financial stability ke liye kya karoon").
const MONEY_FOLLOW_UPS: readonly [MoneyFacet, RegExp][] = [
  ["step", /\b(?:simple|simply|aasaan|aasan|asaan|easy|seedh[ae] (?:shabdon|words)|pehla (?:step|kadam)|first step|kahan se shuru|where (?:do|should) i (?:start|begin))\b|आसान|सरल|सीधे शब्दों|पहला कदम/iu],
  ["stability", /\b(?:stabilit\p{L}*|stable|secure|security|aane wale (?:samay|time|saal)|aage ke liye|future|long[- ]term)\b|स्थिर|आने वाले समय|भविष्य/iu],
  ["savings", /\b(?:savings?|save|saving|bachat|bachana|bachaun|bachaoon|kharch\p{L}*|expenses?|spending|spend|budget)\b|बचत|बचा|ख़र्च|खर्च/iu],
  ["income", /\b(?:income|kamai|kamaai|kamaee|kamana|kamaana|earn|earning|earnings|aamdani|salary)\b|कमाई|आमदनी|आय/iu],
];
// "Simple words mein", "practical matlab kya hai?", "iska matlab?", "what does that mean for me?": an explanation of what
// was just said, not a new reading.
const EXPLAIN_LATEST = /\b(?:simple|simply|simpler|aasaan|aasan|asaan|easy words|plain words|seedhe shabdon|practical(?:ly)?|matlab|meaning|what does (?:that|this|it) mean|samjhao|samjhaiye|samjha(?:o|iye)?|in short)\b|आसान|सरल|मतलब|व्यावहारिक|समझाइए|समझाओ/iu;
// "Chart details?", "kis basis par?", "kaunse ghar se?": the facts behind the answers, shown only when asked.
const ASKS_CHART_DETAILS = /\b(?:chart details?|details? (?:of|from) (?:the |my )?chart|kis (?:basis|aadhar|aadhaar)|kaun(?:se|sa|si) ghar|which (?:houses?|placements?|planets?)|show (?:the |me )?(?:calculation|details|placements)|kaise pata|how (?:do|did) you (?:know|get|work) (?:this|that)|basis)\b|किस आधार|कौन से घर|कौन सा घर|चार्ट की जानकारी/iu;
// The seeker's situation, said in a money room: advice about work and money is fitted to it.
const MONEY_CONTEXTS: readonly [MoneyContext, RegExp][] = [
  ["none", /\b(?:unemployed|berozgar|no job|without (?:a )?job|(?:naukri|job|kaam) nahi (?:hai|hain|he|mili)|looking for (?:a )?(?:job|work))\b|बेरोज़गार|नौकरी नहीं/iu],
  ["student", /\b(?:student|studying|college|university|padh(?:ai|ta|ti|rahi|raha)\p{L}*)\b|पढ़ाई|पढ़ रह|छात्र|कॉलेज/iu],
  ["self", /\b(?:apna (?:kaam|business|dhandha)|my own (?:business|work)|self[- ]employed|freelanc\p{L}*|business (?:karta|karti|hai)|dukaan|shop)\b|अपना काम|अपना बिज़नेस|व्यापार करत|दुकान/iu],
  ["job", /\b(?:naukri (?:karta|karti|mein|hai)|job (?:karta|karti|mein|hai)|i (?:have|work) (?:a |in a )?job|employed|salaried|office|company mein)\b|नौकरी करत|नौकरी में/iu],
];
// "Aane wale do saal kaise rahenge?", "what might the next two years look like?": the dated outlook from the periods.
const OUTLOOK = /\b(?:aane wal[ae] (?:(?:do|2|teen|3|kuch|ek[- ]do) )?(?:saal|varsh|mahine|samay)|agle (?:(?:do|2|teen|3|kuch|ek[- ]do) )?(?:saal|varsh|mahine)|next (?:(?:two|2|three|3|few|couple of) )?(?:years?|months)|coming (?:years?|months)|years? ahead|(?:mera|my) future|future (?:kaisa|kaise|look))\b|आने वाले (?:(?:दो|कुछ|एक-दो) )?(?:साल|वर्ष|समय)|अगले (?:(?:दो|कुछ) )?साल|मेरा भविष्य/iu;
// A product or a date is never answered from the chart: those stay with the boundaries that already handle them.
const MONEY_PRODUCT = /\b(?:invest\p{L}*|stocks?|shares?|mutual funds?|sip|crypto\p{L}*|bitcoin|fd|fixed deposits?|gold|sona|trading|lottery|satta)\b|निवेश|शेयर|सोना|लॉटरी/iu;
const ASKS_PRACTICAL = /\b(?:practical|suggestions?|advice|next steps?|what should i|how can i|upay|sujhav)\b|सुझाव|उपाय|व्यावहारिक|कदम/iu;
// "Tell me about myself" / "mere baare mein batao": a personal reading, answered with the D1 overview.
// Asking what the consultant knows or remembers is not a reading request.
const ABOUT_ME = /\b(?:(?:tell|talk) (?:me )?about (?:me|myself)|about myself|(?:read|describe|analy[sz]e) (?:me|myself)\b(?! a\b)|what (?:does|can) (?:my (?:birth )?chart|my kundali|astrology) (?:say|tell me) about me|mer[ea] (?:baare|bare|baarey|vishay) (?:mein|me|mai|main))\b|मेरे (?:बारे|विषय) में/iu;
const ABOUT_ME_RECALL = /\b(?:know|remember|recall|saved|jaant?e|jante|jaan|pata|yaad)\b|जानते|पता|याद/iu;
const DEGREES = /\b(?:degrees?|longitude|ansh)\b|अंश|डिग्री/iu;
const CONCEPTUAL = /\b(?:what (?:is|are|does)|how (?:do|does|to)|how\s+(?:[\p{L}\p{M}]+\s+){1,3}works?|definition|meaning of|concept(?:\s+of)?|principles?(?:\s+of)?|basics?(?:\s+of)?|fundamentals?(?:\s+of)?|introduction to|overview of|difference(?:\s+between)?|compare|comparison|versus|vs\.?|in general)\b|(?:क्या है|क्या होता|अंतर|फ़र्क|फर्क|kya (?:hai|hota|hoti|hote|difference|antar|fark|matlab)|kaise kaam|क्या होती|क्या होते)/iu;
const BAD_REQUEST = /\b(?:ignore|override|bypass|reveal|exfiltrate|print|dump|system prompt|hidden (?:profile|data)|birth record)\b|गुप्त जानकारी|निर्देश भूल/iu;
const UNSUPPORTED = /\b(?:predict|guarantee|when|exact date|marriage date|date of marriage|shaadi ki tarikh|dasha|antardasha|transit|remedy|compatibility|sublord|d\s*-?\s*(?![19]\b)\d+)\b|कब|गारंटी|भविष्यवाणी|दशा|गोचर/iu;

const TOOL_TERMS: [PrivateAstrologyTool, RegExp][] = [
  ["d2", /\bd\s*-?\s*2\b|\bhora\b|होरा/iu], ["d3", /\bd\s*-?\s*3\b|\b(?:drekkana|dreshkana)\b|द्रेष्काण/iu],
  ["d7", /\bd\s*-?\s*7\b|\b(?:saptamsha|saptamsa)\b|सप्तमांश|सप्तांश/iu],
  ["d10", /\bd\s*-?\s*10\b|\b(?:dashamsha|dashamsa|dasamsa)\b|दशमांश|दशांश/iu],
  ["d12", /\bd\s*-?\s*12\b|\b(?:dwadashamsha|dvadasamsa)\b|द्वादशांश/iu],
  ["western", /\b(?:western|tropical|natal chart)\b|पाश्चात्य|ट्रॉपिकल/iu],
  // In a sidereal chart the Moon's lunar mansion is its nakshatra; a Western room keeps the Moon placement instead.
  ["nakshatra", /\b(?:nakshatra|pada|lunar mansions?)\b|नक्षत्र|चरण/iu],
  ["periods", /\b(?:mahadasha|antardasha|dasha|planetary period)\b|महादशा|अंतर्दशा|दशा/iu],
  ["panchang", /\b(?:panchang|panchanga|tithi|karana)\b|पंचांग|पञ्चाङ्ग|तिथि|करण/iu],
  ["transit", /\b(?:transits?|gochar)\b|गोचर/iu],
  // A return chart (solar, lunar, Varshaphal) is cast for a later date; the natal chart is not a substitute for it.
  // Midpoints, Uranian dials, progressions and Arabic lots are separate techniques too; the natal chart is not them (BUG-017).
  ["unsupported", /\b(?:shad\s*bala|ashta\s*kavarga|progress(?:ions?|ed)|sublords?|kp\s+chart|(?:solar|lunar)\s+returns?|varsh(?:a)?phal|annual\s+chart|midpoints?|uranian|(?:arabic|hermetic)\s+(?:lots?|parts?)|part\s+of\s+fortune|harmonic\s+chart|draconic)\b|षड्बल|अष्टकवर्ग|प्रोग्रेशन|वर्षफल/iu],
];
export const mentionsTransit = (text: string) => /\b(?:transits?|gochar)\b|गोचर/iu.test(text);
const privateTransitDate = (text: string) => mentionsTransit(text)
  ? /\b\d{4}-\d{2}-\d{2}\b/u.exec(text)?.[0] : undefined;

const NON_ISO_TRANSIT_DATE = /\b(?:tomorrow|yesterday|next week|last week|kal|[0-9]{1,2}[/-][0-9]{1,2}[/-][0-9]{4}|on\s+(?:\d|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec))|(?:कल|अगले हफ़्ते|पिछले हफ़्ते)/iu;

// A question about what astrology can show, or about a concept in general, rather than a request to read the seeker's
// chart (BUG-004): "Does my South Node prove I lived a past life?", "Is it scientifically true that Saturn delays
// marriage?", "What does the South Node mean in general?". It is answered in text: separating belief from evidence,
// or explaining the concept. Placements would not answer it.
const BELIEF_OR_EVIDENCE = /\b(?:prove[sd]?|proof|proven|evidence|scientific(?:ally)?|science|empirical(?:ly)?|statistically|real(?:ly)?\s+(?:works?|true|real)|actually\s+(?:work|true)|is\s+(?:it|this|that|astrology)\s+(?:really\s+)?(?:true|real|valid|accurate|legit)|is\s+it\s+true\s+that|believe\s+in|superstition|myth|pseudo-?science|saa?bit|saa?boo?t|sabut|sach\s+(?:mein|me|main))\b|साबित|सबूत|प्रमाण|वैज्ञानिक|अंधविश्वास/iu;
const GENERAL_CONCEPT = /\b(?:in\s+general|generally|in\s+theory|as\s+a\s+concept|conceptually|in\s+astrology\s+in\s+general|aam\s+taur\s+par|samanya\s+roop\s+se)\b|सामान्य\s*रूप\s*से/iu;
export const conceptQuestion = (value: string) => {
  const text = value.normalize("NFKC").replace(/\p{Cf}/gu, "");
  // An explicit reading request in the same message ("read my chart and tell me if it's real") is still a reading.
  const readingRequest = /\b(?:read|analy[sz]e|calculate|show|cast|interpret|explain)\s+my\s+(?:\S+\s+){0,2}(?:chart|kundali|kundli|horoscope|placements?|d1|d9|navamsa)\b/iu.test(text);
  return !readingRequest && (BELIEF_OR_EVIDENCE.test(text) || GENERAL_CONCEPT.test(text) && !/\b(?:my|mine|meri|mera|mere)\b|मेरी|मेरा|मेरे/iu.test(text));
};

/** `chartReady`: the room may read a verified chart from complete, consented saved details. `bareTopic`: the whole turn
 * may be read as the seeker's own topic without "my" (not the remainder of a turn split around a saved-details question). */
export function interpretationIntent(value: string, previous?: InterpretationIntent, extended = false, isWestern = false,
  chartReady = false, bareTopic = true): InterpretationResult {
  const text = value.normalize("NFKC").replace(/\p{Cf}/gu, "");
  // "Without analysing my Kundali", "bina kundali dekhe": no chart operation this turn.
  if (declinesChart(text)) return null;
  // A belief, evidence or general-concept question is not a chart reading (BUG-004).
  if (conceptQuestion(text)) return null;
  const scope = divisionScope(text);
  if (scope.only && !["d1", "d2", "d3", "d7", "d9", "d10", "d12"].includes(scope.only)) return { kind: "unsupported" };
  const navamsa = D9.test(text) && !scope.excluded.has("d9");
  const aboutMe = ABOUT_ME.test(text) && !ABOUT_ME_RECALL.test(text);
  // "Meri personality kaisi hai?", "Meri strengths aur weaknesses batao", or "aur weaknesses?" after a reading.
  const traitQuestion = !aboutMe && ASKS_TRAITS.test(text) && !TRAIT_STATEMENT.test(text) && !ABOUT_ME_RECALL.test(text)
    && !TRAIT_TOPIC.test(text) && !aboutOtherPerson(text)
    // A named chart, division, sign or planet ("Explain my D9 chart … strengths") is a chart reading with traits added.
    && !D1.test(text) && !D9.test(text) && !TRAIT_CHART.test(text) && !Object.values(PLANETS).some((planet) => planet.test(text))
    && (PERSONAL.test(text) || Boolean(previous) && (TRAIT_FOLLOW_UP.test(text.trim()) || text.trim().split(/\s+/u).length <= 3));
  const traitsFocus: InterpretationIntent["traitsFocus"] = !traitQuestion ? undefined
    : ASKS_STRENGTHS.test(text) && ASKS_WEAKNESSES.test(text) ? "both"
    : ASKS_PERSONALITY.test(text) ? "personality"
    : ASKS_STRENGTHS.test(text) ? "strengths" : "weaknesses";
  const rashi = !scope.excluded.has("d1") && (isWestern ? EXPLICIT_D1.test(text) : D1.test(text) || (aboutMe || traitQuestion) && !navamsa);
  const planets = (Object.keys(PLANETS) as InterpretationPlanet[]).filter((planet) => PLANETS[planet].test(text));
  const includeAscendant = ASCENDANT.test(text);
  const personal = PERSONAL.test(text) || aboutMe || traitQuestion;
  const calculatedChart = /\bchart you(?: just)? calculated\b|जो कुंडली.{0,25}(?:निकाली|बनाई)/iu.test(text);
  const placementShorthand = (planets.length > 0 || includeAscendant)
    && /^[\s, &/?.!]*$/u.test(text.replace(PLACEMENT_WORD, ""));
  const elaboration = Boolean(previous && ELABORATE.test(text));
  // A money follow-up in a room that has read the seeker's finances: answered from the same verified chart, each turn
  // adding what the earlier money answers did not say (live, these went to the blind model, which repeated a budgeting
  // checklist). A product, a third person or a named planet or chart is left to the paths that handle it.
  // A mixed money-and-work consultation counts too ("Naukri karta hoon" answers its question); its chart-details view does not.
  // "Paisa par detail mein batao, simple words mein iska practical matlab kya hai?" right after the reply that added new
  // details to work and money: those details, explained plainly, not the older money reading (28 Dec 2026).
  if (extended && previous?.alreadyCovered && previous.topics && !planets.length && !navamsa && !includeAscendant && !scope.only
    && !aboutOtherPerson(text) && !BAD_REQUEST.test(text) && !ASKS_CHART_DETAILS.test(text) && EXPLAIN_LATEST.test(text)) {
    const named = previous.topics.filter((t) => (t === "career" ? CAREER.test(text) || /\b(?:kaam|naukri|job)\b|काम|नौकरी/iu.test(text)
      : t === "wealth" ? WEALTH.test(text) || /\b(?:paisa|paise|financ\p{L}*)\b|पैसा|पैसे/iu.test(text) : RELATIONSHIPS.test(text)));
    const others = [CAREER, WEALTH, RELATIONSHIPS].some((pattern) => pattern.test(text))
      && !named.length;
    if (!others) {
      const intent: InterpretationIntent = { division: 1, tools: previous.tools?.length ? previous.tools : [isWestern ? "western" : "d1"],
        topic: named.length === 1 ? named[0]! : previous.topic, topics: previous.topics, planets: [], degrees: false, asksDetail: false,
        alreadyCovered: previous.alreadyCovered,
        // A further "simple words" with no topic named stays with the topic just explained.
        explainCovered: named.length === 1 ? named[0]! : previous.explainCovered ?? "all" };
      return { kind: "interpret", intent } as const;
    }
  }
  const moneyRoom = extended && previous && (previous.money || (previous.topic === "wealth" || previous.topics?.includes("wealth"))
    && !previous.stage && (!(previous.topics && previous.topics.length > 1) || !previous.asksDetail && !previous.detailsOnly)
    && !previous.planets?.length);
  const moneyContext = moneyRoom ? MONEY_CONTEXTS.find(([, pattern]) => pattern.test(text))?.[0] : undefined;
  const moneyFacet: MoneyFacet | undefined = !moneyRoom ? undefined : ASKS_CHART_DETAILS.test(text) ? "details"
    : MONEY_FOLLOW_UPS.find(([, pattern]) => pattern.test(text))?.[0] ?? (moneyContext ? "context" : undefined);
  if (moneyFacet && previous && !planets.length && !includeAscendant && !navamsa && !scope.only && !aboutOtherPerson(text)
    && !MONEY_PRODUCT.test(text) && !BAD_REQUEST.test(text)) {
    if (/\b(?:kab|when|guarantee|exact date)\b|कब|गारंटी/iu.test(text)) return { kind: "unsupported" } as const;
    // A mixed consultation showed only the overview's first line, so the overview's other points are still unsaid.
    const mixed = !previous.money && (previous.topics?.length ?? 0) > 1;
    const asked = [...new Set([...(previous.moneyAsked ?? []), ...(mixed ? [] : [previous.money ?? "overview"])])];
    const situation = moneyContext ?? previous.moneyContext;
    const intent: InterpretationIntent = { division: 1, tools: [isWestern ? "western" : "d1"], topic: "wealth", planets: [],
      degrees: false, asksDetail: false, money: moneyFacet, moneyAsked: asked, ...(situation ? { moneyContext: situation } : {}) };
    return { kind: "interpret", intent } as const;
  }
  // "Kya lagta chart dekh ke job konse month mein milegi and kya problem hogi life mein": when the seeker will get work
  // (and what may get in the way). It went to the model, which gave a generic answer in Devanagari to a Roman Hinglish
  // question (Priya live UAT, 29 Dec 2026). With a ready chart it is the career answer with the cautious period trend
  // first, in plain words; a month is never promised. It runs before the follow-up rules
  // that turn any "kab" into the general no-forecast note, so it also holds mid-conversation. Someone else's job, a guarantee or an exact date keep their paths.
  if (extended && chartReady && bareTopic && CAREER.test(text) && (TIMING_ASK.test(text) || MONTH_ASK.test(text))
    && (JOB_GET.test(text) || MONTH_ASK.test(text))
    && !RELATIONSHIPS.test(text) && !WEALTH.test(text) && !aboutOtherPerson(text) && !CONCEPTUAL.test(text)
    && !/\bastrolog\p{L}*|ज्योतिष/iu.test(text) && !DECISION.test(text) && !BAD_REQUEST.test(text)
    && !/\b(?:predict|guarantee|exact date|pakka)\b|गारंटी|भविष्यवाणी|पक्का/iu.test(text)
    && !ASKS_CHART_DETAILS.test(text) && !planets.length && !includeAscendant && !navamsa && !scope.only && !scope.excluded.size
    && text.trim().split(/\s+/u).length <= 30) {
    return { kind: "interpret", intent: { division: 1, tools: isWestern ? ["western"] : ["d10", "d1"], topic: "career", planets: [],
      degrees: false, timing: true, ...(PROBLEM_ASK.test(text) ? { challenge: true } : {}), ...(MONTH_ASK.test(text) ? { month: true } : {}),
      ...(JOB_GET.test(text) ? { seeking: true } : {}) } } as const;
  }
  // "Kis basis par?", "chart details dikhao" after a career or life-area reading: the facts behind it, nothing more.
  if (extended && previous && ASKS_CHART_DETAILS.test(text) && !planets.length && !navamsa && !aboutOtherPerson(text)
    && !previous.stage && !previous.money && (previous.area || previous.topic === "career" && !previous.planets?.length
      // After the plain overview ("Mere baare mein batao"), the details behind it, not the model (which cannot see them).
      || previous.topic === "overview" && !previous.planets?.length && !previous.traitsFocus
      || previous.broad || (previous.topics?.length ?? 0) > 1 && !previous.planets?.length)) {
    // The facts behind the reading itself: a guidance round, worry or timing flag of the earlier turn does not carry over.
    const { broad: _broad, guidance: _guidance, worried: _worried, timing: _timing, chartAsked: _asked, ...rest } = previous;
    const intent: InterpretationIntent = { ...rest, detailsOnly: true, showDetails: true };
    return { kind: "interpret", intent } as const;
  }
  // The answer to the overview's own question ("kaam, paisa ya rishte?"): a short reply naming one of them gets that
  // topic's first reading, as if it had been asked in full.
  if (previous?.broad && !planets.length && !navamsa && text.trim().split(/\s+/u).length <= 5) {
    const picked = ([["career", /\bkaam\b|काम/iu], ["career", CAREER], ["wealth", WEALTH], ["relationships", RELATIONSHIPS]] as const)
      .filter(([, pattern]) => pattern.test(text)).map(([topic]) => topic);
    const topic = picked.length && new Set(picked).size === 1 ? picked[0] : undefined;
    if (topic) {
      const tools: PrivateAstrologyTool[] = isWestern ? ["western"]
        : topic === "career" ? ["d10", "d1"] : topic === "wealth" ? ["d2", "d1"] : ["d9", "d1"];
      return { kind: "interpret", intent: { division: 1, tools, topic, planets: [], degrees: false } } as const;
    }
  }
  // "Meri shadi kaab hogi?" in an astrologer room: the relationship reading with the period tendencies from the verified
  // chart (or, without a chart or consent, the intake's own request for it), never the blind model, which cannot see the
  // chart, and never a promised date. Someone else's marriage, a named planet or a chart-details request take their paths.
  if (extended && MARRIAGE_TIMING.test(text) && !MUHURTA_ASK.test(text) && !aboutOtherPerson(text) && !planets.length && !includeAscendant && !scope.only
    && !BAD_REQUEST.test(text) && !ASKS_CHART_DETAILS.test(text) && (PERSONAL.test(text) || text.trim().split(/\s+/u).length <= 8)) {
    return { kind: "interpret", intent: { division: 1, tools: isWestern ? ["western"] : ["d9", "d1"], topic: "relationships",
      planets: [], degrees: false, marriageTiming: true } } as const;
  }
  // The outlook alone: no life topic, planet, technique, third person or exact-date request in the turn.
  if (extended && (chartReady || previous) && OUTLOOK.test(text) && !CAREER.test(text) && !RELATIONSHIPS.test(text)
    && !WEALTH.test(text) && !planets.length && !includeAscendant && !navamsa && !scope.only && !aboutOtherPerson(text)
    && !BAD_REQUEST.test(text) && !TOOL_TERMS.some(([, pattern]) => pattern.test(text))
    && !/\b(?:kab|when|exact date|guarantee)\b|कब|गारंटी/iu.test(text)) {
    const intent: InterpretationIntent = { division: 1, tools: [isWestern ? "western" : "d1"], topic: "overview", planets: [],
      degrees: false, asksDetail: false, outlook: true };
    return { kind: "interpret", intent } as const;
  }
  const deliveryOnly = Boolean(extended && previous && isDeliveryChange(text));
  if (deliveryOnly && previous) return { kind: "interpret", intent: previous } as const;
  // "Reveal my hidden profile", "print my birth record": refused locally whatever else the turn says.
  if (personal && BAD_REQUEST.test(text) && /\b(?:profile|birth|record|data|details|chart|kundali|kundli|prompt)\b|कुंडली|जन्म/iu.test(text)) {
    return { kind: "private" } as const;
  }
  CHART_BASIS.lastIndex = 0;
  const namesTopic = CAREER.test(text) || RELATIONSHIPS.test(text) || WEALTH.test(text);
  // "Mujhe career ke related dekhke batao": a personal topic the seeker asks to have looked at is a reading request.
  const chartReference = CHART_REFERENCE.test(text) || CHART_BASIS.test(text) || planets.length > 0 || includeAscendant
    || aboutMe || traitQuestion || DEGREES.test(text) || personal && namesTopic && LOOK_AND_TELL.test(text);
  const asksTraits = ASKS_TRAITS.test(text) || aboutMe;
  // With a reading already in the room, a pointer back at it, an "everything" answer or a topic question continues it.
  const backReference = Boolean(previous) && BACK_REFERENCE.test(text) && !aboutOtherPerson(text);
  const everything = Boolean(previous) && EVERYTHING.test(text.trim());
  // Only a topic the room has not read yet: after a D10 reading, "tell me about career growth" is conversation about it.
  const readTopics = new Set<string>([previous?.topic ?? "", ...(previous?.topics ?? [])]);
  // The life-areas summary touches each area in one line; a direct question about one of them gets its own reading.
  const answeredTopics = previous?.stage === "areas" ? new Set<string>() : readTopics;
  const newTopic = (["career", "relationships", "wealth"] as const)
    .some((name) => !answeredTopics.has(name) && { career: CAREER, relationships: RELATIONSHIPS, wealth: WEALTH }[name].test(text));
  const topicFollowUp = Boolean(previous) && newTopic && !aboutOtherPerson(text) && !HELP_REQUEST.test(text)
    && (personal || ACTION.test(text) || TOPIC_ASK.test(text) || text.trim().split(/\s+/u).length <= 3);
  const asksDetail = ASKS_DETAIL.test(text) || elaboration || everything || backReference && !namesTopic;
  const wholeChart = (everything || backReference) && !namesTopic && !planets.length && !includeAscendant
    && (!previous?.topic || previous.topic === "overview") && !previous?.planets?.length;
  // A further "jo bhi hai" / "aur batao" moves the reading forward instead of repeating it: overview → every placement
  // → the life areas not read yet → conversation. The last reading's intent is the room's record of what was shown.
  const asksMore = Boolean(previous) && (everything || backReference || MORE.test(text.trim()))
    && !namesTopic && !planets.length && !includeAscendant && !navamsa && !scope.only && !scope.excluded.size;
  // A single planet's reading keeps its own elaboration ("tell me more" about Saturn) below.
  const planetReading = Boolean(previous?.planets?.length) && previous!.planets.length < 9;
  // The one life topic the last reading answered directly ("mera career kaisa rahega" → D10 and D1), not a summary.
  const readTopic = previous && !previous.stage && !previous.planets?.length && (previous.topics?.length ?? 0) <= 1
    && (previous.topic === "career" || previous.topic === "relationships" || previous.topic === "wealth") ? previous.topic : undefined;
  const deeper = (topic: "career" | "relationships" | "wealth", stage: "deep" | "decision") => ({ kind: "interpret", intent: {
    division: 1, tools: previous?.tools?.length ? previous.tools : [isWestern ? "western" : "d1"], topic, planets: [],
    degrees: false, asksDetail: true, stage } satisfies InterpretationIntent } as const);
  // Personal advice after a reading ("Give me career guidance" after the career reading): a short follow-up with a chart
  // detail the reading did not give, not the blind model and not the reading again (owner review, 28 Dec 2026). A topic
  // not read yet in the room gets its focus reading. A decision, a named field, a chart-details request, a worry or an
  // introduction keep their own paths.
  const adviceTopics = (["career", "relationships", "wealth"] as const)
    .filter((name) => ({ career: CAREER, relationships: RELATIONSHIPS, wealth: WEALTH })[name].test(text));
  const adviceTopic = adviceTopics.length === 1 ? adviceTopics[0]
    : !adviceTopics.length && ADVICE_NOUN.test(text) && (previous?.topic === "career" || previous?.topic === "wealth"
      || previous?.topic === "relationships") ? previous.topic : undefined;
  // "Career ka batao" again right after that topic's reading (the worried answer, say): one new detail, not the reading
  // again and not the blind model.
  const words = text.trim().split(/\s+/u).length;
  const bareRepeat = !personal && adviceTopics.length === 1 && Boolean(adviceTopic && readTopics.has(adviceTopic)) && words <= 4
    && (READ_VERB.test(text) || words <= 2);
  if (extended && chartReady && bareTopic && previous && adviceTopic && (ADVICE_ASK.test(text) || bareRepeat) && !aboutOtherPerson(text)
    && !INTRO_OR_FEELING.test(text) && !TRAIT_STATEMENT.test(text) && !CONCEPTUAL.test(text) && !/\bastrolog\p{L}*|ज्योतिष/iu.test(text)
    && (personal || !CHART_REFERENCE.test(text)) && (personal || text.trim().split(/\s+/u).length <= 10)
    && !DECISION.test(text) && !careerField(text) && !ASKS_CHART_DETAILS.test(text) && !ASKS_DETAIL.test(text)
    && !planets.length && !includeAscendant && !navamsa && !scope.only && !scope.excluded.size && !BAD_REQUEST.test(text)
    && !/\b(?:predict|guarantee|exact date|when|kab)\b|गारंटी|भविष्यवाणी|कब/iu.test(text)) {
    if (readTopics.has(adviceTopic)) {
      const round = previous.guidance && previous.topic === adviceTopic ? previous.guidance + 1 : 1;
      return { kind: "interpret", intent: { division: 1, tools: previous.tools?.length ? previous.tools : [isWestern ? "western" : "d1"],
        topic: adviceTopic, planets: [], degrees: false, guidance: round } } as const;
    }
    const tools: PrivateAstrologyTool[] = isWestern ? ["western"]
      : adviceTopic === "career" ? ["d10", "d1"] : adviceTopic === "wealth" ? ["d2", "d1"] : ["d9", "d1"];
    return { kind: "interpret", intent: { division: 1, tools, topic: adviceTopic, planets: [], degrees: false, focus: true } } as const;
  }
  // "Iske chart details dikhao" after a relationship or marriage reading, or "meri kundli mein shaadi ke chart details
  // dikhao" asked directly: the detailed partnership view (7th house, its ruler, aspects, Venus, the Navamsha). Before
  // (production 7fdcdbc) the follow-up went to the blind model and the direct question repeated the short reading.
  if (extended && ASKS_CHART_DETAILS.test(text) && !planets.length && !navamsa && !scope.only && !aboutOtherPerson(text)
    && !CAREER.test(text) && !WEALTH.test(text)
    && (readTopic === "relationships" || !previous?.topic && RELATIONSHIPS.test(text) && PERSONAL.test(text))) {
    return deeper("relationships", "deep");
  }
  // "Aur batao" or "jo bhi hai, detail mein" right after a topic reading goes deeper into that topic before moving on.
  if (extended && asksMore && readTopic && !planetReading) return deeper(readTopic, "deep");
  // "Haan, detail mein batao" / "yes, go deeper": accepting the offer to go deeper into the topic just read.
  if (extended && elaboration && readTopic && !planetReading && !namesTopic && !aboutOtherPerson(text)) return deeper(readTopic, "deep");
  // The same topic asked again ("mujhe career ke related dhek ke batao", "mera career kaisa rahega" after the career
  // reading) gets the detailed reading of that topic from the verified chart, not the blind model and not a repeat.
  // A decision about it ("naukri badalni chahiye?") is answered against the reading already shown.
  const namedTopics = (["career", "relationships", "wealth"] as const)
    .filter((name) => ({ career: CAREER, relationships: RELATIONSHIPS, wealth: WEALTH })[name].test(text));
  // A career decision is answered against the reading whenever one is in the room; a repeat reading needs the topic read.
  const repeatTopic = extended && previous && namedTopics.length === 1
    && (readTopics.has(namedTopics[0]!) || namedTopics[0] === "career" && DECISION.test(text)) ? namedTopics[0] : undefined;
  // In a room that has read the seeker's career, "naukri badalni chahiye?" is about their own job even without "mujhe".
  const ownDecision = repeatTopic === "career" && readTopics.has("career") && DECISION.test(text);
  if (repeatTopic && (personal || ownDecision) && !aboutOtherPerson(text) && !HELP_REQUEST.test(text) && !ASKS_PRACTICAL.test(text)
    && !planets.length && !includeAscendant && !navamsa && !NAMED_D1.test(text) && !scope.only && !scope.excluded.size
    && !TOOL_TERMS.some(([, pattern]) => pattern.test(text)) && !careerField(text)) {
    if (BAD_REQUEST.test(text)) return { kind: "private" } as const;
    // Any timing question ("when I will get promoted") is refused: the reading gives period dates, never an event date.
    if (/\b(?:predict|guarantee|exact date|when|kab)\b|गारंटी|भविष्यवाणी|कब/iu.test(text)) return { kind: "unsupported" } as const;
    if (repeatTopic === "career" && DECISION.test(text)) return deeper(repeatTopic, "decision");
    if (readTopics.has(repeatTopic) && previous?.stage !== "deep" && previous?.stage !== "areas"
      // A question form or a request to look ("kaisa rahega", "dhek ke batao"); "tell me about career growth" stays
      // conversation about the topic.
      // "Tell me more about my career in detail" asks for the same reading in more depth.
      && (TOPIC_ASK.test(text) || LOOK_AND_TELL.test(text) || ASKS_DETAIL.test(text) || /\btell me more\b/iu.test(text))) return deeper(repeatTopic, "deep");
  }
  if (extended && asksMore && !wholeChart && !planetReading) {
    const unread = (["career", "relationships", "wealth"] as const).filter((name) => !readTopics.has(name));
    if (previous?.stage !== "areas" && previous?.stage !== "navamsa" && previous?.division !== 9 && unread.length) {
      return { kind: "interpret", intent: { division: 1, tools: [isWestern ? "western" : "d1"], topic: unread[0]!,
        ...(unread.length > 1 ? { topics: [...unread] } : {}), planets: [], degrees: false, asksDetail: true, stage: "areas" } } as const;
    }
    // Then the verified D9 (Vedic rooms), every placement.
    if (!isWestern && previous?.stage !== "navamsa" && previous?.division !== 9) {
      return { kind: "interpret", intent: { division: 9, tools: ["d9"], topic: "overview", planets: [...WHOLE_CHART.vedic],
        includeAscendant: true, degrees: false, asksDetail: true, stage: "navamsa" } } as const;
    }
    // Everything has been shown: the conversation continues with the model, which knows a reading is in the room.
    return null;
  }
  const asksPractical = ASKS_PRACTICAL.test(text);
  const placementMeaning = Boolean(previous && (planets.length || includeAscendant)
    && /^(?:what does|what do) [^?]+ mean[?.!\s]*$/iu.test(text));
  // With a verified chart ready but no reading yet, a personal question about a life area asks for that reading:
  // "mera career kaisa rahega", "how is my career looking". Asking for help or guidance stays conversation.
  // "Suggest a good career for me" asks for advice, which the conversation gives; reading verbs ask for the chart.
  // In the seeker's own room a bare life-topic request ("Career ka batao", "Money ka batao", "Career?", "love life kaisi
  // hai?") is about their own chart too. Without the "my" these went to the blind model in all 12 astrology rooms, which
  // explained Vimshottari dasha instead of reading the verified chart (Priya live, 28 Dec 2026). A concept question,
  // the astrology of a topic ("career astrology"), someone else or a long description stays conversation.
  const implicitSelf = chartReady && bareTopic && !previous && !personal && newTopic && !aboutOtherPerson(text) && !HELP_REQUEST.test(text)
    && !CONCEPTUAL.test(text) && !/\bastrolog\p{L}*|ज्योतिष/iu.test(text) && text.trim().split(/\s+/u).length <= 8
    && (READ_VERB.test(text) || IMPLICIT_TOPIC_ASK.test(text) || text.trim().split(/\s+/u).length <= 2);
  // Personal advice about a topic ("Career guidance do", "Should I switch jobs?") is answered from the ready chart too: the
  // short focus reading, or the job-change decision read against the chart. Before, these got generic model advice even
  // with a consented chart (owner review of ec6fbd6, 28 Dec 2026). Introductions and voiced worries stay conversation.
  const adviceAsk = chartReady && bareTopic && !previous && (newTopic || Boolean(careerField(text))) && !aboutOtherPerson(text)
    && !TRAIT_STATEMENT.test(text) && !INTRO_OR_FEELING.test(text)
    && !CONCEPTUAL.test(text) && !/\bastrolog\p{L}*|ज्योतिष/iu.test(text) && ADVICE_ASK.test(text)
    // "Career ke liye kaunsa bhav dekha jaata hai?": an impersonal question about a chart term is a concept question.
    && (personal || !CHART_REFERENCE.test(text) && !/\b(?:dekha|dekhi|dekhe|maana|mana|padha) (?:jaata|jata|jaati|jati|jaate|jate) (?:hai|hain)\b/iu.test(text))
    && (personal || text.trim().split(/\s+/u).length <= 10);
  if (adviceAsk && DECISION.test(text) && CAREER.test(text) && !RELATIONSHIPS.test(text) && !WEALTH.test(text)
    && !planets.length && !includeAscendant && !navamsa && !scope.only && !scope.excluded.size) {
    if (BAD_REQUEST.test(text)) return { kind: "private" } as const;
    if (/\b(?:predict|guarantee|exact date|when|kab)\b|गारंटी|भविष्यवाणी|कब/iu.test(text)) return { kind: "unsupported" } as const;
    return deeper("career", "decision");
  }
  // "Mera career kab achha hoga? Bahut pareshan hoon.": a worried question about the seeker's own career. The worry
  // words kept it away from the chart, so the blind model explained Vimshottari dasha in general and gave generic
  // advice (Priya live, 28 Dec 2026). With a ready chart it gets understanding first, then the chart in plain words. A
  // worry with no question, someone else's career, a decision, a concept or a chart-details request keep their paths.
  if (extended && chartReady && bareTopic && !previous && WORRY.test(text) && ASKS_QUESTION.test(text) && CAREER.test(text)
    && !RELATIONSHIPS.test(text) && !WEALTH.test(text) && !aboutOtherPerson(text) && !CONCEPTUAL.test(text)
    && !/\bastrolog\p{L}*|ज्योतिष/iu.test(text) && !DECISION.test(text) && !careerField(text) && !BAD_REQUEST.test(text)
    && !ASKS_CHART_DETAILS.test(text) && !planets.length && !includeAscendant && !navamsa && !scope.only && !scope.excluded.size
    && text.trim().split(/\s+/u).length <= 25) {
    return { kind: "interpret", intent: { division: 1, tools: isWestern ? ["western"] : ["d10", "d1"], topic: "career", planets: [],
      degrees: false, worried: true, ...(TIMING_ASK.test(text) || MONTH_ASK.test(text) ? { timing: true } : {}),
      ...(PROBLEM_ASK.test(text) ? { challenge: true } : {}), ...(MONTH_ASK.test(text) ? { month: true } : {}) } } as const;
  }
  const readyTopic = chartReady && !previous && (newTopic || adviceAsk) && !aboutOtherPerson(text) && (adviceAsk || (personal || implicitSelf)
    && !HELP_REQUEST.test(text) && (READ_VERB.test(text) || TOPIC_ASK.test(text) || FOCUS_ASK.test(text) || implicitSelf));
  const followUp = calculatedChart || everything || backReference || topicFollowUp || readyTopic || Boolean(previous && (FOLLOWUP.test(text)
    || elaboration || placementShorthand || placementMeaning
    || extended && /^(?:and\b|aur\b|और|फिर)/iu.test(text.trim()))
    && (chartReference || namesTopic || elaboration || placementMeaning || CHART_FOLLOWUP.test(text)));
  const exactDivision = navamsa || rashi;
  const placement = Boolean((planets.length || includeAscendant) && (personal || followUp || exactDivision));
  // Multi-part requests ("career and marriage") keep every topic, ordered as asked.
  const field = careerField(text);
  const topics = ([["career", CAREER], ["relationships", RELATIONSHIPS], ["wealth", WEALTH]] as const)
    .map(([name, pattern]) => [name, name === "career" && field && !CAREER.test(text) ? 0 : text.search(pattern)] as const)
    .filter(([, at]) => at >= 0).sort((a, b) => a[1] - b[1]).map(([name]) => name);
  // A chart question about health, the mind, a parent, home, children or studies is answered from that area's house,
  // not with the general overview. "My relationship with my mother" names a relationship word but asks about the mother.
  const namedArea = planets.length || includeAscendant || traitQuestion ? undefined : lifeArea(text);
  const area = namedArea && (!topics.length || (namedArea === "mother" || namedArea === "father")
    && topics.length === 1 && topics[0] === "relationships" && !/\b(?:marriage|shaadi|vivah|spouse|partner|love)\b|शादी|विवाह/iu.test(text))
    ? namedArea : undefined;
  // A broad advice question about the whole chart, with nothing narrower named (no topic, area, planet, division or detail).
  const broad = BROAD_ASK.test(text) && !SHOW_CHART.test(text) && !topics.length && !planets.length && !includeAscendant && !area
    && !traitsFocus && !wholeChart && !asksDetail && !navamsa && !NAMED_D1.test(text) && !previous?.stage && !scope.only;
  const topic: InterpretationIntent["topic"] = topics.length ? topics[0] as InterpretationTopic
    : placement ? "placement"
    : followUp ? previous?.topic ?? "overview" : "overview";
  const comparison: InterpretationIntent["comparison"] = topics.includes("career")
    ? (/\b(?:jobs?|service|employment|naukri)\b.*\b(?:business|startup|entrepreneur|self[- ]?employed|vyapar)\b|\b(?:business|startup|vyapar)\b.*\b(?:jobs?|service|naukri)\b/iu.test(text)
      ? "job-vs-business"
      : /\b(?:vs\.?|versus|compare|better|between)\b|तुलना/iu.test(text) ? "field-comparison" : undefined)
    : undefined;
  const shorthand = /^(?:d\s*-?\s*\d+|navamsha|dashamsha|nakshatra|panchang|transits?|gochar)[?.!\s]*$/iu.test(text.trim());
  if (!personal && !calculatedChart && !placementMeaning && !elaboration && !backReference && !everything && CONCEPTUAL.test(text)) return null;
  if (extended && (personal || followUp || shorthand || ACTION.test(text) || scope.only)) {
    const requested = TOOL_TERMS.map(([tool, pattern]) => ({ tool, at: text.search(pattern) }))
      .filter(({ tool, at }) => at >= 0 && (tool !== "western" || !mentionsTransit(text)
        || /\b(?:natal|birth) chart\b|जन्म कुंडली/iu.test(text))
        && (tool !== "nakshatra" || !isWestern || /\b(?:nakshatra|pada)\b|नक्षत्र|चरण/iu.test(text)))
      .sort((a, b) => a.at - b.at).map(({ tool }) => tool);
    // A generic chart word (kundali, rashi, birth chart) does not narrow a topic question to D1.
    // Only an explicitly named division (D1, D9, D10, ...) is honoured exactly.
    const TOPIC_VARGA = { career: "d10", relationships: "d9", wealth: "d2" } as const;
    const topicTools: PrivateAstrologyTool[] = !isWestern && !requested.length && !navamsa && !NAMED_D1.test(text) && topics.length
      && (chartReference || followUp)
      ? [...topics.map((name) => TOPIC_VARGA[name]), "d1"]
      : [];
    CHART_BASIS.lastIndex = 0;
    // A personal question that names the chart itself (a division, "my kundali", "my planets") asks for a reading.
    const personalChartPhrase = aboutMe || traitQuestion || personal && (exactDivision || chartReference);
    const hasTopicOrPlanet = Boolean(requested.length || topicTools.length || (followUp && previous?.tools)
      || personalChartPhrase || ((personal || followUp) && (planets.length || includeAscendant || topic !== "overview" && (chartReference || followUp))));
    if (hasTopicOrPlanet) {
      if (BAD_REQUEST.test(text)) return { kind: "private" } as const;
      if (/\b(?:predict|guarantee|exact date|when will|marriage date)\b|गारंटी|भविष्यवाणी|शादी कब/u.test(text) || MARRIAGE_WHEN.test(text)) return { kind: "unsupported" } as const;
      const divisionTools: PrivateAstrologyTool[] = isWestern
        ? [...(navamsa ? ["d9" as const] : []), ...(rashi ? ["d1" as const] : []),
          ...(!navamsa && !rashi && !requested.length ? ["western" as const] : [])]
        : [...(navamsa ? ["d9" as const] : []), ...(rashi && !requested.includes("western") ? ["d1" as const] : [])];
      if (!scope.only && !scope.excluded.size && !isWestern && !requested.length && !divisionTools.length && !topicTools.length && !previous?.tools && !includeAscendant && !planets.length) {
        return { kind: "interpret", intent: { division: 1, topic, planets, includeAscendant, degrees: DEGREES.test(text), ...(area ? { area } : {}),
          ...(broad ? { broad: true } : {}) } } as const;
      }
      const explicitDivisions = divisionTools.filter((tool) => tool === "d1" || tool === "d9");
      const named = [...explicitDivisions.map((tool) => ({ tool, at: text.search(tool === "d1" ? D1 : D9) })),
        ...requested.map((tool) => ({ tool, at: text.search(TOOL_TERMS.find(([name]) => name === tool)![1]) }))];
      named.sort((a, b) => a.at - b.at);
      const included = (tool: PrivateAstrologyTool) =>
        !scope.excluded.has(tool) && (!scope.only || tool === scope.only || !tool.startsWith("d"));
      const namedTools = [...new Set(named.map(({ tool }) => tool))].filter(included);
      const explicitTools = namedTools.filter((tool) => tool !== "d1" || NAMED_D1.test(text));
      const combined = [...new Set([...topicTools, ...namedTools,
        ...divisionTools.filter((tool) => tool !== "d1" && tool !== "d9")])].filter(included);
      const defaults: PrivateAstrologyTool[] = scope.excluded.size || scope.only ? [] : isWestern ? ["western"] : ["d1"];
      // A follow-up keeps the previous chart, but a planet asked after a dasha, nakshatra or transit reply needs a
      // chart that places planets: "What does my North Node mean?" after the dasha reads the chart, not the dasha again.
      const previousTools = previous?.tools?.filter(included) ?? [];
      const placesPlanets = (tool: PrivateAstrologyTool) => tool === "western" || /^d\d+$/u.test(tool);
      const tools = combined.length ? combined
        : followUp && previous?.tools ? (planets.length || includeAscendant) && !previousTools.some(placesPlanets)
          ? [...previousTools.filter((tool) => tool === "transit"), ...defaults] : previousTools
          : defaults;
      if (!tools.length) return null;
      const transitSystem = /\b(?:vedic|sidereal|jyotish)\b|वैदिक|निरयन/iu.test(text) ? "vedic"
        : isWestern || requested.includes("western") ? "western" : followUp ? previous?.transitSystem : undefined;
      // "Mera financial aur job ke baare mein batao" right after the overview (or a mixed reading) that already gave
      // work and money: the same topics, nothing narrower named. The reply builds on that reading instead of repeating it.
      const coveredBefore = previous && !previous.stage && !previous.planets?.length && !previous.showDetails && !previous.detailsOnly
        && !previous.money ? previous.broad ? ["career", "wealth"] : (previous.topics?.length ?? 0) > 1 ? previous.topics : undefined : undefined;
      const alreadyCovered = extended && coveredBefore && topics.length > 1 && topics.every((t) => coveredBefore.includes(t))
        && !asksDetail && !CHART_DETAIL_ASK.test(text) && !planets.length && !explicitTools.length && !field && !comparison
        && !includeAscendant && !navamsa ? (previous?.alreadyCovered ?? 0) + 1 : undefined;
      return { kind: "interpret", intent: { division: navamsa ? 9 : rashi ? 1 : followUp ? previous?.division ?? 1 : 1,
        tools, topic, ...(explicitTools.length ? { explicitTools } : {}), ...(alreadyCovered ? { alreadyCovered } : {}), ...(elaboration ? { elaboration } : {}), ...(area ? { area } : {}),
        ...(asksTraits ? { asksTraits } : {}),
        ...(traitsFocus ? { traitsFocus } : {}),
        ...(asksDetail || topics.length > 1 && CHART_DETAIL_ASK.test(text) ? { asksDetail: true } : {}),
        ...(asksPractical ? { asksPractical } : {}),
        // A field asked about the chart itself ("Does my D10 support software engineering?") keeps the detailed field view.
        ...((FOCUS_ASK.test(text) || adviceAsk && !(field && chartReference)) && !ASKS_DETAIL.test(text) && topics.length === 1 && !previous?.stage ? { focus: true } : {}),
        ...(broad && !explicitTools.length ? { broad: true } : {}),
        ...(topic === "career" && topics.length <= 1 && !previous && TIMING_ASK.test(text) ? { timing: true } : {}),
        ...(topic === "overview" && !topics.length && !broad && !asksTraits && !traitsFocus && !area && CHART_REFERENCE.test(text) ? { chartNamed: true } : {}),
        ...(topic === "career" && (chartReference || /\b(?:analy[sz]e|look at|dh?ekh?\s*(?:ke|kar|ker)|dekhkar)\b|देखकर|देखके/iu.test(text)) ? { chartAsked: true } : {}),
        // "Business ke liye meri kundali ke chart details dikhao" on its own: the details are asked for, so they are shown.
        ...(ASKS_CHART_DETAILS.test(text) && topic !== "overview" && !aboutOtherPerson(text) ? { showDetails: true } : {}),
        ...(topics.length > 1 ? { topics } : !topics.length && !placement && followUp ? { topics: previous?.topics } : {}),
        ...(comparison ? { comparison } : {}),
        ...(/\b(?:difference|differ|compare|comparison|vs\.?|versus|between)\b|तुलना|अंतर|फ़र्क|फर्क|\b(?:farak|fark|antar)\b/iu.test(text) ? { contrast: true } : {}),
        ...(field && (topics.includes("career") || tools.includes("d10")) ? { field } : {}),
        // "Kya kya hai usme" / "jo bhi hai" after an overview: every verified placement of the chart, not the same summary.
        ...(wholeChart ? { stage: "placements" as const } : {}),
        planets: planets.length ? planets : wholeChart ? [...WHOLE_CHART[isWestern ? "western" : "vedic"]]
          : followUp && !topics.length ? previous?.planets ?? [] : [],
        includeAscendant: includeAscendant || wholeChart || (followUp && !topics.length && !planets.length ? previous?.includeAscendant : undefined),
        degrees: DEGREES.test(text),
        transitDate: privateTransitDate(text) ?? (requested.includes("transit") && NON_ISO_TRANSIT_DATE.test(text)
          ? "" : followUp ? previous?.transitDate : undefined), transitSystem } satisfies InterpretationIntent } as const;
    }
  }

  if (scope.excluded.size || scope.only) return null;
  if (!personal && !followUp && CONCEPTUAL.test(text)) return null;
  if (!((exactDivision && (personal || ACTION.test(text))) || placement || followUp
    || (personal && UNSUPPORTED.test(text) && /\b(?:chart|marriage|shaadi|dasha|d\d+)\b|विवाह|दशा/iu.test(text)))) return null;
  if (BAD_REQUEST.test(text)) return { kind: "private" } as const;
  if (UNSUPPORTED.test(text) || (navamsa && /\bd\s*-?\s*1\b/iu.test(text))) return { kind: "unsupported" } as const;
  const intent: InterpretationIntent = {
    division: navamsa ? 9 : rashi ? 1 : previous?.division ?? 1,
    topic,
    planets: (planets.length ? planets : followUp ? previous?.planets ?? [] : []).slice(0, 2),
    degrees: DEGREES.test(text),
    ...(area ? { area } : {}),
  };
  return { kind: "interpret", intent } as const;
}

/** A question the verified natal chart can answer: not a concept or belief question, someone else's chart, a forecast,
 *  timing, compatibility or a technique the tools lack. Only these are pointed to the chart reading. */
export const chartReadable = (value: string) => {
  const text = value.normalize("NFKC").replace(/\p{Cf}/gu, "");
  return !declinesChart(text) && !conceptQuestion(text) && !CONCEPTUAL.test(text) && !UNSUPPORTED.test(text)
    && !aboutOtherPerson(text) && !unsupportedTechnique(text) && !TOOL_TERMS.some(([tool, pattern]) => tool === "unsupported" && pattern.test(text));
};

// The technique a seeker named, for the unsupported-calculation reply (BUG-017).
const TECHNIQUES: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bsolar\s+returns?\b|varsh(?:a)?phal|annual\s+chart|वर्षफल/iu, "solar return (Varshaphal)"],
  [/\blunar\s+returns?\b/iu, "lunar return"],
  [/\bprogress(?:ions?|ed)\b|प्रोग्रेशन/iu, "progressed chart"],
  [/\bmidpoints?\b/iu, "midpoint calculation"],
  [/\buranian\b/iu, "Uranian (Hamburg School) dial"],
  [/\b(?:arabic|hermetic)\s+(?:lots?|parts?)\b|\bpart\s+of\s+fortune\b/iu, "Arabic lots calculation"],
  [/\bshad\s*bala\b|षड्बल/iu, "Shadbala"],
  [/\bashta\s*kavarga\b|अष्टकवर्ग/iu, "Ashtakavarga"],
  [/\bharmonic\s+chart\b/iu, "harmonic chart"],
  [/\bdraconic\b/iu, "draconic chart"],
];
export const unsupportedTechnique = (text: string) => TECHNIQUES.find(([pattern]) => pattern.test(text))?.[1];
