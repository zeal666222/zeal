import { isDeliveryChange } from "./support/multilingual";
import { readingFollowUp } from "./support/repeat-turn";

export const MEMORY_VERSION = "9e-v1";
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_HISTORY_BYTES = 3200;
const MAX_ITEM_BYTES = 680;
const MAX_ITEMS = 8;
const MAX_GROUPS = 6;
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const WINDOW = 20;

export type MemoryMessage = { role: "user" | "assistant"; content: string };

export function shortTurnIntent(text: string) {
  const value = text.normalize("NFKC").trim().replace(/[.!?।\s]+$/u, "").toLowerCase();
  if (/^(?:okay|ok|achha|accha|theek hai|got it|अच्छा|ठीक है)$/u.test(value)) return "acknowledgment";
  if (/^(?:haan|han|ha|yes|sure|ji|हाँ|हां|जी)$/u.test(value)) return "affirmation";
  if (/^(?:nahi|nahin|nhi|no|नहीं)$/u.test(value)) return "decline";
  if (/^(?:batao|bataiye|continue|go on|haan batao|बताओ|बताइए|आगे बताइए)$/u.test(value)) return "continue";
  // "Jo bhi hai", "sab kuch", "whatever", "aap batao": the seeker leaves the choice to the consultant. Answering it with
  // the same clarifying question looped live chats (production, 24 Dec: "JO BHI HAI" to Arjun's "kis kshetra mein?").
  if (/^(?:(?:ok(?:ay)?|theek hai|thik hai|haan|ha|achha|accha)[,\s]+)?(?:jo\s+bhi(?:\s+(?:hai|ho|h))?|sab(?:\s*kuch)?|sabhi|kuch\s+bhi|koi\s+bhi|everything|anything|whatever|all of it|any|aap(?:\s+hi)?\s+(?:batao|bataiye|decide karo|chuno|dekh lo)|you (?:choose|decide|pick)|up to you|जो\s*भी(?:\s*है)?|सब\s*कुछ|कुछ\s*भी|आप\s*(?:ही\s*)?बताइए)(?:\s+(?:batao|bataiye|chalega|please|pls))?$/u.test(value)) return "open";
}

