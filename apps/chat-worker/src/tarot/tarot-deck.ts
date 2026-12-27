import { CELTIC_POSITIONS, MINOR_DETAIL } from "../../../../packages/utils/src/rws-editorial";
import { EXISTING_TAROT_TERMS } from "../support/domain-terms";
import { readingFollowUp } from "../support/repeat-turn";

// Compact tarot deck for chat worker — card names, keywords, and guidance only.
// Minor-card meanings are shared with the web deck. Chat keeps its persisted IDs.

export interface WorkerTarotCard {
  id: string;
  name: string;
  arcana: "major" | "minor";
  suit?: string;
  symbol: string;
  keywords: string[];
  upright: string;
  reversed: string;
  guidance: string;
}

export interface WorkerDrawnCard {
  card: WorkerTarotCard;
  isReversed: boolean;
  position: string;
}

export const SPREADS = {
  single: { name: "Single Card", count: 1, positions: ["Guidance"] },
  three: { name: "Three-Card Spread", count: 3, positions: ["Past", "Present", "Future"] },
  love: { name: "Love Spread", count: 5, positions: ["You", "Your Partner", "The Bond", "Challenge", "Outcome"] },
  celtic: { name: "Celtic Cross", count: 10, positions: CELTIC_POSITIONS },
  decision: { name: "Decision Reflection", count: 3, positions: ["Priority", "Trade-off", "Next Step"] },
  change: { name: "Change Reflection", count: 3, positions: ["Present Pattern", "What Can Change", "Small Experiment"] },
  relationship: { name: "Relationship Reflection", count: 3, positions: ["Your Need", "Boundary", "Conversation"] },
} as const;

export type SpreadKey = keyof typeof SPREADS;

const MAJOR: WorkerTarotCard[] = [
  { id: "major-0", name: "The Fool", arcana: "major", symbol: "🃏", keywords: ["beginnings", "innocence", "spontaneity"], upright: "New beginnings, infinite potential, a leap of faith", reversed: "Recklessness, risk-taking, holding back from a needed change", guidance: "Trust the journey ahead — even uncertainty has its own wisdom." },
  { id: "major-1", name: "The Magician", arcana: "major", symbol: "🪄", keywords: ["willpower", "creation", "skill"], upright: "Manifestation, resourcefulness, power and inspired action", reversed: "Manipulation, untapped talents, trickery", guidance: "You have all the tools you need — channel them with intention." },
  { id: "major-2", name: "The High Priestess", arcana: "major", symbol: "🌙", keywords: ["intuition", "mystery", "subconscious"], upright: "Intuition, sacred knowledge, the unseen realm", reversed: "Secrets, withdrawal, silence", guidance: "Listen to the quiet voice within — it knows what the mind cannot see." },
  { id: "major-3", name: "The Empress", arcana: "major", symbol: "👑", keywords: ["abundance", "nurturing", "fertility"], upright: "Feminine power, nurture, growth and abundance", reversed: "Creative block, dependence on others", guidance: "Create space for growth — nature does not hurry, yet everything is accomplished." },
  { id: "major-4", name: "The Emperor", arcana: "major", symbol: "🏛️", keywords: ["authority", "structure", "control"], upright: "Leadership, vision, discipline and authority", reversed: "Domination, excessive control, rigidity", guidance: "Build with structure — true power comes from clarity of purpose." },
  { id: "major-5", name: "The Hierophant", arcana: "major", symbol: "📿", keywords: ["tradition", "conformity", "education"], upright: "Spiritual wisdom, tradition, conformity", reversed: "Rebellion, subversiveness, new approaches", guidance: "Honour the wisdom of the past, but question what no longer serves." },
  { id: "major-6", name: "The Lovers", arcana: "major", symbol: "💕", keywords: ["love", "harmony", "choices"], upright: "Love, harmony, relationships, values alignment", reversed: "Disharmony, imbalance, misalignment", guidance: "Choose with your heart — the right path feels like coming home." },
  { id: "major-7", name: "The Chariot", arcana: "major", symbol: "⚡", keywords: ["determination", "willpower", "victory"], upright: "Control, willpower, success through determination", reversed: "Lack of direction, aggression, no control", guidance: "Hold the reins steady — victory comes to those who do not waver." },
  { id: "major-8", name: "Strength", arcana: "major", symbol: "🦁", keywords: ["courage", "patience", "compassion"], upright: "Inner strength, courage, patience and compassion", reversed: "Self-doubt, weakness, insecurity", guidance: "True strength is gentle — tame the storm within with quiet resolve." },
  { id: "major-9", name: "The Hermit", arcana: "major", symbol: "🏔️", keywords: ["introspection", "solitude", "wisdom"], upright: "Soul-searching, introspection, being alone", reversed: "Isolation, loneliness, withdrawal", guidance: "Step back and look within — the answers you seek are in the silence." },
  { id: "major-10", name: "Wheel of Fortune", arcana: "major", symbol: "🎡", keywords: ["change", "cycles", "destiny"], upright: "Good luck, karma, life cycles, turning point", reversed: "Bad luck, resistance to change, breaking cycles", guidance: "The wheel turns — embrace change as the universe rearranges for your benefit." },
  { id: "major-11", name: "Justice", arcana: "major", symbol: "⚖️", keywords: ["fairness", "truth", "balance"], upright: "Fairness, truth, cause and effect, law", reversed: "Unfairness, dishonesty, unaccountability", guidance: "Seek truth over comfort — justice always finds its balance." },
  { id: "major-12", name: "The Hanged Man", arcana: "major", symbol: "🔄", keywords: ["surrender", "perspective", "pause"], upright: "Pause, surrender, letting go, new perspectives", reversed: "Delays, resistance, stalling", guidance: "Sometimes you must stop to see clearly — surrender is not defeat." },
  { id: "major-13", name: "Death", arcana: "major", symbol: "🦋", keywords: ["transformation", "ending", "transition"], upright: "Endings, change, transformation, transition", reversed: "Resistance to change, personal transformation delayed", guidance: "What ends makes space for what begins — transformation is not loss." },
  { id: "major-14", name: "Temperance", arcana: "major", symbol: "⏳", keywords: ["balance", "moderation", "patience"], upright: "Balance, moderation, patience, purpose", reversed: "Imbalance, excess, self-healing needed", guidance: "Blend opposites with patience — the middle path holds the deepest wisdom." },
  { id: "major-15", name: "The Devil", arcana: "major", symbol: "⛓️", keywords: ["shadow", "attachment", "illusion"], upright: "Shadow self, attachment, addiction, restriction", reversed: "Releasing limiting beliefs, exploring dark thoughts, detachment", guidance: "Name the chain — awareness is the first step to freedom." },
  { id: "major-16", name: "The Tower", arcana: "major", symbol: "🌩️", keywords: ["upheaval", "revelation", "awakening"], upright: "Sudden change, upheaval, revelation, awakening", reversed: "Fear of change, averting disaster, delaying the inevitable", guidance: "What crumbles was built on false ground — rebuild on truth." },
  { id: "major-17", name: "The Star", arcana: "major", symbol: "⭐", keywords: ["hope", "inspiration", "serenity"], upright: "Hope, faith, purpose, renewal, spirituality", reversed: "Lack of faith, despair, self-trust issues", guidance: "Even in the darkest sky, your star still shines — keep looking up." },
  { id: "major-18", name: "The Moon", arcana: "major", symbol: "🌕", keywords: ["illusion", "fear", "subconscious"], upright: "Illusion, fear, anxiety, subconscious, intuition", reversed: "Release of fear, repressed emotion, inner clarity", guidance: "Not all is as it seems — trust your intuition to navigate the fog." },
  { id: "major-19", name: "The Sun", arcana: "major", symbol: "☀️", keywords: ["joy", "success", "vitality"], upright: "Positivity, fun, warmth, success, vitality", reversed: "Inner child, feeling down, overly optimistic", guidance: "Step into the light — you have earned this warmth and joy." },
  { id: "major-20", name: "Judgement", arcana: "major", symbol: "📯", keywords: ["rebirth", "calling", "reckoning"], upright: "Rebirth, inner calling, absolution, reckoning", reversed: "Self-doubt, refusal of calling, self-forgiveness needed", guidance: "Answer the call within — it is time to rise into who you are becoming." },
  { id: "major-21", name: "The World", arcana: "major", symbol: "🌍", keywords: ["completion", "integration", "accomplishment"], upright: "Completion, integration, accomplishment, travel", reversed: "Seeking personal closure, short-cuts, delays", guidance: "A cycle completes — honour the journey, then step boldly into the next." },
];