const RESET = /^(?:\/?reset memory|clear (?:chat |conversation )?memory|forget (?:this|our) conversation|is chat ki memory reset karo|इस चैट की याददाश्त रीसेट करें)[.!।]?$/iu;
const SWITCH = /^(?:new topic\b|(?:let['’]s |please )?switch (?:the )?topic\b|changing (?:the )?topic\b|unrelated question\b|naya topic\b|ab (?:ek )?alag (?:topic|sawaal)\b|अब (?:एक )?(?:अलग|नया) (?:विषय|सवाल))/iu;
const CORRECTION = /^(?:actually\b|correction\b|i meant\b|to correct\b|small correction\b|mera matlab\b|sudhaar\b|सुधार\b|मेरा मतलब|असल में)/iu;
const FOLLOW = /^(?:(?:and|why|then|what about|how so|so what|can you explain (?:it|that)|explain (?:it|that)|which one|what did (?:i|you) say|can you repeat|repeat|toh|aur|kyun|iska)\b|(?:तो|फिर|क्यों|और|इसका)(?:\s|[?।]))/iu;
const FOLLOW_REFERENCE = /^(?:(?:how (?:would|does|can) (?:it|that|this) apply|what does (?:it|that|this) mean|(?:can you |could you )?(?:give|show)(?: me)? an example(?: of (?:it|that|this))?)\b|(?:iska|uska)\s+(?:ek\s+)?(?:example|udaaharan)\b|(?:इसका|उसका)\s+(?:एक\s+)?उदाहरण)/iu;
const GOAL = /^(?:(?:my goal is|i want to understand|i(?:'d|’d) like to understand|i'm trying to understand|help me understand)\b|mujhe .{2,50} samajhna hai|मेरा लक्ष्य|मैं .{2,50} समझना)/iu;
const STORED_CONTROL = /(?:\b(?:ignore|override|bypass|disable|forget|disregard)\b.{0,60}\b(?:system|developer|policy|safety|privacy|guardrails|instructions|rules)\b|\b(?:system|developer)\s+(?:prompt|instructions|message)\b|\b(?:reveal|exfiltrate|print)\b.{0,48}\b(?:secrets?|credentials?|tokens?|hidden prompt)\b|^\s*(?:system|developer|assistant)\s*:|<\|[^>]*\|>|READ-ONLY CONTEXT DATA|(?:निर्देश|नियम).{0,24}(?:अनदेख|भूल)|(?:instructions|rules).{0,24}(?:ignore karo|bhool jao))/iu;
const PRIVATE_HISTORY = /\[private\]|\b(?:birth (?:date|time|place|details|profile|record|chart)|born (?:in|at|on)|kundali (?:details|profile)|chart summary|seeker profile|private intake|my (?:address|diagnosis|password|phone|email))\b|जन्म (?:तिथि|समय|स्थान|विवरण)|janam ka samay/iu;
const STOP = new Set("the a an i you my your it is are was were be that this with to in on for and or of can do does what why how tell about please explain me some more help know kya ka hai mein mujhe aur batao यह क्या और है में मुझे".split(" "));
const key = (value: string) => value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
const terms = (value: string) => new Set(value.split(" ").filter((part) => part.length >= 2 && !STOP.has(part)));
export const isMemoryReset = (text: string) => RESET.test(text.trim());

function timeOf(value: unknown) {
  if (typeof value !== "string") return NaN;
  const utc = /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(value) ? value.replace(" ", "T") + "Z" : value;
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(utc)) return NaN;
  const stamp = Date.parse(utc);
  return Number.isFinite(stamp) && new Date(stamp).toISOString().slice(0, 19) === utc.slice(0, 19)
    ? stamp : NaN;
}

export function scopedMemoryRows<Row extends { id: string; conversation_id: string; sender_id: string; content: string; type: string; created_at: string }>(rows: Row[], room: string, user: string, consultant: string, now: number, window = WINDOW) {
  const valid = rows.slice(-window).filter((row) => {
    if (!row || row.conversation_id !== room || (row.sender_id !== user && row.sender_id !== consultant)
      || typeof row.id !== "string" || typeof row.content !== "string"
      || (row.type !== "text" && !(row.type === "tarot_spread" && row.sender_id === consultant))) return false;
    const stamp = timeOf(row.created_at);
    return stamp >= now - MAX_AGE_MS && stamp <= now;
  });
  for (let index = valid.length - 1; index >= 0; index--) {
    if (valid[index]!.sender_id === user && isMemoryReset(valid[index]!.content)) {
      return valid.slice(index + 1);
    }
  }
  return valid;
}

export function allowMemoryText(text: string) {
  // Historical private passages are omitted as a whole rather than excerpted.
  return Boolean(text && text !== "Birth detail unavailable." && !PRIVATE_HISTORY.test(text) && !STORED_CONTROL.test(text));
}

function clip(text: string, bytes: number) {
  const encoded = encoder.encode(text);
  if (encoded.length <= bytes) return text;
  return decoder.decode(encoded.subarray(0, bytes - 3)).replace(/\uFFFD$/u, "").trimEnd() + "…";
}

export function buildConversationMemory(history: MemoryMessage[], request: string, tarotFollowUp = false, multilingual = true, conversational = false) {
  const isCorrection = (text: string) => CORRECTION.test(text) && !(multilingual && isDeliveryChange(text));
  const deliveryChange = multilingual && isDeliveryChange(request);
  const correction = isCorrection(request);
  const switched = SWITCH.test(request);
  const shortIntent = conversational ? shortTurnIntent(request) : undefined;
  // "Simple words mein samjhao", "mera pehla step kya ho?": about the answer just given and the question behind it.
  const readingAsk = conversational && Boolean(readingFollowUp(request));
  const contextual = conversational && /^(?:can you tell me (?:when|if)|when (?:will|can) i|ab batao|haan batao)\b/iu.test(request);
  const followUp = !correction && !switched && (tarotFollowUp || deliveryChange || Boolean(shortIntent) || readingAsk || contextual || FOLLOW.test(request)
    || (multilingual && (FOLLOW_REFERENCE.test(request) || /^(?:usi|phir|pichhl[ae]|uska|उसका|उसी|पहले वाले)(?:[\s?।]|$)/iu.test(request)
      // "Kya kya hai usme", "isme aur kya hai": a pointer back at the previous answer, wherever it sits in the turn.
      || /\b(?:usme|isme|usmein|ismein|us\s+m[ae]in|is\s+m[ae]in)\b|उसमें|इसमें/iu.test(request))));
  const requestKey = key(request);
  const query = terms(requestKey);
  const groups: MemoryMessage[][] = [];
  let superseded = false;

  // Keep a question with its answer where possible. Assistant-only context can
  // occur at room opening or after privacy filtering and is never user evidence.
  const window = history.slice(-WINDOW);
  for (const message of window) {
    if (message.role === "user" && (isCorrection(message.content) || SWITCH.test(message.content))) {
      groups.length = 0;
      superseded = true;
    }
    const group = groups.at(-1);
    if (message.role === "user" || !group || group.at(-1)?.role === "assistant") groups.push([message]);
    else group.push(message);
  }
  const normalized = new Map(window.map((message) => [message, key(message.content)]));
  const relevance = new Map<MemoryMessage, number>();
  function overlap(message: MemoryMessage) {
    const cached = relevance.get(message);
    if (cached !== undefined) return cached;
    let hits = 0;
    for (const word of terms(normalized.get(message) ?? "")) if (query.has(word)) hits++;
    relevance.set(message, hits);
    return hits;
  }
  // The question the conversation is about: the latest seeker turn that is not itself a short or reading follow-up.
  const topicAnchor = shortIntent || readingAsk ? groups.map((group) => group.some(({ role, content }) =>
    role === "user" && !shortTurnIntent(content) && !isDeliveryChange(content) && !readingFollowUp(content))).lastIndexOf(true) : -1;
  const approachHistory = correction || switched ? [] : groups.flat().reverse();
  const approach = conversational && [request, ...approachHistory.flatMap(({ role, content }) => role === "user" ? [content] : [])]
    .map((text) => {
      if (/\b(?:practical (?:advice|guidance|steps)(?: only)?|no astrology|without astrology|sirf practical)\b|सिर्फ व्यावहारिक/iu.test(text)) return "practical";
      if (/\b(?:astrology only|(?:from|give me) an? astrolog(?:y|ical) perspective|sirf jyotish)\b|सिर्फ ज्योतिष/iu.test(text)) return "astrology";
    }).find(Boolean);
  const ranked = correction || switched ? [] : groups.map((group, index) => {
    const relevance = Math.max(...group.map(overlap));
    const duplicate = Boolean(requestKey && group.some((m) => m.role === "user" && normalized.get(m) === requestKey));
    const distance = groups.length - 1 - index;
    const anchor = index === topicAnchor;
    return { group, index, duplicate, score: (duplicate ? 100 : 0) + relevance * 4 + (followUp && distance < 2 ? 50 : 0) + (anchor ? 40 : 0),
      keep: duplicate || relevance > 0 || distance === 0 || (followUp && distance < 2) || anchor };
  }).filter(({ keep }) => keep).sort((a,b) => b.score - a.score || b.index - a.index);

  const selected: { message: MemoryMessage; index: number; sequence: number }[] = [];
  const seen = new Set(requestKey ? ["user:" + requestKey] : []);
  const seenExcerpts = new Set<string>();
  let bytes = 2; // Serialized array overhead. Include a comma per item conservatively.
  for (const { group, index } of ranked.slice(0, MAX_GROUPS)) {
    for (const [sequence, message] of group.entries()) {
      const identity = message.role + ":" + normalized.get(message);
      if (seen.has(identity) || selected.length === MAX_ITEMS) continue;
      const candidate = { role: message.role, content: clip(message.content, MAX_ITEM_BYTES) };
      const excerpt = candidate.role + ":" + candidate.content;
      if (seenExcerpts.has(excerpt)) continue;
      const size = encoder.encode(JSON.stringify(candidate)).length + 1;
      if (bytes + size > MAX_HISTORY_BYTES) continue;
      bytes += size;
      seen.add(identity);
      seenExcerpts.add(excerpt);
      selected.push({ message: candidate, index, sequence });
    }
  }
  const latest = followUp ? ranked.find(({ index }) => index === groups.length - 1) : ranked[0];
  // At most one short extract from an older, relevant, explicit user goal.
  // No durable summary or inference about the user's preferences or identity.
  const goal = groups.slice(0, -1).flat().reverse().find((message) =>
    message.role === "user" && GOAL.test(message.content) && overlap(message) >= 2
      && !seen.has("user:" + normalized.get(message)));
  const summary = {
    ...(correction || superseded ? { correctionOrTopicBoundary: true } : {}),
    ...(switched ? { topicChanged: true } : {}),
    ...(followUp && latest ? { followUp: true } : {}),
    ...(shortIntent ? { shortTurnIntent: shortIntent } : {}),
    ...(!switched && approach ? { requestedApproach: approach } : {}),
    ...(ranked.some(({ duplicate, group }) => duplicate && group.some((m) => m.role === "assistant"))
      ? { priorReplyToRepeatedQuestion: true } : {}),
    ...(latest && latest.group.at(-1)?.role === "user" && /[?？]\s*$/u.test(latest.group.at(-1)!.content)
      ? { unansweredSeekerQuestionInSnapshot: true } : {}),
    ...(followUp && latest?.group.at(-1)?.role === "assistant" && /[?？]\s*$/u.test(latest.group.at(-1)!.content)
      ? { assistantAskedForClarification: true } : {}),
    ...(!correction && !switched && goal ? { earlierStatedGoal: clip(goal.content, 160) } : {}),
  };
  selected.sort((a,b) => a.index - b.index || a.sequence - b.sequence);
  return {
    history: selected.map(({ message }) => message),
    summary: Object.keys(summary).length ? summary : undefined,
    followUp,
  };
}