const MINOR_SUITS = [
  { suit: "wands", symbol: "🔥", element: "fire" },
  { suit: "cups", symbol: "💧", element: "water" },
  { suit: "swords", symbol: "💨", element: "air" },
  { suit: "pentacles", symbol: "🌍", element: "earth" },
] as const;

const COURT = ["Page", "Knight", "Queen", "King"];
const MINOR_NAMES = ["Ace", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];

function buildMinorDeck(): WorkerTarotCard[] {
  const cards: WorkerTarotCard[] = [];
  for (const { suit, symbol } of MINOR_SUITS) {
    for (let i = 0; i < MINOR_NAMES.length; i++) {
      const name = MINOR_NAMES[i]!;
      const meaning = MINOR_DETAIL[suit][i]!;
      cards.push({
        id: `minor-${suit}-${i + 1}`,
        name: `${name} of ${suit.charAt(0).toUpperCase() + suit.slice(1)}`,
        arcana: "minor",
        suit,
        symbol,
        keywords: [suit, name.toLowerCase()],
        upright: meaning.up,
        reversed: meaning.rev,
        guidance: meaning.guide,
      });
    }
    for (let j = 0; j < COURT.length; j++) {
      const rank = COURT[j]!;
      const meaning = MINOR_DETAIL[suit][j + 10]!;
      cards.push({
        id: `minor-${suit}-court-${j}`,
        name: `${rank} of ${suit.charAt(0).toUpperCase() + suit.slice(1)}`,
        arcana: "minor",
        suit,
        symbol,
        keywords: [suit, rank.toLowerCase()],
        upright: meaning.up,
        reversed: meaning.rev,
        guidance: meaning.guide,
      });
    }
  }
  return cards;
}

export const FULL_DECK: WorkerTarotCard[] = [...MAJOR, ...buildMinorDeck()];

export function shuffleDeck(deck: WorkerTarotCard[] = FULL_DECK): WorkerTarotCard[] {
  const arr = [...deck];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

export function drawCards(count: number, positions: string[], deck?: WorkerTarotCard[]): WorkerDrawnCard[] {
  const shuffled = shuffleDeck(deck);
  return shuffled.slice(0, count).map((card, i) => ({
    card,
    isReversed: Math.random() < 0.3,
    position: positions[i] ?? `Position ${i + 1}`,
  }));
}

export type TarotIntent = "none" | "concept" | "spread-explanation" | "draw" | "follow-up";

const TAROT_TERMS = /\b(?:tarot|cards?|spread|deck|arcana|reversals?)\b|टैरो|कार्ड|स्प्रेड/iu;
const NEGATED_DRAW = /\b(?:don['’]t|do not|no need to|without|instead of)\s+(?:draw(?:ing)?|pull(?:ing)?|pick(?:ing)?|deal(?:ing)?)\b|(?:mat\s+(?:nikalo|khincho)|(?:nikalo|khincho)\s+mat)|(?:कार्ड न निकाल|मत निकाल)/iu;
const EXPLICIT_DRAW = /(?:^|[.!?]\s*|\band\s+)(?:(?:please|now)\s+|(?:can|could|would|will)\s+you\s+|(?:i['’]d like you to|i want you to)\s+)*(?:draw|pull|pick|deal)\s+(?:(?:me|us)\s+)?(?:\w+[ -]){0,5}(?:cards?|(?:tarot )?spread)\b|\b(?:tarot|cards?)\s+(?:nikal(?:o|iye|na)|khinch(?:o|iye)|draw karo)\b|(?:कार्ड|स्प्रेड)[\p{L}\p{M}\s]{0,35}(?:निकाल(?:ो|ें|िए)|खींच(?:ो|ें|िए))/iu;
// "Can you do a three card reading…", "do another tarot reading", "tarot reading karo": a request for a new spread.
const READING_REQUEST = /\b(?:do|give|make|start|try|lay out)\s+(?:me\s+|us\s+)?(?:(?:a|an|another|one more|new|fresh|quick)\s+)*(?:(?:career|work|job|love|relationship|money|finance|health|daily|weekly|monthly|general|yes[ -]or[ -]no|yes\/no)\s+)?(?:(?:one|single|three|3|ek|teen|celtic cross)[ -]card\s+|tarot\s+|card\s+)reading\b|\b(?:tarot|card)\s+reading\s+(?:karo|kariye|kar do|kar dijiye)\b|टैरो रीडिंग (?:करो|कीजिए|करें|कर दीजिए)/iu;
// "Do a full Celtic Cross spread" draws too; without the draw the model invented its own positions (BUG-020, Z17-08).
// "Give me a decision-making reading", "Do a reading without my birth chart", "Give me a transformation spread",
// "Career reading: should I switch jobs?": without a draw the model invented cards (final QA: Z21-10, Z15-05, Z14-09,
// Z17-09, Z20-09).
const ANY_READING_REQUEST = /\b(?:do|give|make|start|try|lay out|want|need|get)\s+(?:me\s+|us\s+)?(?:(?:a|an|another|one more|new|fresh|quick|full|short)\s+)*(?:[\p{L}-]+\s+){0,2}?(?:reading|spread)\b(?!\s+(?:list|material|explanation|meanings?|positions|layout|guide|of (?:my )?(?:chart|kundali|palm|hand)))|^\s*(?:[\p{L}-]+\s+){0,2}(?:reading|spread)\s*[:–—-]|\b(?:give|get|show|pull|draw)\s+(?:me\s+)?(?:a\s+|my\s+|the\s+|today['’]s\s+)?(?:[\p{L}-]+\s+){0,2}?(?:daily card|card of the day|card for (?:today|the day|this week))\b/iu;
const NAMED_DRAW = /\b(?:draw|pull|deal|do|lay out)\s+(?:me\s+)?(?:a\s+|the\s+)?(?:(?:full|complete|whole|new|fresh|quick)\s+)?(?:celtic cross|decision spread|change spread|relationship spread)\b|(?:सेल्टिक क्रॉस|celtic cross)\s*(?:निकालो|बनाओ|karo)/iu;
// Named decks the draw tool does not hold (BUG-007: "Brazilian Tarot" was missing, so the model improvised a draw).
const OTHER_DECK = String.raw`marseilles?|marselha|thoth|crowley|lenormand|kipper|oracle|angel (?:cards?|deck|oracle)|osho(?: zen)?|egyptian|brazilian|brasileiro|cigano|gypsy (?:cards?|deck|tarot)|visconti(?:[- ]sforza)?|sola[- ]busca|golden dawn|wild unknown|modern witch|light seer'?s?|shadowscapes|starchild|druidcraft|tarot de marselha|baralho cigano`;
export const unsupportedTarotDeck = new RegExp(String.raw`\b(?:${OTHER_DECK})\b|मार्से(?:ई|ल)|ओरेकल|ब्राज़ील|ब्राजील|थोथ`, "iu");
/** The deck the seeker named, as written, for the deck-limit reply. */
export function requestedDeckName(text: string) {
  const match = new RegExp(String.raw`\b(?:the\s+)?((?:${OTHER_DECK})(?:\s+(?:tarot|deck|cards?|oracle))?)\b|(मार्से(?:ई|ल)|ओरेकल|ब्राज़ील|ब्राजील|थोथ)[\p{L}\p{M}\s]{0,12}`, "iu").exec(text.normalize("NFKC"));
  return (match?.[1] ?? match?.[2])?.trim();
}
/** A model reply that presents a card as drawn from another deck. */
export const claimsOtherDeckDraw = (text: string) => new RegExp(String.raw`\b(?:drew|drawn|draw|pulled|pull|picked|used|using)\b[^.!?]{0,60}\b(?:${OTHER_DECK})\b|\b(?:${OTHER_DECK})\b[^.!?]{0,40}\b(?:card (?:is|for you)|maine[^.!?]{0,30}draw|draw kiya|nikala)\b`, "iu").test(text);
const FOLLOW_UP = /\b(?:existing|previous|last|this|that|these|those|second|first|third|middle|earlier|my|our)\s+(?:tarot\s+)?(?:cards?|spread|draw)\b|\b(?:already drew|you drew|we drew|card\s+(?:you drew|number \d)|(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|middle) (?:one|card)|(?:past|present|future|challenge|aim|possible direction) position|what about (?:it|the reversal)|interpret (?:it|them)|read (?:it|them)|(?:pehla|doosra|dusra|teesra) card)\b|(?:पहला|दूसरा|तीसरा|पिछला|इस|उस) कार्ड|(?:पिछला|इस|उस) स्प्रेड/iu;

const IMPLICIT_FOLLOW_UP = /^(?:(?:please )?(?:interpret|explain|read) the spread|what does (?:it|that) mean|tell me more|go deeper|how so|could you expand|aur batao|iska kya matlab|इसका क्या मतलब|और बताइए)/iu;

// Right after a spread, these point back at it (production, 24 Dec): "kya kya hai usme" (what's in it), "jo bhi hai"
// (whatever there is) answering a question, "dekhke batao" (look and tell me), or a life area asked of it
// ("career ke related batao"). Without the spread the model has no cards to discuss and answers generically.
const SPREAD_CONTEXT_FOLLOW_UP = /\b(?:usme|isme|usmein|ismein|us\s+m[ae]in|is\s+m[ae]in|in (?:it|that|this|them)|dekh\s*(?:ke|kar)|look(?:ing)? at (?:it|them|this)|check kar(?:ke|o))\b|उसमें|इसमें|देखकर|देखके|^(?:(?:ok(?:ay)?|theek hai|haan)[,\s]+)?(?:jo\s+bhi(?:\s+(?:hai|ho))?|sab(?:\s*kuch)?|kuch\s+bhi|everything|anything|whatever|all of it|जो\s*भी(?:\s*है)?|सब\s*कुछ)(?:\s+(?:batao|bataiye|please))?[.!?।\s]*$|\b(?:career|carrer|job|naukri|work|business|money|paisa|finance|love|relationships?|rishte?|shaadi|marriage|health|family)\b.{0,40}\b(?:bata(?:o|iye|ao)|kya (?:kehta|kehti|kahta|kahti|hai)|kaisa|kaisi|what (?:does|about)|tell me)\b/iu;
export function classifyTarotIntent(message: string, justDiscussedSpread = false, multilingual = true): TarotIntent {
  const text = message.normalize("NFKC").trim();
  const explaining = /\b(?:how (?:do|does|should|to)|how can i|what (?:is|does)|explain)\b|कैसे|क्या मतलब|kaise|matlab/iu.test(text);
  if (!explaining && !NEGATED_DRAW.test(text) && (EXPLICIT_DRAW.test(text) || NAMED_DRAW.test(text) || READING_REQUEST.test(text) || ANY_READING_REQUEST.test(text))) return "draw";
  if (multilingual && justDiscussedSpread && EXISTING_TAROT_TERMS.test(text)) return "follow-up";
  // "What's one practical next step?", "simple words mein samjhao" right after a draw: about the cards just drawn.
  if (FOLLOW_UP.test(text) || (justDiscussedSpread && (IMPLICIT_FOLLOW_UP.test(text) || SPREAD_CONTEXT_FOLLOW_UP.test(text)
    || readingFollowUp(text)))) return "follow-up";
  if (!TAROT_TERMS.test(text)) return "none";
  return /\bspread\b|स्प्रेड/iu.test(text) ? "spread-explanation" : "concept";
}

export function pickSpread(message: string, consultantId?: string): SpreadKey {
  if (/\b(?:celtic cross|celtic spread)\b|सेल्टिक क्रॉस/iu.test(message)) return "celtic";
  if (/\b(?:decision(?:[- ]making)?|option|trade-off) (?:spread|reading)\b/iu.test(message)) return "decision";
  if (/\b(?:change|transformation) spread\b/iu.test(message)) return "change";
  if (/\brelationship spread\b/iu.test(message)) return "relationship";
  if (/\b(?:three|3|teen)\b|तीन/iu.test(message)) return "three";
  if (/\b(?:one|single|1|ek)\b|एक|\b(?:draw|pull|pick)\s+(?:me\s+)?a\s+(?:tarot\s+)?card\b/iu.test(message)) return "single";
  if (/\b(?:love|relationship|partner|pyar|ishq)\b|रिश्ते|प्यार/iu.test(message)) return "love";
  if (consultantId === "ai-tarot-kavita" || consultantId === "ai-tarot-maria") return "decision";
  if (consultantId === "ai-tarot-maya" || consultantId === "ai-tarot-luna") return "change";
  if (consultantId === "ai-tarot-zara") return "relationship";
  return "single";
}
