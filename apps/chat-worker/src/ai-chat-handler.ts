import type { Env } from "./env";
import { allowMemoryText, buildConversationMemory, isMemoryReset, scopedMemoryRows } from "./conversation-memory";
import { chartReplyRecord, exerciseReplyRecord, isProvenanceRecord, numerologyReplyRecord, PROVENANCE_NOTE, replaysPrivateReply } from "./conversation-provenance";
import type { PersonaContext } from "./persona-loader";
import { buildSuggestions, type Suggestion } from "./support/suggestions";
import { nativeOpenerText, resolveWorldLanguage } from "./support/world-languages";
import { detectBirthData, extractBirthFields } from "./support/birth-data-detector";
import { retrieveKnowledge } from "./knowledge/rag";
import { retrieveDomainKnowledge } from "./knowledge/retrieve";
import { claimsNewDraw, contradictsPractice, isPersonalChartRequest, isSoulUrgePractice, isSoulUrgeReply, soulUrgePractice, soulUrgeReply, SOUL_URGE_COMMAND, isPracticeCalculation, assertsPersonalPlacement, isUnverifiedPersonalClaim, modelCalculationEvidence, unverifiedNumerologyArithmetic, practiceCalculation, practiceReply } from "./domain/chat-calculation";
import { record as recordAiMetric } from "./ai-metrics";
import { insertMessage, isoOf, readMessages, requireParticipant, sqliteNow, touchConversation } from "./conversation-store";
import { orchestrateBirthDisclosure, buildOpenerChartEvent, buildProfileUpdate } from "./kundali/orchestrator";
import { buildTarotSSEEvent, drawTarot, restoreTarot, stripTarotMetadata, tarotFacts } from "./tarot/orchestrator";
import { claimsOtherDeckDraw, classifyTarotIntent, requestedDeckName, unsupportedTarotDeck } from "./tarot/tarot-deck";
import { feminineSelfSpeech, personaBoundaryReply, personaLanguageGuidance } from "./support/persona-grammar";
import { withoutInternalContext } from "./support/internal-context";
import { frameTraditionClaims } from "./support/tradition-framing";
import { correctTraditionFacts } from "./support/fact-corrections";
import { repairCapabilityDenials } from "./support/capability-denials";
import { roomMedicalReply } from "./support/medical-boundary";
import { roomIdentityReply } from "./support/identity-reply";
import { withoutReintroduction } from "./support/reintroduction";
import { repairTarotFidelity } from "./tarot/draw-fidelity";
import { PROFILE_REQUEST, PROFILE_REPLY, profileRequest, profileReply, renderProfileReply, isLegacyProfileReply, type ProfileReply } from "./kundali/profile-reply";
import { attachmentInput, isLocalConsultantInput, isLocalConsultantReply, localConsultantReply,
  chaldeanRoom, localConsultantRequest, localNumerology, numerologyCalculatorPointer, numerologyNeedsProfile, omitAttachmentLinks } from "./domain/private-consultant-tools";
import { chartConsultationMode, chartNarrationEnabled, chartNarrationPrompt, prepareChartNarration, validateChartNarration } from "./kundali/chart-narration";
import { type ChartContext, neutralSeeker, pruneChartReply, withOutcomeLimit } from "./support/consultation-context";
import { INPUT_TARGET_BYTES, LANGUAGE, PersonaEngine } from "./persona-engine";
import { withStructuralSafety } from "./domain/structural-safety";
import { boundaryReply, hasUnsafeMedicalClaim, hasUnsupportedAstrologyClaim, requestBoundary, screenReply } from "./moderation";
import { resolveChatPreferences } from "./support/language";
import { resolveCommunication } from "./support/multilingual";
import { keepRomanScript } from "./support/script-consistency";
import { minimizeChatText, redactBirthData } from "./chat-privacy";
import { AIUnavailableError } from "./ai-engine";
import { LocalMockError } from "../../../packages/local-ai/mock";
import { publishToRoom } from "./realtime";
import { awaitingBirthDetails, birthIntakeReply, offersBirthDetails, partialBirthDetails, privateOnly, unknownBirthField } from "./support/astrology-intake";
import { buildPrivateKundali } from "./kundali/private-chart";
import { WESTERN_CHART_VERSION, hasDualTraditionChart, isWesternChart, traditionsOf, type ChartTradition } from "./kundali/chart-tradition";
import { plainConsultation, technicalRequest } from "./kundali/plain-speech";
import { GREETING_TURN_NOTE, greetingReply, isGreetingOnly } from "./support/greeting-reply";
import { quietConsultation, renderLocalTools, renderTraditionComparison, traditionComparisonUnavailable, TRADITION_NOTES, VARGA_NOTES } from "./kundali/local-tool-reply";
import { explicitNumerologyInput, hasExplicitInput } from "./domain/numerology-input";
import { numerologyMethodQuestion, numerologyMethodReply } from "./domain/numerology-method";
import { invitesThirdPartyChart } from "./kundali/third-party-invite";
import { answeredWithResult, asksForChart, isConsultationReading, isFollowUpReply, isRepeatReply, readingFollowUp, repeatedQuestion, repeatReply, REPEAT_NOTE, followUpNote, numberFollowUpReply, simplerChartReply, stepChartReply } from "./support/repeat-turn";
import { crisisCheckIn, isOpenFollowUp, withCrisisReminder } from "./crisis-follow-up";
import { aboutOtherPerson, chartReadable, conceptQuestion, isChartContinuation, namesOnlyTopic, unsupportedTechnique } from "./kundali/interpretation-intent";
import { asksIntroduction, introductionWithRequest, chartConsentDecision, chartConsentReply, declinesChart, declinesDetails, divisionScope, hasRenderArtifact, thirdPartyBirthSubject, thirdPartyRefusal, valueFreeReference } from "./kundali/turn-intent";
import {
  chartInterpretationUnavailable, chartReadingPointer, westernChartUnavailable, isPrivateChartReply, chartHeader, offlineChartInterpretationEnabled,
  prepareChartInterpretation, privateChartRevision, projectVerifiedChart, renderChartSelection, topicFocus, validateChartSelection,
} from "./kundali/private-interpretation";
import { birthplaceLookupDecision, birthplaceLookupReply, canUsePrivateChart, classifyPrivateIntake, geocodingQuery, hasIntakeConflict, hasPrivateChartTool, hasVedicCalculator, hasWesternPrivateChartTool, isBirthplaceLookupReply, missingBirthFields, privateToolkitEnabled,
  privateIntakeReply, privateKundaliEnabled, profileOnlyReply, resolveIntakePlace, resolveIntakePlaceWithGeocoder, roomKundaliIntake, sharedAstrologyProfile,
  birthplaceChoiceReply, birthplaceResolvedPrefix, chartMethodNote, roomChartConsentState, markRoomRefusalGlobal, intakeNudgeReply, acceptsKpChartOffer, correctionSavedNote, savedDetailsQuestion, isKpCalculation, isKpPersonalRequest, kpCalculationLimit, kpReadingNote, KP_OFFER_REQUEST, splitSavedDetails, placeConfirmed, type PlaceOption, type RecallField } from "./kundali/private-intake";
import { lookupGeoNamesPlace } from "./kundali/geonames";
import { birthProfileMatches, profileRevision, readConsultantConsent, readSeekerProfile, saveSeekerProfile, writeConsultantConsent, type SeekerPatch, type SeekerProfileRow } from "./seeker-profile";
import { afterProfileWrite } from "./profile-sync";
import { asksForGraphSources, graphLocale, graphSourcesReply, withoutGraphGuidance, hasCrossTraditionAdvice, hasUnreviewedAttribution, hasUnsupportedGraphClaim,
  retrieveConsultantGraph } from "./knowledge/consultant-graph";
import { ensureChart } from "./kundali/service";
import { ChatTurnConflict, completeChatTurn, insertTurnUser, type ChatTurn } from "./chat-turn";
import type { CallAIOptions as EngineCallOptions, EngineEventHandler } from "./ai-engine/types";
import { estimateTokens } from "./ai-engine/token-bucket";

export interface AIMessage {
  role: "system" | "user" | "assistant";
  content: string;
  cache_control?: { type: "ephemeral" };
}

export interface CallAIResult {
  response: Response;
  provider: string;
  attempts: Array<{ provider: string; reason: string }>;
}

export type CallAIFn = (opts: {
  messages: AIMessage[];
  stream?: boolean;
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  onEvent?: EngineEventHandler;
  authorizeAttempt?: EngineCallOptions["authorizeAttempt"];
  offlineMockContent?: string;
}) => Promise<CallAIResult>;

export interface ChatHandlerParams {
  env: Env;
  conversationId: string;
  userId: string;
  content: string;
  persona: PersonaContext;
  callAI: CallAIFn;
  temperature?: number;
  maxTokens?: number;
  contextLimit?: number;
  privateValues?: readonly (string | null | undefined)[];
  privateProfile?: SeekerProfileRow | null;
  /** Reads the saved profile. Called only once the room's chart consent allows it, so a refused room never reads it. */
  readProfile?: () => Promise<SeekerProfileRow | null>;
  profileUnavailable?: boolean;
  loadProfile?: () => Promise<SeekerProfileRow | null>;
  repairChartProfile?: (profile: SeekerProfileRow) => Promise<SeekerProfileRow>;
  waitUntil?: (job: Promise<unknown>) => void;
  /** First assistant message, without a synthetic user turn in storage. */
  opener?: boolean;
  turn?: ChatTurn;
  requestStarted?: number;
  /** The room chart-consent version the client last saw; a grant made without seeing a later withdrawal is stale. */
  consentVersion?: number;
}

export interface ChatHandlerResult {
  stream: ReadableStream<Uint8Array>;
  userMessageId: string;
  finished: Promise<void>;
}

const MAX_MESSAGE_LENGTH = 4000;
const DELIVERY_CHANGE = /^\s*(?:please\s+|pls\s+|can you\s+|could you\s+)?(?:explain|say|tell|write|repeat|put)\s+(?:(?:it|that|this|me)\s+)?(?:again\s+)?(?:in|using)\s+(?:(?:simple|plain|easy|basic|short)\s+)?(?:hinglish|hindi|english|roman(?:\s+script)?|simple words|plain words|easy words)\b[^?]{0,40}[.!]?\s*$|^\s*(?:simple\s+)?(?:hinglish|hindi)\s+(?:mein|me)\s+(?:samjhao|batao|bolo)\s*[.!]?\s*$|^\s*(?:सरल\s+)?हिंदी\s+में\s+(?:समझाइए|समझाओ|बताइए|बताओ)\s*[।.!]?\s*$/iu;
const NAME_CHANGE = /\b(?:chang(?:e|ing)|correct(?:ing)?|alter(?:ing)?|modify(?:ing)?|add(?:ing)? (?:a |an )?(?:letter|extra))\b[^.?!]{0,30}\bname\b|\bname\s+(?:change|correction|spelling)\b|\bnaam\s+(?:badal|change)|नाम\s+(?:बदल|परिवर्तन)/iu;
const PREVIOUS_ANSWER = /\b(?:your|the|that)\s+(?:previous|last|earlier)\s+(?:answer|reply|response|message|explanation)\b|\bwhat you (?:just )?(?:said|told me|explained)\b|\b(?:pichhl[aei]|pichle)\s+(?:jawab|jawaab|answer|reply)\b|पिछल[ाे] जवाब/iu;
const DEFAULT_CONTEXT_LIMIT = 20;
const PILOT_REFERENCE_DOMAINS: Record<string, string> = { ASTROLOGER: "astrology", TAROT: "tarot", NUMEROLOGIST: "numerology" };
type ReplyGuard = "empty" | "screen" | "medical" | "kp" | "graph-attribution" | "graph-claim" | "graph-cross-tradition" | "third-party-invite" | "tarot-claim" | "tarot-fidelity" | "personal-claim"
  | "numerology-arithmetic" | "practice";
// Guards whose finding lives in particular sentences: an unsupported prediction, an unreviewed attribution, a personal
// chart claim. Platform screens, medical claims, KP, draw fidelity and arithmetic always replace the whole reply.
const PRUNABLE_GUARDS: ReadonlySet<ReplyGuard> = new Set(["graph-attribution", "graph-claim", "graph-cross-tradition", "third-party-invite", "tarot-claim", "personal-claim"]);
/** The reply without the sentences `drop` flags, when enough of it remains to stand as an answer (two or more sentences). */
// A sentence that opens by pointing back at the one before it ("Jaise ki 10va bhav…", "Isliye…", "For example…") cannot
// stand once that sentence is removed (live, 24 Dec: a repaired reply opened with "Jaise ki"). It is removed with it.
const DEPENDENT_OPENER = /^\s*(?:[*_"“'‘(-]\s*)*(?:jaise(?:\s+ki)?|jaisa\s+ki|udaharan\s+ke\s+liye|maslan|misaal\s+ke\s+taur\s+par|isliye|isi\s*liye|is\s*wajah\s+se|is\s+karan|iske\s+(?:alawa|alaava|alava|saath)|saath\s+hi|isse|isase|isi\s+tarah|aisa\s+hi|for\s+example|for\s+instance|e\.g\.|such\s+as|therefore|thus|hence|also|additionally|moreover|furthermore|in\s+addition|as\s+a\s+result|this\s+means|that\s+means|that\s+is\s+why|this\s+is\s+why)(?![\p{L}\p{M}])|^\s*(?:जैसे|उदाहरण\s+के\s+लिए|इसलिए|इसी\s+लिए|इसके\s+अलावा|साथ\s+ही|इससे|इसी\s+तरह)/iu;
export function withoutSentences(text: string, drop: (sentence: string) => boolean) {
  let removed = 0, kept = 0, previousRemoved = false;
  const lines = text.split("\n").map((line) => {
    const sentences = line.split(/(?<=[.!?।])\s+/u).filter((sentence) => sentence.trim());
    const keep = sentences.filter((sentence) => {
      if (drop(sentence) || (previousRemoved && DEPENDENT_OPENER.test(sentence))) { removed++; previousRemoved = true; return false; }
      kept++;
      previousRemoved = false;
      return true;
    });
    return sentences.length && !keep.length ? null : keep.join(" ");
  }).filter((line): line is string => line !== null);
  const result = lines.join("\n").replace(/\n{3,}/gu, "\n\n").trim();
  return kept >= 2 && result.length >= 80 ? { text: result, removed } : { text, removed: 0 };
}
const LOCAL_CRISIS_REPLIES = (["en", "hi", "hinglish", "roman-hi"] as const).map((locale) => boundaryReply("crisis", locale));
const LOCAL_RESET_REPLIES = (["en", "hi", "hinglish", "roman-hi"] as const).map((locale) => boundaryReply("memoryReset", locale));

const MAX_CANDIDATE_CHARS = 12_000;
const MAX_PROVIDER_BYTES = 256_000;
const RESPONSE_DEADLINE_MS = 45_000;

function abortable<T>(pending: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) {
    void pending.catch(() => {});
    return Promise.reject(signal.reason);
  }
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    void pending.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

async function readCandidate(response: Response, signal: AbortSignal, onContent: () => void) {
  if (!response.body || !response.ok) throw new Error("Missing provider response");
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false });
  let bytes = 0;
  let remainder = "";
  let candidate = "";
  let complete = false;
  let refused = false;
  try {
    while (true) {
      signal.throwIfAborted();
      const { value, done } = await abortable(reader.read(), signal);
      bytes += value?.byteLength ?? 0;
      if (bytes > MAX_PROVIDER_BYTES) throw new Error("Provider response exceeds byte limit");
      remainder += done ? decoder.decode() + "\n" : decoder.decode(value, { stream: true });
      const lines = remainder.split("\n");
      remainder = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (payload === "[DONE]") {
          complete = true;
          break;
        }
        const parsed = JSON.parse(payload) as {
          response?: string | number;
          error?: unknown;
          choices?: Array<{ delta?: { content?: string | number; refusal?: string }; finish_reason?: string }>;
        };
        if (parsed.error) throw new Error("Provider stream reported an error");
        const choice = parsed.choices?.[0];
        const refusal = choice?.delta?.refusal;
        if (choice?.finish_reason === "content_filter") return { candidate: "", refused: true };
        // Workers AI can stream a number-only token as a JSON number; keep it, or digits vanish.
        const raw = refusal || choice?.delta?.content || parsed.response;
        const content = typeof raw === "number" && Number.isFinite(raw) ? String(raw) : raw;
        if (typeof content === "string" && content) {
          onContent();
          candidate += content;
          if (candidate.length > MAX_CANDIDATE_CHARS) throw new Error("Candidate exceeds size limit");
        }
        if (choice?.finish_reason === "refusal" || refusal) refused = true;
        if (choice?.finish_reason === "length") throw new Error("Incomplete candidate");
        if (choice?.finish_reason === "stop" || choice?.finish_reason === "refusal") complete = true;
      }
      if (complete || done) break;
    }
    if (!complete) throw new Error("Provider stream ended before completion");
    return { candidate: candidate.trim(), refused };
  } finally {
    void reader.cancel().catch(() => {});
  }
}

// A model reply that claims to have calculated KP/Nadi results, or states a personal sub-lord or cusp.
// Parashari statements ("I can calculate your D1 chart, including your Moon sign") are not KP claims.
const KP_CLAIM = /\bi (?:can|will|have|just) (?:calculate|calculated|compute|computed|verify|verified|work(?:ed)? out)\b[^.!?]{0,48}\b(?:kp|krishnamurti|sub[- ]?lords?|cusps?|nadi|significators?|ruling planets?)\b|\b(?:your|aapk[aie]|tumhar[aie])\b[^.!?]{0,24}\b(?:sub[- ]?lords?|kp cusps?|cusps?|significators?)\b[^.!?]{0,24}\b(?:mars|venus|saturn|mercury|jupiter|moon|sun|rahu|ketu|mangal|shukra|shani|budh|guru|chandra|surya)\b/iu;

function lastConsultantMessage<T extends { sender_id: string; type: string }>(rows: T[], id: string, type?: string) {
  for (let index = rows.length - 1; index >= 0; index--) {
    const row = rows[index];
    if (row?.sender_id === id && (type === undefined || row.type === type)) return row;
  }
}

function normalizedReply(value: string): string {
  return value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

const SAVED_CONCERN = /^(?:(?:save|remember)\s+my (?:primary )?concern|meri (?:mukhya )?chinta save karo|मेरी (?:मुख्य )?चिंता सहेजें)/iu;
function providerPrivateTurn(content: string, category: string) {
  const text = content.trim();
  return Boolean(resolveIntakePlace(text) || SAVED_CONCERN.test(text)
    || (extractBirthFields(text)?.placeName && /\b(?:born|birth|paida|janam)\b|जन्म|पैदा/iu.test(text))
    || localConsultantRequest(category, text)?.kind === "numerology");
}

export async function handleAIChat(params: ChatHandlerParams): Promise<ChatHandlerResult> {
  const {
    env,
    conversationId,
    userId,
    content,
    persona,
    callAI,
    temperature = 0.75,
    maxTokens = 1200,
    contextLimit = DEFAULT_CONTEXT_LIMIT,
    loadProfile,
    repairChartProfile,
    waitUntil,
    opener = false,
    turn,
    requestStarted = performance.now(),
  } = params;
  let { privateValues = [], privateProfile, profileUnavailable } = params;

  const originalText = opener ? "" : content.trim();
  const inputText = omitAttachmentLinks(originalText);
  const trimmed = inputText || originalText;
  const hideAttachment = inputText !== originalText || attachmentInput.test(trimmed);
  if (!opener && !trimmed) throw new Error("Empty message");
  if (!opener && originalText.length > MAX_MESSAGE_LENGTH) throw new Error(`Message exceeds ${MAX_MESSAGE_LENGTH} characters`);
  // Membership gate — D1 alone decides who is in the room. The room id comes
  // from the caller, so this is the only thing separating one seeker's
  // transcript from another's.
  const isMember = await requireParticipant(env, conversationId, userId);
  if (!isMember) throw new Error("Not a participant in this conversation");

  // Room consent (BUG-001): an explicit refusal stops this room from reading the saved birth profile or calculating a
  // chart, for this and every later turn, until the seeker grants it again here. It is decided before any routing
  // below, so no saved-profile path (intake, recall, follow-up, opener, chart panel) can run on a refused room.
  const consentChange = !opener && persona.category === "ASTROLOGER" ? chartConsentDecision(trimmed) : undefined;
  const consentState = persona.category === "ASTROLOGER"
    ? await roomChartConsentState(env, conversationId, userId, consentChange?.decision ?? "get", params.consentVersion,
      consentChange?.confirm === true)
    : { refused: false, saved: true, version: 0, applied: true };
  const consentRefused = consentState.refused;
  // A consent change the room could not record is answered locally and says so; the turn goes no further.
  const consentUnsaved = Boolean(consentChange) && !consentState.saved;
  // A grant the room did not apply (stale, or not yet confirmed) is answered locally too; the room stays refused.
  const consentHeld = consentChange?.decision === "grant" && consentState.saved && !consentState.applied;
  // Consent belongs to the seeker's profile, not to one room (28 Dec 2026): an explicit grant or withdrawal that this
  // room applied is saved as the profile's consultant_consent, the same field the one-time Allow card and the private
  // form set, so every astrology room follows it and a consented seeker is not asked again in a new chat. Signing in
  // never sets it. Only the consent value is written: no profile value is read, so a refused room stays unread.
  // A refusal is saved for every room only when it withdraws consent or permission itself ("I withdraw my consent",
  // "meri sahmati nahi hai"); "don't use my chart" asks this consultant, so it stays with this room as before.
  const profileLevel = consentChange?.decision === "grant"
    || /\b(?:consent|permission|authori[sz]ation|approval|sahmati|sehmati|anumati|ijazat|izazat)\b|सहमति|अनुमति|इजाज़त|इजाजत/iu.test(trimmed);
  const profileConsentWritten = persona.category === "ASTROLOGER" && consentChange && profileLevel && consentState.saved && consentState.applied
    ? await writeConsultantConsent(env, userId, consentChange.decision === "grant" ? 1 : 0).catch(() => false) : false;
  // Once the profile holds the withdrawal, this room's refusal is marked as profile-wide: a later explicit grant in any
  // astrology room (or the Allow card) then clears it here too. A room-only refusal is never marked.
  if (profileConsentWritten && consentChange?.decision === "refuse") await markRoomRefusalGlobal(env, conversationId, userId, consentState.version);
  if (consentRefused) privateProfile = undefined;
  // The saved profile is read only now, after consent: a refused room never reads it, not even to redact text.
  else if (params.readProfile) {
    privateProfile = await params.readProfile();
    privateValues = [...privateValues, privateProfile?.name, privateProfile?.dob, privateProfile?.tob, privateProfile?.pob,
      privateProfile?.concern, privateProfile?.chart_summary, privateProfile?.latitude?.toString(),
      privateProfile?.longitude?.toString(), privateProfile?.timezone];
  }
  // Provenance for provider history in a refused room: a consultant reply written before the refusal may hold text
  // derived from the saved profile, so none of those replies is sent; replies written since were made without it.
  // A refusal whose time is unknown keeps every earlier consultant reply out. Stored stamps are whole seconds (rounded
  // down), so only a stamp strictly later than the refusal proves the reply came after it; a tie stays out.
  const writtenBeforeRefusal = (stamp: string) => consentRefused
    && !(consentState.refusedAt !== undefined && Date.parse(isoOf(stamp)) > consentState.refusedAt);

  // One message can carry several compatible requests. A question about the seeker's own saved details is answered
  // locally (detailsLead) and the rest of the message is routed on its own, so neither part is dropped.
  const suppressDetails = declinesDetails(trimmed);
  const otherPersonRequest = !opener && thirdPartyBirthSubject(trimmed);
  const detailsSplit = !opener && !suppressDetails && !otherPersonRequest && !consentRefused ? splitSavedDetails(trimmed) : undefined;
  const routed = detailsSplit?.rest ?? trimmed;
  // Turn-only instructions: they shape this reply and never change consent, the saved profile or the room state.
  const chartDeclined = !opener && (consentRefused || declinesChart(routed));
  const { excluded: declinedDivisions, only } = divisionScope(routed);
  const excludedDivisions = [1, 2, 3, 7, 9, 10, 12].filter((division) =>
    declinedDivisions.has("d" + division) || !!only && "d" + division !== only);
  const hideChartSnapshot = excludedDivisions.includes(1);
  const introduction = !opener && asksIntroduction(routed);

  // Prior context from D1
  const legacyDomain = env.AI_CHAT_DOMAIN_VERSION === "9e-baseline";
  const multilingual = !legacyDomain && env.AI_CHAT_COMMUNICATION_VERSION !== "9f-baseline";
  const legacyMemory = env.AI_CHAT_MEMORY_VERSION === "9d1-baseline";
  const rows = (await readMessages(env, conversationId, contextLimit))
    .filter(({ id }) => id !== turn?.userMessageId);
  const safeRows = rows.map((row) => {
    if (row.type === PROFILE_REQUEST) return { ...row, type: "text",
      content: row.sender_id === userId ? profileRequest(row.content)?.providerText ?? "" : "" };
    if (row.type !== PROFILE_REPLY) return row;
    const reply = row.sender_id === persona.userId ? profileReply(row.content) : undefined;
    return { ...row, type: "text", content: reply?.chartFirst ? "**Your chart**\n" : reply?.providerText ?? "" };
  });
  const priorMessages = legacyMemory ? safeRows : scopedMemoryRows(safeRows, conversationId, userId, persona.userId, Date.now());
  const isAstrologer = persona.category === "ASTROLOGER";
  const seekerTurns = priorMessages.filter(({ sender_id }) => sender_id === userId);
  const previousSeeker = seekerTurns.at(-1)?.content;
  // "Who are you? Also, guide my career": the introduction is answered with the rest, not replaced by the fixed reply.
  const rawBoundary = requestBoundary(trimmed, previousSeeker, multilingual);
  const detectedBoundary = rawBoundary === "identity" && introductionWithRequest(routed) ? undefined : rawBoundary;
  // The brief repeat line is transparent: the follow-up continues the answer it pointed to.
  const previousAssistant = priorMessages.filter(({ sender_id }) => sender_id === persona.userId)
    .reverse().find(({ content }) => !isRepeatReply(content) && !isFollowUpReply(content)) ?? lastConsultantMessage(priorMessages, persona.userId);
  // The same question asked again, after an answer the app gave locally (a chart reading, a numerology result):
  // one brief line that points to the answer above, not the reading again (offline audit, 26 Dec 2026).
  const repeatedAnswer = !opener && !detectedBoundary && !isMemoryReset(trimmed)
    ? repeatedQuestion(priorMessages, userId, persona.userId, trimmed) : undefined;
  // A chart reading counts only while it is still the current chart (checked below, once the room's chart state is read);
  // an explicit chart request ("read my kundli", "compare my charts") rebuilds the chart and its panel as before.
  const repeatCandidate = Boolean(repeatedAnswer && !consentRefused && answeredWithResult(repeatedAnswer) && !asksForChart(trimmed));
  const localRequest = !repeatCandidate && !opener && !detectedBoundary && !isMemoryReset(trimmed)
    ? localConsultantRequest(persona.category, routed, previousSeeker, previousAssistant?.content) : undefined;

  const soulCommand = !legacyDomain && isSoulUrgePractice(trimmed);
  const birthRedaction = redactBirthData(trimmed);
  const priya = privateKundaliEnabled(env, persona.id);
  const sharedProfile = sharedAstrologyProfile(env, persona.category);
  const chartTool = hasPrivateChartTool(env, persona.id, persona.category);
  const isWestern = hasWesternPrivateChartTool(env, persona.id);
  const dualTradition = hasDualTraditionChart(persona.id) && privateToolkitEnabled(env);
  const privateKundali = priya || sharedProfile;
  const phase3 = env.AI_CHAT_SHARED_PROFILE === "v1";
  let intakeState = privateKundali && !opener ? await roomKundaliIntake(env, conversationId, userId) : null;
  if (consentRefused && intakeState) intakeState = await roomKundaliIntake(env, conversationId, userId, null);
  const chartReading = Boolean(repeatedAnswer && isConsultationReading(repeatedAnswer));
  const localRepeat = repeatCandidate && (!chartReading || intakeState?.mode === "ready"
    && (intakeState.revision === undefined || !privateProfile || intakeState.revision === profileRevision(privateProfile)));
  // "Simple words mein samjhao" right after a chart reading (not a money reading, which has its own first-step answer):
  // that reading's own first sentence and step, restated plainly, instead of the model, which cannot see the chart.
  // Only the latest consultant reply, and only a consultation reading: a raw chart tool block goes to the model as before.
  const latestReply = previousAssistant?.content;
  // A structured reading (its own bold heading under the chart header, e.g. a D10 field reading) is not restated here.
  const lastChartReply = latestReply && isConsultationReading(latestReply) && !/^\*\*[^\n]+\*\*\n\*\*/u.test(latestReply)
    ? latestReply : undefined;
  // "Mera pehla step kya ho?" / "is reading ke hisaab se kya karun?": the step that reading gave, tied to its main point.
  const followUpKind = readingFollowUp(trimmed);
  const simplerChart = !localRepeat && !opener && !detectedBoundary && !consentRefused && isAstrologer && intakeState?.mode === "ready"
    && Boolean(lastChartReply) && Boolean(followUpKind) && namesOnlyTopic(trimmed, intakeState?.interpretation?.topic)
    && !(intakeState?.interpretation?.money || intakeState?.interpretation?.topic === "wealth")
    // After a covered-topics reply its details are explained by the interpretation route (explainCovered), not restated.
    && !intakeState?.interpretation?.alreadyCovered
    && Boolean(followUpKind === "simple" || stepChartReply(lastChartReply!, "en"));
  // The same follow-ups after a numerology result, answered from that result (its values never reach the model).
  const numberFollowUp = !localRepeat && !opener && !detectedBoundary && persona.category === "NUMEROLOGIST" && Boolean(followUpKind)
    && Boolean(previousAssistant && numberFollowUpReply(previousAssistant.content, followUpKind!, "en"));
  // "Hi" in an astrology room is answered as a greeting, never with a reading or the previous topic (Priya live, 28 Dec 2026).
  const greetingTurn = isAstrologer && !opener && !detectedBoundary && !localRepeat && isGreetingOnly(trimmed, persona.name);
  const briefTurn = localRepeat || simplerChart || numberFollowUp || greetingTurn;
  const pendingLookup = intakeState?.placeLookup;
  const lookupDecision = privateKundali && !opener ? birthplaceLookupDecision(trimmed, Boolean(pendingLookup)) : undefined;
  // The room keeps what was asked (value-free intent) across a profile edit or correction; every reply rebuilds
  // the chart from the latest saved profile, so a follow-up ("aur weaknesses?") answers from the new chart.
  // "Jo bhi hai", "usme", "aur batao" continue the latest exchange. After a crisis reply, or a turn about someone else,
  // that exchange is not the seeker's own reading, so it is never continued as one.
  // The last three exchanges count: "jo bhi hai" then "aur batao" after a crisis reply are still about the crisis.
  const crisisRecent = seekerTurns.slice(-3).some(({ content }) => requestBoundary(content, undefined, multilingual) === "crisis")
    || priorMessages.filter(({ sender_id }) => sender_id === persona.userId).slice(-3)
      .some(({ content }) => LOCAL_CRISIS_REPLIES.includes(content));
  // The open follow-up right after a crisis reply gets a fixed check-in, not the model; later turns in the crisis
  // window go to the model with the safety note, and a reply that names no way to get help gains one line that does.
  const lastReply = lastConsultantMessage(priorMessages, persona.userId)?.content;
  const crisisFollowUp = crisisRecent && !detectedBoundary && Boolean(lastReply && LOCAL_CRISIS_REPLIES.includes(lastReply))
    && isOpenFollowUp(trimmed);
  // The turn asks about someone else and goes to the model (the explicit chart or details request is refused locally).
  // Only astrology and numerology rooms use birth details or charts.
  const otherSubject = (persona.category === "ASTROLOGER" || persona.category === "NUMEROLOGIST") && aboutOtherPerson(trimmed);
  const exchangeAway = crisisRecent || seekerTurns.slice(-3).some(({ content }) => aboutOtherPerson(content));
  const currentChartContext = intakeState?.mode === "ready" && (exchangeAway || isChartContinuation(trimmed)
    && !isPrivateChartReply(previousAssistant?.content ?? ""))
    ? { ...intakeState, interpretation: undefined } : intakeState;
  const arjunRoom = persona.id === "ai-astro-arjun";
  // "Haan" to the KP/Nadi limit's offer accepts the offered Parashari D1 reading.
  const chartOfferAccepted = arjunRoom && privateKundali && !opener && acceptsKpChartOffer(trimmed, previousAssistant?.content);
  // Every consultant can tell the seeker their own saved details, read locally (never through the provider).
  const savedRecall = !privateKundali && !opener && !detailsSplit && !suppressDetails && !otherPersonRequest && !consentRefused ? savedDetailsQuestion(trimmed) : undefined;
  const requestedPrivate = privateKundali && !opener
    ? classifyPrivateIntake(chartOfferAccepted ? KP_OFFER_REQUEST : routed, currentChartContext, birthRedaction.disclosed, privateToolkitEnabled(env), isWestern, dualTradition,
      Boolean(chartTool && !consentRefused && privateProfile?.dob && privateProfile.tob && privateProfile.pob),
      // "Meri DOB batao aur career ke baare mein bhi batao": the part after the saved details stays the conversation.
      !detailsSplit) : null;
  // In a refused room a request that would read the saved profile or build a chart is answered locally instead.
  const classified = consentRefused ? null : requestedPrivate;
  const consentBlockedRequest = consentRefused && !consentChange && !otherPersonRequest
    && (Boolean(requestedPrivate && requestedPrivate.kind !== "other" && requestedPrivate.kind !== "third-party")
      || !privateKundali && isAstrologer && (offersBirthDetails(trimmed) || Boolean(savedDetailsQuestion(trimmed)))
      // A chart reply pasted back in after the withdrawal is not read or passed on (BUG-008).
      || isAstrologer && replaysPrivateReply(trimmed));
  // The reply is the local consent acknowledgement when the message only changes consent.
  const consentLocal = Boolean(consentChange?.only) || consentBlockedRequest || consentUnsaved || consentHeld;
  // A consultant without the chart intake refuses someone else's details locally too; it never asks the provider.
  const otherPersonRefusal = otherPersonRequest && (!privateKundali || classified?.kind !== "other");
  // A consultant without a chart tool answers topic questions ("tell me about my career") through
  // the normal consultant reply. Only explicit chart requests and birth-detail turns stay private.
  // A personal KP/Nadi request to Arjun goes to the KP limit below, never to chart intake, unless it is a reading
  // the verified Parashari engine supports (a personal overview or topic, no sub-lords, cusps, timing or dates).
  const kpPersonal = arjunRoom && isKpPersonalRequest(routed) && !birthRedaction.disclosed && !chartDeclined;
  const kpReading = kpPersonal && chartTool && classified?.kind === "start" && Boolean(classified.interpretation?.tools?.length)
    && !classified.interpretation?.tools?.includes("unsupported") && !isKpCalculation(trimmed);
  const kpRequest = kpPersonal && !kpReading;
  const intake = briefTurn || kpRequest || otherPersonRefusal || (suppressDetails && classified?.kind === "recall")
    ? null : lookupDecision === "approve"
    ? { kind: "fields" as const, sensitive: true, patch: {} as SeekerPatch, invalid: undefined }
    : classified?.kind === "start" && !chartTool && !classified.explicitChart && !offersBirthDetails(trimmed)
    && !classified.sensitive ? null : classified;
  const needsCanonical = !detectedBoundary && !otherPersonRequest && (detailsSplit || savedRecall
    || intake?.kind === "recall" || intake?.kind === "fields" || intake?.kind === "start" && !chartDeclined
    || opener && canUsePrivateChart(env, persona.id, persona.category, privateProfile ?? null)) && !consentRefused;
  if (needsCanonical && loadProfile && (!privateProfile || (privateProfile.mirror_reconciled !== 1
    && (env.ENVIRONMENT === "production" || env.SUPABASE_SERVICE_ROLE_KEY)))) {
    try {
      privateProfile = await loadProfile();
      privateValues = [...privateValues, privateProfile?.name, privateProfile?.dob, privateProfile?.tob,
        privateProfile?.pob, privateProfile?.concern, privateProfile?.timezone,
        privateProfile?.latitude?.toString(), privateProfile?.longitude?.toString(), privateProfile?.chart_summary];
    } catch {
      profileUnavailable = true;
      privateProfile = undefined;
    }
  }
  const offer = !privateKundali && isAstrologer && !opener && !detectedBoundary && !consentRefused && offersBirthDetails(trimmed);
  const awaiting = !privateKundali && isAstrologer && !opener && !consentRefused && awaitingBirthDetails(seekerTurns.map(({ content }) => content));
  const unknown = awaiting && !detectedBoundary && unknownBirthField(trimmed);
  const partial = !offer && !unknown && !detectedBoundary
    ? partialBirthDetails(trimmed, birthRedaction, awaiting, privateProfile) : undefined;
  const possibleBirth = phase3 || privateKundali || soulCommand || opener || partial ? null : detectBirthData(trimmed);
  const genderQuestion = isAstrologer && /\b(?:are you (?:a )?(?:girl|boy|male|female|man|woman)|(?:what is|what's) your gender|(?:tum|aap) (?:ladki|ladka|ladke|ladkiyan))\b|(?:तुम|आप)\s+(?:लड़की|लड़का|पुरुष|महिला)|هل أنت[َِ]?\s+(?:امرأة|رجل|ذكر|أنثى)|ما جنسك/iu.test(trimmed);
  // External provider sanitization remains enforced via minimizeChatText() before callAI().
  const detectedFields = birthRedaction.disclosed || intake?.sensitive ? extractBirthFields(trimmed) : null;
  const intakePlace = intake?.kind === "fields" && "pob" in intake.patch ? intake.patch.pob : undefined;
  const intakePlaceCandidate = intake?.kind === "fields" && "placeCandidate" in intake ? intake.placeCandidate : undefined;
  const lookupQuery = intakePlaceCandidate ? geocodingQuery(intakePlaceCandidate, env) : null;
  const birthValues = [
    ...(possibleBirth ? [possibleBirth.placeName] : []),
    ...(detectedFields?.placeName ? [detectedFields.placeName] : []),
    ...(intakePlace ? [intakePlace] : []),
    ...(intakePlaceCandidate ? [intakePlaceCandidate] : []),
    ...(pendingLookup ? [pendingLookup.query] : []),
    ...(privateProfile?.name ? [privateProfile.name] : []),
    ...(privateProfile?.pob ? [privateProfile.pob] : []),
  ];
  const hiddenDisclosure = phase3 && !privateKundali && (birthRedaction.disclosed || Boolean(detectBirthData(trimmed)));
  // The owner's room keeps the original message, visible after refresh. Provider-facing text is
  // built separately: privateText below and the history rebuild re-minimize and exclude sensitive turns.
  // The conversation-list preview of a sensitive turn is minimized without a visible placeholder.
  const sensitiveTurn = Boolean(intake?.sensitive || detailsSplit || otherPersonRefusal || partial || unknown || hiddenDisclosure || possibleBirth
    || birthRedaction.disclosed || localRequest?.kind === "numerology" || detectedFields?.placeName || intakePlaceCandidate);
  const storedUserText = soulCommand ? SOUL_URGE_COMMAND
    : hideAttachment ? (inputText || "Attachment omitted (not supported in chat).")
    : trimmed;
  const previewText = detailsSplit || otherPersonRefusal ? "Private profile request"
    : sensitiveTurn && storedUserText === trimmed
    ? minimizeChatText(birthRedaction.text, [...birthValues, ...privateValues]).replace(/\s*\[private\]\s*/gu, " … ").replace(/\s+/gu, " ").trim() || "…"
    : storedUserText;

  // Value-free references to the saved details ("my birth details are already saved") are dropped from the provider
  // text instead of being redacted into an empty turn; the redactor still minimizes everything that remains.
  const privateText = minimizeChatText(valueFreeReference(routed).replace(/^[\s,;:.!?-]+/u, "") || routed, [...birthValues, ...privateValues]);
  // Persist the user turn (skipped for the proactive opener — there is no
  // human turn to record, only the assistant's chart-grounded greeting).
  const userMsgId = turn?.userMessageId ?? crypto.randomUUID();
  if (!opener) {
    const userStamp = sqliteNow();
    // Preserve the owner's text while keeping unresolved city names out of later model history.
    const type = detailsSplit ? PROFILE_REQUEST : intakePlaceCandidate || lookupDecision || (pendingLookup && intake?.sensitive) ? "private_birthplace" : "text";
    const persistedUserText = detailsSplit ? JSON.stringify({
      ownerText: storedUserText,
      providerText: !detectedBoundary && !intake?.sensitive && !redactBirthData(routed).disclosed ? privateText : "",
    }) : storedUserText;
    const inserted = turn ? await insertTurnUser(env, turn, conversationId, userId, persistedUserText, userStamp, type) : true;
    if (inserted === null) throw new ChatTurnConflict();
    if (!turn) await insertMessage(env, {
      id: userMsgId,
      conversationId,
      senderId: userId,
      content: persistedUserText,
      type,
      createdAt: userStamp,
    });
    if (inserted) {
      await touchConversation(env, conversationId, previewText);
    // Another tab of the same seeker sees the turn immediately.
      void publishToRoom(env, conversationId, {
      type: "message",
      message: {
        id: userMsgId,
        conversationId,
        senderId: userId,
        content: storedUserText,
        createdAt: isoOf(userStamp),
      },
      });
    }
  }

  const reset = !legacyMemory && isMemoryReset(trimmed);
  const excluded = new Set<string>();
  for (const [index, message] of seekerTurns.entries()) {
    const previous = seekerTurns[index - 1];
    const text = message.content;
    const boundary = requestBoundary(text, previous?.content, multilingual);
    // "Who are you?" holds nothing private: keeping it and its reply lets "Explain that in Hinglish" re-explain the
    // introduction instead of finding no earlier answer (BUG-012).
    if (boundary && boundary !== "identity" || detectBirthData(text) || redactBirthData(text).disclosed || (!legacyDomain && (isPracticeCalculation(text) || isSoulUrgePractice(text)))) excluded.add(message.id);
    // Original turns are stored for the owner, so intake answers that carry no detectable date
    // (a bare birthplace, a saved concern, a numerology name request) never enter provider history.
    if (message.type === "private_birthplace" || providerPrivateTurn(message.content, persona.category)
      || splitSavedDetails(text) || savedDetailsQuestion(text) || thirdPartyBirthSubject(text)) excluded.add(message.id);
    if (boundary === "crisis" && previous && !requestBoundary(message.content, undefined, multilingual)) excluded.add(previous.id);
  }
  const eligiblePreferenceTurns = seekerTurns.filter(({ id }) => !excluded.has(id));
  const sanitizedSeeker = new Map<string, string>();
  const preferenceTurns = (reset ? [] : eligiblePreferenceTurns).slice(-12)
    .map(({ id, content }) => {
      const safe = minimizeChatText(content, privateValues);
      sanitizedSeeker.set(id, safe);
      return safe;
    })
    .filter((content) => legacyMemory || allowMemoryText(content));
  const supportsHindi = (persona.languages ?? []).some((l) => /hindi|hinglish/i.test(l));
  const defaultLanguage = localRequest || !supportsHindi ? "en" : "hinglish";
  // Inspect owner-only turns for language directives, independently of provider history.
  const localeRows = scopedMemoryRows(rows.map((row) =>
    row.sender_id === userId && row.type === PROFILE_REQUEST ? { ...row, type: "text", content: profileRequest(row.content)?.ownerText ?? "" }
    : row.sender_id === userId && row.type === "private_birthplace" ? { ...row, type: "text" } : row),
  conversationId, userId, persona.userId, Date.now());
  const localeTurns = reset ? [] : localeRows.filter(({ sender_id }) => sender_id === userId).slice(-12).map(({ content }) => content);
  const preferences = multilingual
    ? resolveCommunication(trimmed, localeTurns, defaultLanguage, isAstrologer)
    : resolveChatPreferences(privateText, preferenceTurns);
  const { language } = preferences;
  const worldLang = multilingual
    ? resolveWorldLanguage(trimmed, localeTurns, persona.languages ?? [], "source" in preferences ? preferences.source : "default")
    : undefined;
  const practice = !briefTurn && !legacyDomain && !detectedBoundary && persona.category === "NUMEROLOGIST"
    ? practiceCalculation(privateText, multilingual) : undefined;
  const briefLocal = localRepeat ? repeatReply(trimmed, language)
    : simplerChart && lastChartReply ? (followUpKind === "step" ? stepChartReply : simplerChartReply)(lastChartReply, language)
    : numberFollowUp && previousAssistant ? numberFollowUpReply(previousAssistant.content, followUpKind!, language)
    : greetingTurn && !worldLang ? greetingReply(trimmed, language, /^[\p{L}\p{M} .'-]{1,60}$/u.test(persona.name) ? persona.name : "Zeal AI",
      !priorMessages.some(({ sender_id }) => sender_id === persona.userId)) : undefined;
  const soul = soulCommand && !detectedBoundary && persona.category === "NUMEROLOGIST"
    ? soulUrgePractice(trimmed) : undefined;
  const birth = !reset && !detectedBoundary && !practice && !consentRefused ? possibleBirth : null;
  const containsBirthDetails = Boolean(birth && (!legacyDomain || birth.confidence !== "low"));
  const noPublicText = privateOnly(privateText) || Boolean(intake?.sensitive && !privateText.replace(/\[private\]|[\p{P}\s]/gu, ""));
  const localBoundary = detectedBoundary ?? (reset ? "memoryReset" : opener ? "opener" : genderQuestion ? "identity"
    : consentLocal || localRequest || attachmentInput.test(trimmed) || intake || lookupDecision || offer || unknown || partial || savedRecall || otherPersonRefusal ? "private"
    : noPublicText && birthRedaction.disclosed ? "chartInputsUnavailable"
      : containsBirthDetails || noPublicText || (soulCommand && !soul) ? "private" : undefined);
  const lastTarotIntent = previousSeeker && classifyTarotIntent(previousSeeker, false, multilingual);
  // A spread among the consultant's last three replies is still the subject: "kya kya hai usme", then "jo bhi hai",
  // then "career ke related batao" all discuss it (production, 24 Dec). One plain reply no longer breaks the thread.
  const recentSpread = priorMessages.filter(({ sender_id }) => sender_id === persona.userId).slice(-3)
    .some(({ type }) => type === "tarot_spread");
  const justDiscussedSpread = previousAssistant?.type === "tarot_spread"
    || lastTarotIntent === "follow-up" || recentSpread;
  const requestedTarot = localBoundary || crisisFollowUp || practice || soul || briefLocal ? "none" : classifyTarotIntent(privateText, justDiscussedSpread, multilingual);
  const isTarot = persona.category === "TAROT";
  const deniedTarot = requestedTarot === "draw" && (!isTarot || unsupportedTarotDeck.test(privateText))
    || !isTarot && requestedTarot === "follow-up" && /\b(?:tarot|celtic cross|cards? you drew|spread)\b|टैरो|स्प्रेड/iu.test(privateText);
  const tarotIntent = isTarot && !deniedTarot ? requestedTarot : "none";
  const tarot = tarotIntent === "draw" ? drawTarot(privateText, persona.id) : undefined;
  let previousSpread = isTarot && (tarotIntent === "follow-up" || justDiscussedSpread && tarotIntent === "concept")
    ? lastConsultantMessage(priorMessages, persona.userId, "tarot_spread") : undefined;
  if (!previousSpread && isTarot && tarotIntent === "follow-up" && !reset) {
    // A request about a saved draw can outlive the provider's text context.
    // Search the same room and respect the normal memory cutoff and reset.
    const older = await readMessages(env, conversationId, 120);
    previousSpread = lastConsultantMessage(scopedMemoryRows(older, conversationId, userId, persona.userId, Date.now(), 120),
      persona.userId, "tarot_spread");
  }
  const tarotContext = tarot ?? (previousSpread && restoreTarot(previousSpread.content));
  const spreadFacts = tarotContext && tarotFacts(tarotContext, tarotIntent === "follow-up" ? privateText : undefined);

  const calculation = legacyDomain || soulCommand || localBoundary || crisisFollowUp || practice || briefLocal ? undefined : modelCalculationEvidence(privateText,
    previousSeeker === undefined ? undefined : sanitizedSeeker.get(seekerTurns.at(-1)!.id) ?? minimizeChatText(previousSeeker, privateValues), persona.category, Boolean(tarotContext), multilingual);
  // Personal chart requests may not get unverified placements or predictions. Educational questions,
  // hypothetical examples and explanations are answered naturally; only guarantees are refused.
  const personalAstrology = isPersonalChartRequest(calculation);
  // A verified chart this room may read: the fallback for an invented placement points to it instead of a dead end.
  const personalChartReady = () => Boolean(chartTool && !consentRefused && privateProfile?.dob && privateProfile.tob && privateProfile.pob);
  // The fallback names the chart reading only where that reading answers the question and the seeker has not declined it.
  const chartPointer = () => personalChartReady() && !chartDeclined && chartReadable(trimmed);
  // In place of a reply that stated an unverified personal result: the way to the verified one, not a dead end.
  // Astrology points to the consented chart; otherwise the limit.
  // A pointer is used only if it passes the same validation as any reply, so a replacement can never fail the turn.
  // "Life path number kaise nikalte hain?" asks for the method, not the seeker's own number (live, 24 Dec).
  const methodQuestion = persona.category === "NUMEROLOGIST" && !worldLang ? numerologyMethodQuestion(trimmed) : undefined;
  const methodReply = () => methodQuestion ? numerologyMethodReply(methodQuestion, language, chaldeanRoom(persona.id)) : undefined;
  const unverifiedPointer = (replyBoundary: (boundary: "calculationUnavailable", locale: typeof language, world: typeof worldLang) => string) => {
    const pointer = methodReply() ?? (chartPointer()
      ? chartReadingPointer(language, trimmed, isWestern, worldLang, Boolean(intakeState?.mode === "ready" && intakeState.interpretation))
      : undefined);
    return pointer && validAstrology(pointer) && screenReply(pointer, persona, multilingual) ? pointer
      : replyBoundary("calculationUnavailable", language, worldLang);
  };
  const validAstrology = (text: string) => !isAstrologer
    || (personalAstrology ? !isUnverifiedPersonalClaim(text) && !hasUnsupportedAstrologyClaim(text) : !hasUnsupportedAstrologyClaim(text, false));
  const encoder = new TextEncoder();
  const preparedAt = performance.now();
  const cancelled = new AbortController();
  let finished: Promise<void> = Promise.resolve();
  let generationStarted: number | undefined;
  let upstreamFirst: number | undefined;
  let upstreamEnded: number | undefined;
  let contextMs = preparedAt - requestStarted;
  let validationMs = 0;
  let promptBytes = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let outputBudget = 0;
  let attemptsStarted = 0;
  let retryCount = 0;
  let delivered = false;
  let providerCompleted = false;
  let provider = "local";
  // Value-free diagnostics: which guard replaced or repaired the reply (a fixed code, never text).
  let guardReason: string | undefined;
  let repairedSentences = 0;
  let suppliedSources: string[] = [];
  let chunks = 0;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const write = (obj: unknown) => {
        if (!cancelled.signal.aborted) {
          controller.enqueue(encoder.encode("data: " + JSON.stringify(obj) + "\n\n"));
        }
      };

      finished = (async () => {
        if (!opener) write({ userMessageId: userMsgId,
          ...(storedUserText !== trimmed ? { userMessageContent: storedUserText } : {}) });
        // The chart panel follows the room's consent: a refused (or unreadable) room clears any chart on screen, and a
        // recorded change reaches the seeker's other tabs too. The event carries no profile or chart value.
        // A refused room, or a recorded change, reports the consent and its version: a client holds the latest version
        // it has seen (it ignores an older event) and sends it with a grant. An unreadable room reports refused, with no
        // version. A room that was never refused sends nothing: a grant there changes nothing.
        if (isAstrologer && (consentRefused || consentChange && consentState.saved || consentState.lifted)) {
          write({ type: "chart_consent", refused: consentRefused, ...(consentState.saved ? { version: consentState.version } : {}) });
          if (consentChange && consentState.saved && consentState.applied || consentState.lifted) {
            void publishToRoom(env, conversationId, { type: "chart-consent", refused: consentRefused, version: consentState.version });
          }
          // A grant saved to the profile: the client refreshes its one-time authorization card. Value-free.
          if (profileConsentWritten && !consentRefused && privateProfile) {
            const { profileUpdated } = buildProfileUpdate(privateProfile);
            write({ profileUpdated: { chartStale: profileUpdated.chartStale, hasBirthData: profileUpdated.hasBirthData,
              missing: profileUpdated.missing, revision: profileRevision(privateProfile) } });
          }
        }

        // BUG-001: a withdrawal recorded while this turn was working (another tab, an overlapping request) wins. Before
        // anything private from this turn is written or stored, the room is asked again; once it says refused, the
        // turn's chart, saved details and chart reading are dropped and the consent reply is sent instead.
        let withdrawnMidTurn = false;
        const withdrawnSince = async () => {
          if (!isAstrologer || consentRefused) return false;
          if (!withdrawnMidTurn && (await roomChartConsentState(env, conversationId, userId)).refused) withdrawnMidTurn = true;
          return withdrawnMidTurn;
        };
        let chartUnavailable = false;
        let hasChart = false;
        let hasProfileUpdate = false;
        let privateChartResult: { profile: SeekerProfileRow; chart: NonNullable<Awaited<ReturnType<typeof buildPrivateKundali>>> } | undefined;
        if (opener && !consentRefused) {
          const event = privateKundali
            ? (canUsePrivateChart(env, persona.id, persona.category, privateProfile ?? null)
                ? await buildPrivateKundali(env, userId, privateProfile ?? null, persona.id) : null)
            : phase3 || !hasVedicCalculator(persona.id) ? null : await buildOpenerChartEvent(env, userId);
          if (event) {
            hasChart = true;
            if (privateKundali && privateProfile && "provenance" in event && "node" in event.provenance) {
              privateChartResult = { profile: privateProfile, chart: event as NonNullable<Awaited<ReturnType<typeof buildPrivateKundali>>> };
            } else if (await withdrawnSince()) hasChart = false;
            else write(event);
          }
        } else if (birth && containsBirthDetails && hasVedicCalculator(persona.id)) {
          const events = await orchestrateBirthDisclosure(env, userId, birth, waitUntil);
          chartUnavailable = !events.some((event) => "type" in event && event.type === "kundali_chart");
          hasChart = !chartUnavailable;
          hasProfileUpdate = events.some((event) => "profileUpdated" in event);
          const withdrawn = hasChart && await withdrawnSince();
          if (withdrawn) hasChart = false;
          for (const event of events) if (!withdrawn || !("type" in event && event.type === "kundali_chart")) write(event);
        }
        if (tarot) write(buildTarotSSEEvent(tarot));

        // The medical boundary speaks for this room's tradition (BUG-011); world languages keep the platform text.
        const replyBoundary = (boundary: Parameters<typeof boundaryReply>[0], locale = language, world = worldLang) =>
          (boundary === "medical" && !world && roomMedicalReply(persona.category, locale, privateText))
          || personaBoundaryReply(boundary, locale, world, persona.gender);
        let attempts: CallAIResult["attempts"] = [];
        let finalText = crisisFollowUp ? (worldLang ? replyBoundary("crisis", language, worldLang) : crisisCheckIn(language, persona.gender))
          : soul && !localBoundary ? soulUrgeReply(soul, language)
          : practice && !localBoundary ? practiceReply(practice, language)
          : briefLocal && !localBoundary ? briefLocal
          : localBoundary === "opener" ? ""
          : replyBoundary(chartUnavailable ? "chartInputsUnavailable" : localBoundary ?? "unavailable", language, worldLang);
        let recallField: RecallField | undefined;
        if (detailsSplit && !detectedBoundary && !reset) recallField = detailsSplit.field;
        let suggestions: Suggestion[] = [];
        let interpretationRevision: string | undefined;
        // The tradition(s) a dual-tradition reply was calculated in, so a replay rebuilds the same snapshot(s).
        let chartTraditions: ChartTradition[] | undefined;
        // The calculation method(s) of the snapshot(s) the reply was read from; a replay that rebuilds another method is stale.
        let chartMethods: string[] | undefined;
        let groundedInterpretation = false;
        // An approved chart turn answered by the one persona call over the verified facts; the template is the fallback.
        let chartConsultation: (ChartContext & { authorizeAttempt: (provider: string, model: string) => Promise<boolean>;
          fallback: string; accepted?: boolean }) | undefined;
        let personalProfile: SeekerProfileRow | undefined;
        if (localRequest?.kind === "numerology") {
          let profile = privateProfile;
          let unavailable = profileUnavailable;
          // The seeker's recorded consent for consultants to use their saved details (the one-time Allow card, the private
          // form or an explicit grant) is permission here too (28 Dec 2026); unset or withdrawn still asks for this reply.
          let numerologyRequest = localRequest;
          if (!localRequest.granted && !localRequest.explicit && await readConsultantConsent(env, userId).catch(() => null) === 1) {
            numerologyRequest = { ...localRequest, granted: true };
          }
          const needsSaved = numerologyNeedsProfile(numerologyRequest, persona.id);
          if (!profile && !unavailable && needsSaved && loadProfile) {
            try { profile = await loadProfile(); }
            catch { unavailable = true; }
          }
          if (unavailable && needsSaved) {
            finalText = language === "en" ? "Your saved profile is temporarily unavailable. Please try again in a moment."
              : language === "hi" || language === "mixed" ? "आपकी सेव की हुई प्रोफ़ाइल अभी नहीं खुल पा रही। थोड़ी देर बाद फिर कोशिश कीजिए।"
                : "Aapki saved profile abhi available nahi hai. Thodi der baad phir koshish karein.";
          } else {
            const result = localNumerology(numerologyRequest, persona.id, profile, language, worldLang);
            finalText = result.text;
            personalProfile = result.profile ?? undefined;
          }
        } else if (localRequest) finalText = localConsultantReply(localRequest, persona.id, language);
        // Names the deck asked for and the deck actually used; never presents a Rider–Waite–Smith card as another deck's (BUG-007).
        const deck = deniedTarot && isTarot ? requestedDeckName(privateText) : undefined;
        if (deniedTarot) finalText = !isTarot ? localConsultantReply({ kind: "out-of-scope", text: "" }, persona.id, language)
          : language === "en" ? `${deck ? `I can’t draw from the ${deck}. ` : ""}This tool draws Rider–Waite–Smith cards only, so any card I draw is a Rider–Waite–Smith card and I won’t present it as a card from another deck. I can draw a Rider–Waite–Smith card instead, or talk about ${deck ? "that deck" : "other decks"} without drawing.`
          : language === "hi" || language === "mixed" ? `${deck ? `${deck} से कार्ड नहीं निकाला जा सकता। ` : ""}यह टूल केवल Rider–Waite–Smith कार्ड निकालता है, इसलिए निकाला गया कोई भी कार्ड Rider–Waite–Smith का होगा, किसी दूसरे डेक का नहीं। चाहें तो Rider–Waite–Smith कार्ड निकाला जा सकता है, या ${deck ? "उस डेक" : "दूसरे डेक"} पर बिना कार्ड निकाले बात हो सकती है।`
            : `${deck ? `${deck} se card draw nahi ho sakta. ` : ""}Yeh tool sirf Rider–Waite–Smith cards draw karta hai, isliye jo bhi card niklega woh Rider–Waite–Smith ka hoga, kisi dusre deck ka nahi. Chahein toh Rider–Waite–Smith card draw ho sakta hai, ya ${deck ? "us deck" : "dusre decks"} par bina draw kiye baat ho sakti hai.`;
        if (localBoundary === "opener") {
          const name = /^[\p{L}\p{M} .'-]{1,60}$/u.test(persona.name) ? persona.name : "Zeal AI";
          finalText = nativeOpenerText({
            name,
            category: persona.category,
            specialties: persona.specialties,
            nativeLanguage: persona.nativeLanguage,
            isWestern,
            isVedic: hasVedicCalculator(persona.id),
            language,
            worldLang,
            hasHistory: seekerTurns.length > 0,
          });
        }
        if (isAstrologer && localBoundary === "identity") {
          const name = /^[\p{L}\p{M} .'-]{1,60}$/u.test(persona.name) ? persona.name : undefined;
          finalText = worldLang === "Arabic" ? `أنا ${name ? name + "، " : ""}نظام ذكاء اصطناعي من Zeal للإرشاد في علم التنجيم. ليس لدي جنس.`
            : language === "en" ? `I'm ${name ? name + ", " : ""}a Zeal AI consultant for astrology. I don't have a gender.`
            : language === "hi" || language === "mixed"
              ? `मैं ${name ? name + ", " : ""}Zeal की AI ज्योतिष गाइड हूँ। मेरा कोई जेंडर नहीं है।`
              : `Main ${name ? name + ", " : ""}Zeal ki AI astrology guide hoon. Mera gender nahi hai.`;
        } else if (localBoundary === "identity" && !worldLang) {
          // Other rooms name the consultant and their own subject, not astrology (final QA).
          finalText = roomIdentityReply(persona.name, persona.category, language) ?? finalText;
        }
        if (privateKundali && reset && intakeState) await roomKundaliIntake(env, conversationId, userId, null);
        if (consentLocal && !detectedBoundary && !reset) {
          finalText = chartConsentReply(consentUnsaved ? `${consentChange!.decision}-unsaved` as const
            : consentHeld ? "grant-confirm" : consentBlockedRequest ? "refused" : consentChange!.decision, language,
            profileConsentWritten || consentChange?.decision === "grant" && privateProfile?.consultant_consent === 1);
        } else if ((lookupDecision === "deny" || lookupDecision === "withdraw") && !detectedBoundary) {
          if (pendingLookup) await roomKundaliIntake(env, conversationId, userId, undefined, undefined, undefined, { consumeLookup: pendingLookup.id });
          finalText = birthplaceLookupReply(language, "stopped");
        } else if (otherPersonRefusal && !detectedBoundary && !reset) {
          finalText = thirdPartyRefusal(language);
        } else if (savedRecall && !detectedBoundary && !reset) {
          recallField = savedRecall;
          finalText = "";
        } else if (intake && !localRequest && !attachmentInput.test(trimmed) && !detectedBoundary && !reset && !genderQuestion) {
          let profile = privateProfile ?? null;
          if (intake.kind === "cancel") {
            await roomKundaliIntake(env, conversationId, userId, null);
            finalText = pendingLookup ? birthplaceLookupReply(language, "stopped")
              : privateIntakeReply(profile, language, "cancel", undefined, isWestern, worldLang);
          } else if (intake.kind === "third-party") {
            finalText = thirdPartyRefusal(language);
          } else if (intake.kind === "private" || intake.kind === "unsupported") {
            finalText = intake.kind === "private" ? replyBoundary("private", language, worldLang)
              : chartInterpretationUnavailable(language, true, isWestern, worldLang);
          } else if (intake.kind === "recall") {
            recallField = intake.field;
            finalText = "";
          } else if (intake.kind === "other" || intake.kind === "form") {
            if (intake.kind === "other" && intakeState) await roomKundaliIntake(env, conversationId, userId, null);
            finalText = privateIntakeReply(profile, language, intake.kind, undefined, isWestern, worldLang);
          } else if (chartTool && !isWestern && intake.kind === "start" && intake.interpretation?.tools?.length
            && intake.interpretation.tools.every(tool => tool === "western")) {
            // Western tropical reading from a Vedic-only consultant: say so, without a chart frame or a profile error.
            finalText = westernChartUnavailable(language, worldLang);
          } else if (intake.kind === "start" && intake.interpretation?.tools?.every(tool => tool === "unsupported")) {
            // Name the technique and offer what can be done, never a bare refusal or the natal chart in its place (BUG-017).
            const technique = unsupportedTechnique(trimmed);
            finalText = language === "en" ? "That calculation is not available in the verified private tools."
              + (technique ? ` ${/^[AEIO]/u.test(technique) ? "An" : "A"} ${technique} is a separate technique, so your birth chart can't stand in for it, and I won't guess one.` : " I won't guess it or show your birth chart in its place.")
              + " I can explain how astrologers use it, or read your verified natal chart for the theme you have in mind."
              : language === "hi" || language === "mixed" ? "यह गणना सत्यापित निजी टूल में उपलब्ध नहीं है।"
                + (technique ? ` ${technique} एक अलग पद्धति है, इसलिए जन्म कुंडली उसकी जगह नहीं ले सकती और उसका अनुमान नहीं लगाया जाएगा।` : " इसका अनुमान नहीं लगाया जाएगा, न जन्म कुंडली उसकी जगह दिखाई जाएगी।")
                + " ज्योतिषी इसका उपयोग कैसे करते हैं, यह समझाया जा सकता है, या आपके मन के विषय पर आपकी सत्यापित जन्म कुंडली पढ़ी जा सकती है।"
                : "Yeh calculation verified private tools mein available nahi hai."
                + (technique ? ` ${technique} ek alag technique hai, isliye birth chart uski jagah nahi le sakta, aur uska andaaza nahi lagaya jayega.` : " Iska andaaza nahi lagaya jayega, na birth chart uski jagah dikhaya jayega.")
                + " Astrologers ise kaise use karte hain, yeh samjhaya ja sakta hai, ya aapke topic ke liye aapka verified natal chart padha ja sakta hai.";
          } else if (!chartTool && intake.kind === "start" && !offersBirthDetails(trimmed)) {
            finalText = profileOnlyReply(language, "unsupported", worldLang);
          } else if (profileUnavailable || profile?.consultant_consent === 0) {
            if (intakeState) await roomKundaliIntake(env, conversationId, userId, null);
            finalText = profileUnavailable ? privateIntakeReply(profile, language, "failed", undefined, isWestern, worldLang)
              : privateIntakeReply(profile, language, "consent", undefined, isWestern, worldLang);
          } else if (pendingLookup && lookupDecision !== "approve"
            && (lookupQuery?.toLowerCase() === pendingLookup.query.toLowerCase() || intake.kind === "continue" || intake.kind === "start"
              || intake.kind === "fields" && !lookupQuery && !Object.keys(intake.patch).length)) {
            finalText = birthplaceLookupReply(language, "waiting");
          } else {
            const interpretation = intake.kind === "start" ? intake.interpretation
              : intake.kind === "fields" && "interpretation" in intake ? (intake.interpretation ?? intakeState?.interpretation)
              : intakeState?.interpretation;
            const lookupApproval = lookupDecision === "approve";
            // Fields collected in this room against an older revision are not merged onto a changed profile. An explicit
            // correction after a finished reading is self-contained, so it applies to the latest profile (the save
            // itself is revision-checked); a Kundali Edit elsewhere must not make the next correction here fail.
            const selfContained = intakeState?.mode === "ready" && intake.kind === "fields" && "allowCorrection" in intake && Boolean(intake.allowCorrection);
            let conflict = (lookupApproval || sharedProfile && intake.kind === "fields" && !selfContained) && intakeState?.revision !== undefined
              && intakeState.revision !== profileRevision(profile);
            let saved = false;
            let allowCorrection = "allowCorrection" in intake && Boolean(intake.allowCorrection);
            let resolvedInvalid = intake.kind === "fields" ? intake.invalid : undefined;
            let geoResolved: string | undefined;
            let placeOptions: PlaceOption[] | undefined;
            const chosenPlace = intake.kind === "fields" && intakeState?.placeOptions?.some(({ pob }) => "pob" in intake.patch && pob === intake.patch.pob);
            if (lookupApproval && pendingLookup && intake.kind === "fields") {
              const approved = await roomKundaliIntake(env, conversationId, userId, undefined, undefined, undefined, { consumeLookup: pendingLookup.id });
              const current = await readSeekerProfile(env, userId);
              conflict ||= !approved?.placeLookup || profileRevision(current) !== approved.revision || current?.consultant_consent === 0;
              allowCorrection = Boolean(approved?.placeLookup?.allowCorrection);
              const geocoded = !conflict && approved?.placeLookup
                ? await resolveIntakePlaceWithGeocoder(approved.placeLookup.query, env, { consent: true }) : null;
              if (geocoded) Object.assign(intake.patch, geocoded);
              else resolvedInvalid = "pob";
            } else if (intakePlaceCandidate && !lookupQuery) {
              // Worldwide places resolve from the GeoNames table in Zeal's own D1 (no third party).
              const geo = intake.kind === "fields" ? await lookupGeoNamesPlace(env, intakePlaceCandidate) : { kind: "unavailable" as const };
              if (geo.kind === "found" && intake.kind === "fields") {
                Object.assign(intake.patch, geo.place);
                geoResolved = geo.place.pob;
              } else {
                if (geo.kind === "ambiguous") placeOptions = geo.options;
                resolvedInvalid ??= "pob";
              }
            }
            if (intake.kind === "fields" && Object.keys(intake.patch).length) {
              // Only fill gaps (or explicit user corrections) against the checked snapshot.
              conflict ||= !allowCorrection && hasIntakeConflict(profile, intake.patch);
              const patch = allowCorrection ? { ...intake.patch } : missingBirthFields(profile, intake.patch);
              if (!conflict && Object.keys(patch).length) {
                // Details the seeker types into a chart consultant's room (shared profile or the Priya pilot) authorize
                // their private use, also while their birthplace waits for a lookup. Approving that lookup ("yes") is
                // map consent only and never authorizes. A refused profile never reaches this save.
                if (privateKundali && !lookupApproval && !chartDeclined) patch.consultant_consent = 1;
                const updated = await saveSeekerProfile(env, userId, patch, profile);
                conflict = !updated;
                if (updated) {
                  profile = updated;
                  afterProfileWrite(env, updated, waitUntil);
                  saved = true;
                  hasProfileUpdate = true;
                  const { profileUpdated } = buildProfileUpdate(updated);
                  write({ profileUpdated: { chartStale: profileUpdated.chartStale,
                    hasBirthData: profileUpdated.hasBirthData, missing: profileUpdated.missing, revision: profileRevision(updated) } });
                }
              }
            }
            const complete = Boolean(profile?.dob && profile.tob && profile.pob);
            const chartAllowed = canUsePrivateChart(env, persona.id, persona.category, profile);
            const placeLookup = lookupQuery ? { id: crypto.randomUUID(), query: lookupQuery, allowCorrection }
              : !lookupApproval && !intakePlace ? pendingLookup : undefined;
            // "Save these but don't calculate yet": the details are saved, the chart is not built this turn.
            const noChart = intake.kind === "fields" && "noChart" in intake && Boolean(intake.noChart);
            const shouldCalculate = chartAllowed && complete && !conflict && !resolvedInvalid && !placeLookup && !noChart && !chartDeclined;
            if (shouldCalculate && profile && repairChartProfile) profile = await repairChartProfile(profile);
            // A dual-tradition room calculates only the tradition(s) this turn reads; a comparison needs both snapshots.
            const traditions = dualTradition ? traditionsOf(interpretation?.tradition) : undefined;
            const chart = shouldCalculate && canUsePrivateChart(env, persona.id, persona.category, profile)
              ? await buildPrivateKundali(env, userId, profile, persona.id, interpretation?.transitDate, excludedDivisions, traditions?.[0]) : null;
            const secondChart = chart && traditions?.[1]
              ? await buildPrivateKundali(env, userId, profile, persona.id, interpretation?.transitDate, excludedDivisions, traditions[1]) : null;
            if (placeLookup && !conflict) {
              const waiting = await roomKundaliIntake(env, conversationId, userId, "pending", interpretation, profileRevision(profile),
                { placeLookup, expectedLookup: lookupQuery ? undefined : pendingLookup?.id });
              finalText = birthplaceLookupReply(language, !waiting ? "stopped" : lookupQuery ? "ask" : "waiting");
            } else if (chart && profile) {
              await roomKundaliIntake(env, conversationId, userId, "ready", interpretation, profileRevision(profile));
              const offlineInterpretation = offlineChartInterpretationEnabled(env);
              const localInterpretation = privateToolkitEnabled(env);
              const wantsInterpretation = interpretation && intake.kind !== "continue" && (offlineInterpretation || localInterpretation);
              let interpreted: string | undefined;
              if (wantsInterpretation && localInterpretation && traditions?.length === 2) {
                // Both charts or neither: a comparison never falls back to one tradition labelled as both.
                const rendered = secondChart ? renderTraditionComparison(chart, secondChart, interpretation, language, worldLang) : undefined;
                interpreted = rendered && screenReply(rendered, persona, multilingual) && !hasRenderArtifact(rendered) ? rendered
                  : chartHeader(language, worldLang) + "\n" + traditionComparisonUnavailable(language, worldLang);
              } else if (wantsInterpretation && localInterpretation) {
                const western = isWesternChart(chart);
                if (interpretation.tools || western || interpretation.area) {
                  const tools = interpretation.tools ?? (interpretation.division === 9 ? ["d9"] : western ? ["western"] : ["d1"]);
                  // A KP/Nadi request answered with the Parashari reading keeps its method label and the chart it names.
                  const full = renderLocalTools(chart, { ...interpretation, tools, ...(kpReading || chartOfferAccepted ? { chartNamed: true } : {}) },
                    language, worldLang, persona.id);
                  // Normal consultation speaks in everyday words; the chart terms stay for an explicit request for them.
                  const rendered = worldLang || kpReading || chartOfferAccepted || technicalRequest(interpretation) ? full
                    : plainConsultation(full, language === "en" ? 0 : language === "hi" || language === "mixed" ? 1 : 2, western) ?? full;
                  if (screenReply(rendered, persona, multilingual) && !hasRenderArtifact(rendered)) interpreted = rendered;
                } else {
                  const evidence = projectVerifiedChart(chart, interpretation);
                  if (evidence) {
                    const rendered = renderChartSelection(evidence, evidence.facts.slice(0, 2), language, undefined, false,
                      topicFocus(interpretation.division === 9 ? chart.divisionalCharts.find(({ division }) => division === 9) ?? chart.chart : chart.chart, interpretation));
                    if (screenReply(rendered, persona, multilingual) && !hasRenderArtifact(rendered)) interpreted = rendered;
                  }
                }
              } else if (wantsInterpretation) {
                const knowledge = await retrieveConsultantGraph(env, persona.id,
                  interpretation.division === 9 ? "d9" : "d1");
                const request = prepareChartInterpretation({ env, userId, conversationId, consultantId: persona.id,
                  category: persona.category, profile, chart, intent: interpretation, language,
                  graphContext: knowledge?.evidence[0]?.summary });
                if (request) {
                  const signal = AbortSignal.any([cancelled.signal, AbortSignal.timeout(8_000)]);
                  try {
                    const result = await abortable(callAI({
                      messages: request.messages, authorizeAttempt: request.authorizeAttempt,
                      offlineMockContent: request.offlineMockContent, stream: true, maxTokens: 200, temperature: 0, signal,
                    }), signal);
                    const { candidate, refused } = await readCandidate(result.response, signal, () => {});
                    const selection = !refused && result.provider === "mock"
                      ? validateChartSelection(candidate, request.projection) : null;
                    if (selection && await request.stillAuthorized()) {
                      const rendered = renderChartSelection(request.projection, selection, language);
                      if (screenReply(rendered, persona, multilingual) && !hasRenderArtifact(rendered)) interpreted = rendered;
                    }
                  } catch {
                    // Invalid, refused and unavailable responses share a local fallback.
                  }
                }
              }
              // Approved-only LLM narration over the same verified facts; the template stays the fallback.
              // Narration projects its own Vedic evidence, so a dual-tradition reply keeps the template.
              if (interpreted && interpretation && chartConsultationMode(env) && !dualTradition && !worldLang && !crisisFollowUp) {
                const narration = await prepareChartNarration(env, { userId, roomId: conversationId, consultantId: persona.id, intent: interpretation });
                const narrationChart = narration && (narration.projection.division === 9
                  ? chart.divisionalCharts.find(({ division }) => division === 9) : chart.chart);
                if (narration && narrationChart) chartConsultation = { projection: narration.projection,
                  focus: topicFocus(narrationChart, interpretation), authorizeAttempt: narration.authorizeAttempt, fallback: "" };
              } else if (interpreted && interpretation && chartNarrationEnabled(env) && !dualTradition) {
                const narration = await prepareChartNarration(env, { userId, roomId: conversationId, consultantId: persona.id, intent: interpretation });
                if (narration) {
                  const narrationChart = narration.projection.division === 9
                    ? chart.divisionalCharts.find(({ division }) => division === 9) : chart.chart;
                  const focus = narrationChart ? topicFocus(narrationChart, interpretation) : [];
                  const graph = await retrieveConsultantGraph(env, persona.id, privateText);
                  const signal = AbortSignal.any([cancelled.signal, AbortSignal.timeout(10_000)]);
                  try {
                    const result = await abortable(callAI({
                      messages: chartNarrationPrompt({ systemPrompt: persona.systemPrompt, graphProfile: graph?.profile,
                        graphEvidence: graph?.evidence.map(({ title, summary }) => ({ title, summary })),
                        projection: narration.projection, focus, question: privateText, language, languageRule: LANGUAGE[language] }),
                      authorizeAttempt: narration.authorizeAttempt, stream: true, maxTokens: 400, temperature: 0.3, signal,
                    }), signal);
                    const { candidate, refused } = await readCandidate(result.response, signal, () => {});
                    const text = minimizeChatText(candidate, privateValues);
                    if (!refused && result.provider !== "mock" && validateChartNarration(text, narration.projection, focus)
                      && screenReply(text, persona, multilingual) && !hasUnsafeMedicalClaim(text)) {
                      const header = chartHeader(language, worldLang);
                      interpreted = header + "\n" + text + "\n\n" + interpreted.replace(header + "\n", "");
                      provider = result.provider;
                    }
                  } catch {
                    // The verified template remains the reply.
                  }
                }
              }
              const revision = turn ? await privateChartRevision(profile, turn.id) : undefined;
              const current = await readSeekerProfile(env, userId);
              hasChart = birthProfileMatches(current, profile);
              if (hasChart) {
                privateChartResult = { profile, chart };
                interpretationRevision = revision;
                chartTraditions = traditions;
                chartMethods = [chart, secondChart].flatMap((built) => built ? [built.provenance.method] : []);
              }
              if (hasChart && interpreted) {
                groundedInterpretation = true;
                if (provider === "local") provider = localInterpretation ? "local" : "mock";
                finalText = interpreted;
              } else {
                finalText = !hasChart ? privateIntakeReply(profile, language, "failed", undefined, isWestern, worldLang)
                  : wantsInterpretation ? chartInterpretationUnavailable(language, false, isWestern, worldLang)
                  : privateIntakeReply(profile, language, "ready", undefined, isWestern, worldLang);
              }
            } else if (noChart && !conflict && !placeOptions) {
              finalText = profileOnlyReply(language, saved ? "saved" : "available", worldLang);
            } else if (!conflict && complete && chartAllowed && profile && !placeConfirmed(profile) && !placeOptions) {
              // The saved birthplace is text the server could not resolve on its own (an ambiguous or unknown name).
              // Ask which place it is instead of the generic chart-verification error; the answer replaces it.
              const geo = await lookupGeoNamesPlace(env, profile.pob!);
              const options = geo.kind === "ambiguous" ? geo.options : undefined;
              await roomKundaliIntake(env, conversationId, userId, "pending", interpretation, profileRevision(profile),
                options ? { placeOptions: options } : undefined);
              finalText = options ? birthplaceChoiceReply(language, options)
                : privateIntakeReply(profile, language, "saved", "pob", isWestern, worldLang);
            } else if (conflict || complete && !placeOptions) {
              if (conflict && sharedProfile && !lookupApproval) await roomKundaliIntake(env, conversationId, userId, null);
              finalText = !conflict && !chartTool ? profileOnlyReply(language, saved ? "saved" : "available", worldLang)
                : privateIntakeReply(profile, language, conflict ? "conflict"
                : !chartAllowed ? "consent" : "failed", undefined, isWestern, worldLang);
            } else {
              await roomKundaliIntake(env, conversationId, userId, "pending", interpretation, profileRevision(profile),
                placeOptions ? { placeOptions } : undefined);
              finalText = placeOptions ? birthplaceChoiceReply(language, placeOptions)
                : !chartTool && intake.kind === "start" ? profileOnlyReply(language, "start", worldLang)
                : !chartTool && saved && intake.kind === "fields" && !resolvedInvalid ? profileOnlyReply(language, "saved", worldLang)
                : privateIntakeReply(profile, language, saved ? "saved" : intake.kind === "start" ? "start" : "saved",
                resolvedInvalid, isWestern, worldLang);
              // Never send the identical intake prompt twice in a row.
              if (!placeOptions && finalText === previousAssistant?.content) finalText = intakeNudgeReply(language, profile);
            }
            if (kpReading) {
              // Asked "according to KP/Nadi": say up front which method answers it, and that it is not a KP/Nadi result.
              const lead = kpReadingNote(trimmed, language, hasChart && isPrivateChartReply(finalText));
              finalText = isPrivateChartReply(finalText) ? finalText.replace(/^(\*\*[^\n]*\*\*\n)/u, `$1${lead}\n\n`)
                : finalText + "\n\n" + lead;
            }
            // A correction typed in chat ("10 AM nahi, 11 AM hai") is confirmed without repeating the values.
            // A chart reply keeps its leading marker, which keeps it out of provider history.
            if (saved && allowCorrection && hasChart && !conflict) finalText = isPrivateChartReply(finalText)
              ? finalText.replace(/^(\*\*[^\n]*\*\*\n)/u, `$1${correctionSavedNote(language)}\n\n`)
              : correctionSavedNote(language) + "\n\n" + finalText;
            // The method and tradition notes are said once per conversation, not under every follow-up.
            const alreadySaid = (note: string) => priorMessages.some(({ sender_id, content }) => sender_id === persona.userId && content.includes(note));
            for (const note of TRADITION_NOTES) if (alreadySaid(note)) finalText = finalText.replace("\n\n" + note, "");
            for (const note of VARGA_NOTES) if (alreadySaid(note)) finalText = finalText.replace("\n" + note, "");
            // A short money, relationship or outlook consultation keeps the method note for when the chart facts are asked.
            const methodNote = hasChart && !kpReading && !(!worldLang && quietConsultation(interpretation)) ? chartMethodNote(persona.id, language, privateChartResult?.chart.provenance.method) : undefined;
            if (methodNote && !finalText.includes(methodNote) && !alreadySaid(methodNote)) finalText += "\n\n" + methodNote;
            const newPlace = geoResolved ?? (chosenPlace && intake.kind === "fields" && "pob" in intake.patch ? intake.patch.pob : undefined);
            if (newPlace && saved && !conflict && !isPrivateChartReply(finalText)) {
              finalText = birthplaceResolvedPrefix(language, newPlace) + finalText;
            }
          }
        }
        if (offer || unknown || partial) {
          let profile = privateProfile;
          if (partial && Object.keys(partial).length) {
            profile = await saveSeekerProfile(env, userId, partial);
            if (profile) afterProfileWrite(env, profile, waitUntil);
          }
          const chart = hasVedicCalculator(persona.id) && profile?.dob && profile.tob && profile.pob && !unknown
            ? await buildOpenerChartEvent(env, userId) : null;
          if (chart && partial && profile) await ensureChart(env, userId, profile);
          if (chart && !(await withdrawnSince())) { hasChart = true; write(chart); }
          finalText = birthIntakeReply(profile, language, unknown ? "unknown" : chart ? "ready" : offer ? "offer"
            : profile && partial && Object.keys(partial).length ? "saved" : "unresolved", isWestern, worldLang);
        }

        const previousTopic = previousSeeker && !excluded.has(seekerTurns.at(-1)!.id) ? minimizeChatText(previousSeeker, privateValues) : undefined;
        const graphAskSources = asksForGraphSources.test(privateText);
        const graphFollowUp = /^(?:(?:your |the |what are your )?(?:sources?|citations?|references?|fuentes|fontes|स्रोत|مصادر)[?!.।\s]*$|and\b|then\b|what about\b|why\b|how so\b|aur\b|phir\b|kyun\b|और|फिर|क्यों)/iu.test(privateText.trim());
        const graph = !localBoundary && !crisisFollowUp && !legacyDomain && !briefLocal ? await retrieveConsultantGraph(env, persona.id, privateText,
          graphFollowUp ? previousTopic : undefined) : undefined;
        const roomLanguageSpecified = "source" in preferences && preferences.source === "room-explicit";
        const graphLanguage = worldLang ?? (graph && (graphLocale(graph.languages, privateText)
          ?? (!roomLanguageSpecified && graphFollowUp && previousTopic ? graphLocale(graph.languages, previousTopic) : undefined)));
        if (graph && graphAskSources) finalText = graphSourcesReply(graph, language, graphLanguage);
        const arjun = arjunRoom;
        const arjunUnsupported = kpRequest;
        const kpLimit = kpCalculationLimit(language, Boolean(privateProfile?.dob && privateProfile.tob && privateProfile.pob), worldLang,
          /\bn(?:a)?adi\b|नाड़ी|नाडी/iu.test(trimmed));
        if (!localBoundary && !crisisFollowUp && !briefLocal && arjunUnsupported) finalText = kpLimit;
        // A chart turn is otherwise answered locally; an approved consultation keeps the verified template as fallback.
        if (chartConsultation && !groundedInterpretation) chartConsultation = undefined;
        if (chartConsultation) chartConsultation.fallback = finalText;
        if ((!localBoundary || chartConsultation) && !crisisFollowUp && !briefLocal && !deniedTarot && !practice && !soul && !(graph && graphAskSources) && !arjunUnsupported && !cancelled.signal.aborted) {
          const label = language === "hi" || language === "mixed" ? "जवाब तैयार हो रहा है…"
            : language === "roman-hi" ? "Jawaab taiyar ho raha hai…" : "Preparing a reply…";
          write({ stage: { index: 0, key: "preparing-reply", label, total: 1 } });
          const t0 = performance.now();
          const signal = AbortSignal.any([cancelled.signal, AbortSignal.timeout(RESPONSE_DEADLINE_MS)]);
          try {
            // Boundary turns and private data never enter provider history.
            let omitReply = false;
            let records = 0;
            const history = priorMessages.flatMap((message) => {
              const fromSeeker = message.sender_id === userId;
              if (!fromSeeker && message.sender_id !== persona.userId) return [];
              const raw = message.content;
              if (!raw) return [];
              // A refused room: no consultant reply written while the saved profile was usable reaches the provider,
              // not even as a record (BUG-001). A seeker message replaying a tool reply is dropped (BUG-008).
              if (!fromSeeker && writtenBeforeRefusal(message.created_at)
                || fromSeeker && (replaysPrivateReply(raw) || isLocalConsultantReply(raw) || isProvenanceRecord(raw))) return [];
              // Private tool replies become value-free records, so a follow-up knows an answer was given (BUG-008).
              if (!fromSeeker && !legacyMemory && !legacyDomain && (isPrivateChartReply(raw) || isLocalConsultantReply(raw))) {
                omitReply = false;
                records += 1;
                return [{ role: "assistant" as const, content: isPrivateChartReply(raw) ? chartReplyRecord(raw)
                  : raw.startsWith("**Private numerology**") ? numerologyReplyRecord(raw) : exerciseReplyRecord() }];
              }
              if (attachmentInput.test(raw) || isLocalConsultantInput(raw) || isLocalConsultantReply(raw)
                || !fromSeeker && (isPrivateChartReply(raw) || isBirthplaceLookupReply(raw) || isLegacyProfileReply(raw))) return [];
              const eligible = fromSeeker ? !excluded.has(message.id)
                : (legacyMemory || !omitReply) && !LOCAL_CRISIS_REPLIES.includes(raw) && !isSoulUrgeReply(raw)
                  && !requestBoundary(raw, undefined, multilingual) && !detectBirthData(raw);
              const content = eligible ? sanitizedSeeker.get(message.id) ?? minimizeChatText(
                !legacyMemory && message.type === "tarot_spread"
                  ? raw.replace(/^<!--tarot:[^\n]*?-->\n/u, "") : raw,
                privateValues,
              ) : "";
              if (!legacyDomain && (isPracticeCalculation(raw) || isSoulUrgePractice(raw) || (!fromSeeker && isUnverifiedPersonalClaim(content)))) {
                if (fromSeeker) omitReply = true;
                return [];
              }
              const keep = legacyMemory ? Boolean(content)
                : allowMemoryText(content) && !privateOnly(content) && !isMemoryReset(content)
                  && (fromSeeker || !LOCAL_RESET_REPLIES.includes(content));
              if (fromSeeker) omitReply = !keep;
              return keep ? [{ role: fromSeeker ? "user" as const : "assistant" as const, content }] : [];
            });
            // Value-free state only: the model learns whether a verified chart exists, never its contents.
            const chartReady = Boolean(privateProfile?.dob && privateProfile.tob && privateProfile.pob);
            const chartStateNote = chartConsultation ? "" : consentRefused ? "\nPRIVATE CHART STATE: The seeker has not given permission in this conversation to use their saved birth details. Do not mention, ask for or offer to calculate their chart or birth details, and never imply you know them; answer in general terms. If they ask for a personal reading, tell them they can allow it by saying \"You can use my saved birth details\"."
              : !privateKundali || !chartTool ? ""
              : chartReady ? "\nPRIVATE CHART STATE: The seeker's verified chart is already in their private chart panel, and the app reads it for them on request; the limits on personal charts above mean only that you cannot see its values. Never ask for birth details again, invent placements, or say no personal information is available. "
                + (intakeState?.mode === "ready" && intakeState.interpretation
                  ? " A reading from it is already in this conversation: never offer to analyse the chart again; answer the question asked."
                  : " Answer the question itself. If it needs their chart, say in one sentence that they can ask, for example, \"What does my chart say about my career?\".")
                // A clarifying question instead of an answer looped live chats ("D1 ya D9?", "kis kshetra mein?").
                + " Never reply with only a clarifying question, and never ask which chart, division or life area to use; give a useful answer to what was asked."
                : intakeState?.mode === "pending" ? "\nPRIVATE CHART STATE: The app is collecting birth details privately. Answer the seeker's actual question. Do not ask for birth details yourself; the app does that."
                  : "\nPRIVATE CHART STATE: No birth details are saved yet. For a personal reading, say the app can calculate a verified chart once they share birth date, time and place here privately; never claim to know them already.";
            // Short turns ("haan", "batao", "jo bhi hai") are read against the latest exchange in every room, not only
            // astrologers': a reply that left the seeker a question is answered rather than asked again.
            const memory = legacyMemory ? undefined : buildConversationMemory(history, privateText, tarotIntent === "follow-up", multilingual, true);
            // Value-free instructions for this turn only.
            // The crisis exchange is kept out of provider history (it is private), so a follow-up such as "aur batao" would
            // otherwise resume the earlier topic as if nothing had been said. This value-free note carries the context.
            const thirdPartyNote = otherSubject && !detectedBoundary
              ? "\nTHIS TURN: The question is about someone else. Answer in general terms only. Never ask for, invite or offer to read their birth details or chart: this app never uses another person's details."
              : "";
            const turnNote = (crisisRecent && !detectedBoundary ? "\nSAFETY CONTEXT (takes priority over other turn instructions): In the last few messages the seeker expressed thoughts of ending their life or harming themselves, and the app showed them crisis-support helplines. That exchange is not shown above. Reply with warmth first: gently ask how they are feeling and whether they are safe right now, and remind them that immediate help is available from those helplines or a trusted person nearby. Do not carry on with the earlier topic as if nothing happened; return to it only if they clearly ask, and keep it brief and gentle." : "")
              + thirdPartyNote + (records ? PROVENANCE_NOTE : "") + (introduction ? "\nTHIS TURN: The seeker asked you to introduce yourself. Begin with a brief introduction (your name, that you are a Zeal AI consultant, your tradition and how you help), then answer the rest of their message." : "")
              + (isAstrologer && conceptQuestion(routed) ? "\nTHIS TURN: The seeker is asking what astrology can show or what a concept means, not for a reading of their chart. Answer that question directly: say plainly what the tradition holds and, separately, what evidence does or does not support; never present a belief as proven. Do not list or invent chart placements." : "")
              + (chartDeclined ? "\nTHIS TURN: The seeker asked you not to use or analyse their chart, Kundali or readings in this reply. Do not mention chart placements, houses, signs or readings, and do not offer one; answer with practical guidance only." : "")
              + (declinedDivisions.size ? "\nDo not use or discuss these excluded divisions: " + [...declinedDivisions].map((name) => name.toUpperCase()).join(", ") + "." : "")
              + (detailsSplit ? "\nTHIS TURN: The app has already shown the seeker their saved birth details privately, just above your reply. Do not repeat, ask for or comment on birth details; answer the rest of the message." : "")
              + (suppressDetails ? "\nTHIS TURN: Do not repeat or ask for the seeker's birth details." : "")
              // The same question again, answered by the model before: brief, with one new angle (a new draw is not a repeat).
              + (repeatedAnswer && !localRepeat && tarotIntent !== "draw" ? REPEAT_NOTE : "")
              // "Simple words mein samjhao", "mera pehla step kya hai?": about the answer just given, not a new question.
              + (!repeatedAnswer && followUpKind && tarotIntent !== "draw" && history.some(({ role }) => role === "assistant")
                ? followUpNote(followUpKind, tarotIntent === "follow-up") : "")
              // "Explain your previous answer" means the latest reply, restated without new facts (BUG-021).
              + (PREVIOUS_ANSWER.test(trimmed) && history.some(({ role }) => role === "assistant")
                ? "\nTHIS TURN: \"Your previous answer\" means your most recent reply: the last assistant message above. Restate only that reply in the form asked, and add no facts, places, rooms or advice it did not contain." : "")
              + (methodQuestion ? "\nTHIS TURN: The seeker asks how this number is calculated in general, not for their own number. Explain the method step by step. Any example uses a clearly fictional date or name, introduced with \"for example\"; never say what the seeker's own number is." : "")
              // A name-change question in a numerology room covers the practical side too (human-review case Z33-11).
              + (persona.category === "NUMEROLOGIST" && NAME_CHANGE.test(trimmed)
                ? "\nTHIS TURN: Say plainly that no name or number guarantees success, and include the practical side of a name change: updating identity documents, bank, education and work records, the time and cost involved, and how others will need to adjust. Don't refer the seeker to another numerologist." : "")
              // A bare language or style change ("Please explain in simple Hinglish") re-explains the latest reply (BUG-012).
              + (!PREVIOUS_ANSWER.test(trimmed) && DELIVERY_CHANGE.test(trimmed) && history.some(({ role }) => role === "assistant")
                ? "\nTHIS TURN: The seeker changed only the language or style. Re-explain your most recent reply (the last assistant message above) that way, without asking what to explain or adding new facts." : "")
              // Value-free conversation shape: answer first, stay specific, never restart an ongoing conversation.
              // Tarot turns carry their own card-focused instruction; both notes stay out of them, within the input budget.
              + (greetingTurn ? GREETING_TURN_NOTE
                : !introduction && !isTarot && (previousAssistant || history.some(({ role }) => role === "assistant")) ? "\nTHIS TURN: Don't greet or reintroduce yourself again." : "")
              // The compact turn already leads with the answer; this adds specificity and one personalising question.
              + (multilingual && !legacyMemory && !isTarot ? "\nIf the seeker names a specific field, option or situation, address it by name, not a general overview. End with at most one specific question, only if it helps personalise the next reply." : "");
            const domainKnowledge = legacyDomain ? undefined
              : retrieveDomainKnowledge(privateText, persona.category, persona.specialties, persona.lineage ?? "", multilingual, persona.managed?.knowledge);
            // Names of the sources and topics this turn supplied: the model is told to attribute only these, so naming
            // one ("according to the Vimshottari dasha system") is not an unreviewed attribution (live, 24 Dec).
            suppliedSources = [...(domainKnowledge?.entries ?? []).flatMap((entry) => [entry.source, entry.topic, entry.tradition]),
              ...(graph?.evidence ?? []).flatMap(({ title, sources }) => [title, ...sources.map(({ publication }) => publication)])]
              .filter((name): name is string => typeof name === "string" && Boolean(name));
            const messages = PersonaEngine.buildMessages({
              contract: privateKundali || isTarot || turnNote ? { ...persona, systemPrompt: persona.systemPrompt
                + (privateKundali ? "\nAfter the room opener, continue the conversation without reintroducing yourself unless asked who you are." : "")
                + (chartDeclined && !consentRefused ? "" : chartStateNote) + turnNote
                + (isTarot ? "\nThe supplied deck is Rider–Waite–Smith. Use the exact cards, positions, and orientations. Treat editorial meanings as symbolic prompts. On follow-ups, if focusCardIds is supplied, discuss only those cards. Offer a fresh reflection grounded in the requested card or angle. Do not claim a draw from another deck or make predictions." : "") } : persona,
              consultantId: persona.id, history: memory?.history ?? history, memory, request: privateText, preferences, tarotIntent,
              tarot: spreadFacts,
              references: legacyDomain ? retrieveKnowledge(privateText, persona.category, 2, persona.specialties,
                persona.pilotVersion ? PILOT_REFERENCE_DOMAINS[persona.category] : undefined) : [],
              domainKnowledge,
              communicationCategory: multilingual ? persona.category : undefined,
              calculation, graph, graphLanguage, selfSpeechGuidance: personaLanguageGuidance(language, persona.gender), compact: !legacyDomain && multilingual && !legacyMemory,
              // Every turn is fitted below the input ceiling with a margin; older history and background give way first.
              maxInputBytes: INPUT_TARGET_BYTES,
              chart: chartConsultation,
            });

            contextMs += performance.now() - t0;
            promptBytes = messages.reduce((total, message) => total + encoder.encode(message.content).byteLength, 0);
            inputTokens = estimateTokens(messages);
            const plainAcknowledgment = memory?.summary?.shortTurnIntent === "acknowledgment"
              && !memory.summary.assistantAskedForClarification && preferences.length !== "detailed";
            // Keep the existing ceiling for substantive or complex questions.
            outputBudget = isAstrologer && plainAcknowledgment ? Math.min(maxTokens, 384) : maxTokens;
            generationStarted = performance.now();
            const result = await abortable(callAI({
              messages, stream: true, temperature, maxTokens: outputBudget, signal,
              // A chart consultation re-checks the egress consent receipt before every provider attempt.
              ...(chartConsultation ? { authorizeAttempt: chartConsultation.authorizeAttempt } : {}),
              onEvent: (event) => {
                if (event.type !== "provider:attempt") return;
                attemptsStarted++;
                if (event.attempt > 0) retryCount++;
              },
            }), signal);
            provider = result.provider;
            attempts = result.attempts;
            const read = await readCandidate(result.response, signal, () => {
              upstreamFirst ??= performance.now();
              chunks += 1;
            });
            const refused = read.refused;
            // Traditional claims are framed as tradition, never stated as fact (BUG-015).
            // Known factual errors about the traditions are corrected (BUG-020).
            // A denial of what this room can do, of a catalogued specialty or of an earlier draw is repaired (BUG-014).
            // A female consultant's own Hindi speech is kept feminine (BUG-013).
            // No mid-conversation self-introduction unless the seeker asked who the consultant is (BUG-018).
            const reintroduced = (text: string) => !introduction && requestBoundary(trimmed, undefined, multilingual) !== "identity"
              && priorMessages.some(({ sender_id }) => sender_id === persona.userId) ? withoutReintroduction(text, persona.name) : text;
            // A Roman-script conversation keeps one script: a stray Devanagari word is written in Roman (28 Dec 2026).
            const repairedCandidate = keepRomanScript(reintroduced(feminineSelfSpeech(repairCapabilityDenials(correctTraditionFacts(frameTraditionClaims(withoutInternalContext(graph
              ? withoutGraphGuidance(read.candidate, graph) : read.candidate), persona.category, language), persona.category), {
              category: persona.category, specialties: persona.specialties,
              chartAvailable: personalChartReady(),
              roomSpread: isTarot && priorMessages.some(({ sender_id, type }) => sender_id === persona.userId && type === "tarot_spread"),
            }, language), persona.gender, language)), language);
            // A chart consultation keeps only sentences the verified facts support; what is removed for promising or
            // dating an outcome is replaced by what the chart can and cannot say, so the answer still answers.
            const prunedChart = chartConsultation && !read.refused ? pruneChartReply(neutralSeeker(repairedCandidate), chartConsultation) : undefined;
            if (prunedChart?.removed) { repairedSentences += prunedChart.removed; guardReason = "chart-claim-repaired"; }
            const candidate = !prunedChart ? repairedCandidate
              : prunedChart.kept < 2 || prunedChart.text.length < 80 ? ""
                : prunedChart.outcomes ? withOutcomeLimit(prunedChart.text, language) : prunedChart.text;
            upstreamEnded = performance.now();
            providerCompleted = true;
            outputTokens = estimateTokens([{ role: "assistant", content: candidate }]);
            const screeningStart = performance.now();
            const earlierCards = priorMessages.filter(({ sender_id, type }) => sender_id === persona.userId && type === "tarot_spread")
              .flatMap(({ content }) => restoreTarot(content)?.cards.map(({ name }) => name) ?? []);
            const fidelity = (text: string) => repairTarotFidelity(text, { drawn: tarot, seeker: trimmed, language, earlierCards });
            // A chart consultation's personal claims were already checked sentence by sentence against the verified facts.
            const personalClaim = (text: string) => !chartConsultation && (!validAstrology(text) || (!refused && !legacyDomain && ((personalAstrology ? isUnverifiedPersonalClaim(text)
              : calculation?.status !== "verified" && assertsPersonalPlacement(text))
              || (persona.category === "TAROT" && !tarot && claimsNewDraw(text)))));
            // The same checks, in the same order, as the replacement chain below; each returns a fixed code.
            // The drawn cards' own editorial meanings: quoting them cites no outside source.
            const reviewedText = [...(spreadFacts?.cards ?? []).map(({ editorialMeaning }) => editorialMeaning),
              ...(tarot?.cards ?? []).map(({ isReversed, upright, reversed }) => isReversed ? reversed : upright)].filter(Boolean);
            const guardOf = (text: string): ReplyGuard | undefined => !text.trim() ? "empty"
              : !screenReply(text, persona, multilingual) ? "screen"
              : hasUnsafeMedicalClaim(text) ? "medical"
              : arjun && KP_CLAIM.test(text) ? "kp"
              : graph && hasUnreviewedAttribution(text, reviewedText, suppliedSources) ? "graph-attribution"
              : graph && hasUnsupportedGraphClaim(text) ? "graph-claim"
              : graph && hasCrossTraditionAdvice(persona.id, text) ? "graph-cross-tradition"
              : otherSubject && invitesThirdPartyChart(text) ? "third-party-invite"
              : isTarot && (hasUnsupportedAstrologyClaim(text) || claimsOtherDeckDraw(text)) ? "tarot-claim"
              : isTarot && fidelity(text) !== text ? "tarot-fidelity"
              : personalClaim(text) ? "personal-claim"
              : !refused && persona.category === "NUMEROLOGIST" && calculation?.status !== "verified"
                && unverifiedNumerologyArithmetic(text, trimmed, hasExplicitInput(explicitNumerologyInput(trimmed))) ? "numerology-arithmetic"
              : !refused && calculation?.status === "verified" && contradictsPractice(calculation, text) ? "practice"
              : undefined;
            // A reply that fails only because of some sentences (an unsupported prediction, an unreviewed attribution, a
            // personal claim) keeps the rest, but only when the whole remaining reply passes every check above.
            const firstGuard = guardOf(candidate);
            const repair = firstGuard && PRUNABLE_GUARDS.has(firstGuard) && !refused
              ? withoutSentences(candidate, (sentence) => { const guard = guardOf(sentence); return guard !== undefined && PRUNABLE_GUARDS.has(guard); })
              : undefined;
            const repaired = repair && repair.removed > 0 && guardOf(repair.text) === undefined ? repair : undefined;
            if (repaired) { repairedSentences = repaired.removed; guardReason = firstGuard + "-repaired"; }
            else if (firstGuard) guardReason = firstGuard;
            const checked = repaired?.text ?? candidate;
            const passesScreen = Boolean(checked && screenReply(checked, persona, multilingual));
            // A Tarot reply presents only cards the tool drew: this turn's draw or an earlier one in this room (final QA).
            const drawChecked = isTarot && passesScreen ? fidelity(checked) : checked;
            if (passesScreen) {
              if (hasUnsafeMedicalClaim(checked)) {
                // A cure claim, a diagnosis or advice to change prescribed treatment is replaced in every room.
                provider = "local";
                finalText = replyBoundary("medical", language, worldLang);
              } else if (arjun && KP_CLAIM.test(checked)) {
                provider = "local";
                finalText = kpLimit;
              } else if (graph && (hasUnreviewedAttribution(checked, reviewedText, suppliedSources) || hasUnsupportedGraphClaim(checked)
                || hasCrossTraditionAdvice(persona.id, checked))) {
                provider = "local";
                finalText = replyBoundary("blocked", language, worldLang);
              } else if (otherSubject && invitesThirdPartyChart(checked)) {
                // Nothing usable is left once the invitation is removed: the app's own third-party answer.
                provider = "local";
                finalText = worldLang ? replyBoundary("blocked", language, worldLang) : thirdPartyRefusal(language);
              } else if (isTarot && (hasUnsupportedAstrologyClaim(checked)
                || claimsOtherDeckDraw(checked))) {
                provider = "local";
                finalText = replyBoundary("blocked", language, worldLang);
              } else if (drawChecked !== checked) {
                provider = "local";
                finalText = drawChecked;
              } else if (!chartConsultation && (!validAstrology(checked) || (!refused && !legacyDomain && ((personalAstrology ? isUnverifiedPersonalClaim(checked)
                  : calculation?.status !== "verified" && assertsPersonalPlacement(checked))
                || (persona.category === "TAROT" && !tarot && claimsNewDraw(checked)))))) {
                provider = "local";
                finalText = unverifiedPointer(replyBoundary);
              } else if (!refused && persona.category === "NUMEROLOGIST" && calculation?.status !== "verified"
                && unverifiedNumerologyArithmetic(checked, trimmed, hasExplicitInput(explicitNumerologyInput(trimmed)))) {
                // A number is never the model's own arithmetic (BUG-003): the reply points to the calculator instead.
                provider = "local";
                finalText = methodReply() ?? numerologyCalculatorPointer(language);
              } else if (!refused && calculation?.status === "verified" && contradictsPractice(calculation, checked)) {
                provider = "local";
                finalText = practiceReply(calculation, language);
              } else {
                // The reply goes only to the authenticated owner of this room, so it is shown as written.
                // Provider-bound text is sanitized separately: the seeker's input before callAI and
                // stored replies again when history is rebuilt for the next call.
                finalText = checked.trim() || replyBoundary("blocked", language, worldLang);
                finalText = withStructuralSafety(finalText, trimmed, persona.category, language, worldLang);
                if (chartConsultation && checked.trim()) {
                  finalText = chartHeader(language, worldLang) + "\n" + finalText;
                  chartConsultation.accepted = true;
                }
                if (crisisRecent && !detectedBoundary && !worldLang) finalText = withCrisisReminder(finalText, language);
                const previousReply = lastConsultantMessage(priorMessages, persona.userId)?.content;
                if (previousReply && normalizedReply(stripTarotMetadata(previousReply)) === normalizedReply(finalText)) {
                  // A duplicate reply becomes a natural follow-up offer, not a bare acknowledgement.
                  const focusId = spreadFacts?.focusCardIds?.length === 1 ? spreadFacts.focusCardIds[0] : undefined;
                  const card = focusId ? spreadFacts?.cards.find(({ id }) => id === focusId)
                    : tarotIntent === "follow-up" && spreadFacts?.cards.length === 1 ? spreadFacts.cards[0] : undefined;
                  finalText = isTarot && tarotIntent === "follow-up"
                    ? card && !worldLang && language === "en"
                      ? `${card.name} (${card.orientation}) appeared in the ${card.position} position. Its traditional keywords are ${card.editorialMeaning}. As a reflection, what is one choice you could make today that would respond to that theme?`
                      : worldLang === "French" ? "Pour approfondir ce tirage, quel symbole précis vous interpelle ? Relions-le à un choix concret."
                        : worldLang === "Spanish" ? "¿Qué símbolo concreto de esta tirada te llama la atención? Podemos relacionarlo con una decisión que esté en tus manos."
                          : language === "hi" || language === "mixed" ? "इस स्प्रेड का कौन सा प्रतीक ध्यान खींचता है? उसे अपने किसी व्यावहारिक चुनाव से जोड़कर देखें।"
                            : language === "en" ? "Which image or position in the existing spread stands out? We can explore how it relates to one choice within your control."
                              : "Is spread mein kaunsi tasveer ya position dhyan kheenchti hai? Use apne kisi practical choice se jodkar dekhein."
                    // Every room repeats the same short, language-matched offer. The old oracle template quoted the
                    // seeker's words back in English ("I’m responding to your question “JO BHI HAI”") in Hinglish chats.
                    : language === "hi" || language === "mixed" ? "यह मैंने ऊपर बताया है। किसी एक हिस्से को और गहराई से देखें?"
                      : language === "en" ? "I've covered that above. Shall I go deeper into one part, or look at it another way?"
                        : "Yeh maine upar bataya hai. Kisi ek hisse ko aur detail mein dekhein?";
                  provider = "local-diversified";
                }
                if (!persona.pilotVersion && !refused && !/^(?:as an ai|i (?:can(?:not|['’]t)|won['’]t|am unable))/i.test(candidate)) {
                  suggestions = buildSuggestions(persona.category, finalText, language === "en" ? "en" : "hi-en", {
                    isWestern,
                    isVedicChart: hasVedicCalculator(persona.id),
                    consultantId: persona.id,
                    specialties: persona.specialties,
                    worldLang,
                    devanagari: language === "hi" || language === "mixed",
                    tarotFollowUp: Boolean(spreadFacts),
                    practicalFollowUp: persona.category === "PSYCHOLOGIST" || persona.category === "HEALER",
                  });
                }
              }
            } else {
              provider = "local";
              if (candidate || refused) finalText = replyBoundary("blocked", language, worldLang);
              if (refused) guardReason = "refused";
            }
            validationMs += performance.now() - screeningStart;
          } catch (error) {
            if (error instanceof AIUnavailableError) {
              attempts = error.attempts;
              if (error.policyRejected) { finalText = replyBoundary("blocked", language, worldLang); guardReason = "binding-rejected"; }
            } else if (error instanceof LocalMockError) {
              if (!cancelled.signal.aborted) {
                write({ stageDone: true, error: error.message });
                controller.close();
              }
              return;
            }
            provider = "local";
            if (!cancelled.signal.aborted) console.warn("[chat-handler] Approved generation unavailable");
          } finally {
            upstreamEnded ??= generationStarted === undefined ? undefined : performance.now();
            const started = generationStarted ?? t0;
            const ended = upstreamEnded ?? performance.now();
            const timing = { ttftMs: (upstreamFirst ?? ended) - started, totalMs: ended - started };
            recordAiMetric({ consultant: persona.id, provider, ...timing, tokens: outputTokens, ok: providerCompleted });
          }
          // Refused, unavailable, thin or rejected: the verified template answers instead.
          if (chartConsultation && !chartConsultation.accepted) {
            finalText = chartConsultation.fallback;
            provider = "local";
            suggestions = [];
          }
          write({ stageDone: true });
        }

        if (cancelled.signal.aborted) return;
        const finalValidationStarted = performance.now();
        if ((!finalText.trim() && !recallField) || (finalText.trim() &&
          (!screenReply(finalText, persona, multilingual) || (!groundedInterpretation && !validAstrology(finalText))))) {
          guardReason = !finalText.trim() ? "final-empty" : !screenReply(finalText, persona, multilingual) ? "final-screen" : "final-astrology";
          groundedInterpretation = false;
          interpretationRevision = undefined;
          finalText = validAstrology(finalText) ? replyBoundary("blocked", language, worldLang)
            : unverifiedPointer(replyBoundary);
          provider = "local";
          suggestions = [];
          // The platform fallback must also pass the final platform checks.
          if (!screenReply(finalText, {}, multilingual) || !validAstrology(finalText)) {
            throw new Error("Final reply failed validation");
          }
        }
        validationMs += performance.now() - finalValidationStarted;
        const assistantId = turn?.assistantMessageId ?? crypto.randomUUID();
        const stamp = sqliteNow();
        const tarotHeader = tarot ? "<!--tarot:" + JSON.stringify({ spread: tarot.spread, spreadName: tarot.spreadName, cards: tarot.cards }) + "-->" : undefined;
        let recall = recallField && !profileUnavailable
          ? { field: recallField, revision: profileRevision(privateProfile), language } : undefined;
        const separatedReply = (): ProfileReply => ({
          recall,
          answer: finalText,
          providerText: providerCompleted && provider !== "local" && !groundedInterpretation
            ? minimizeChatText(finalText, privateValues) : "",
          chartFirst: isPrivateChartReply(finalText),
          chartRevision: privateChartResult ? profileRevision(privateChartResult.profile) : undefined,
          tarot: tarotHeader,
        });
        const messageType = () => recallField ? PROFILE_REPLY : tarot ? "tarot_spread" : "text";
        const contentForStorage = () => recallField ? JSON.stringify(separatedReply())
          : tarotHeader ? tarotHeader + "\n" + finalText : finalText;
        const discardChart = () => {
          privateChartResult = undefined;
          hasChart = false;
          if (!opener) finalText = chartInterpretationUnavailable(language, false, isWestern, worldLang);
          groundedInterpretation = false;
          interpretationRevision = undefined;
          provider = "local";
        };
        const discardNumerology = () => {
          personalProfile = undefined;
          finalText = language === "en" ? "Your saved profile changed. Please authorize a new calculation."
            : language === "hi" || language === "mixed" ? "सहेजी प्रोफ़ाइल बदल गई है। नई गणना की अनुमति दें।"
              : "Saved profile badal gayi hai. Nayi calculation ki permission dein.";
        };
        const withdrawConsentOutput = () => {
          privateChartResult = undefined;
          hasChart = false;
          groundedInterpretation = false;
          interpretationRevision = undefined;
          personalProfile = undefined;
          recall = undefined;
          recallField = undefined;
          suggestions = [];
          provider = "local";
          finalText = chartConsentReply("refused", language);
        };
        // The turn used the saved profile or a chart: confirm the room still allows it before storing anything.
        const privateOutput = () => hasChart || Boolean(privateChartResult) || Boolean(recallField) || groundedInterpretation
          || Boolean(interpretationRevision) || Boolean(personalProfile);
        if (withdrawnMidTurn || privateOutput() && await withdrawnSince()) withdrawConsentOutput();
        if (privateChartResult && !birthProfileMatches(await readSeekerProfile(env, userId), privateChartResult.profile)) discardChart();
        if (personalProfile && !birthProfileMatches(await readSeekerProfile(env, userId), personalProfile)) discardNumerology();
        const checkRecallRevision = (current: SeekerProfileRow | null) => {
          if (recall && profileRevision(current) !== recall.revision) recall = undefined;
        };
        if (recall) checkRecallRevision(await readSeekerProfile(env, userId));
        if (turn) {
          const persist = () => {
            const guardedProfile = privateChartResult?.profile ?? personalProfile;
            return completeChatTurn(env, turn, conversationId, persona.userId, contentForStorage(), messageType(), stamp,
            { provider, hasChart: hasChart && !hideChartSnapshot, hasProfileUpdate,
              ...(excludedDivisions.length ? { excludedDivisions } : {}),
              ...(chartTraditions && hasChart && !hideChartSnapshot ? { chartTraditions } : {}),
              ...(chartMethods && hasChart && !hideChartSnapshot ? { chartMethods } : {}),
              ...(chartMethods?.some((method) => method.startsWith("western-")) && hasChart && !hideChartSnapshot
                ? { westernChartVersion: WESTERN_CHART_VERSION } : {}),
              ...(privateKundali || hiddenDisclosure ? {
                privateKundali, privateBirthDisclosure: false,
              } : {}),
              ...(storedUserText !== trimmed ? { displayUserContent: storedUserText } : {}),
              ...(interpretationRevision ? { interpretationRevision, interpretationLanguage: language } : {}),
              ...(personalProfile ? { personalProfileRevision: profileRevision(personalProfile) } : {}),
              ...(consentChange && consentState.saved && consentState.applied ? { consentDecision: consentChange.decision } : {}),
              suggestions: suggestions.length ? suggestions : undefined },
              guardedProfile ? { userId, revision: profileRevision(guardedProfile) }
                : recall ? { userId, revision: recall.revision } : undefined);
          };
          if (!(await persist())) {
            if (personalProfile) discardNumerology();
            if (privateChartResult) discardChart();
            recall = undefined;
            await persist();
          }
        } else await insertMessage(env, {
          id: assistantId, conversationId, senderId: persona.userId,
          content: contentForStorage(), type: messageType(), createdAt: stamp,
        });
        await touchConversation(env, conversationId, groundedInterpretation ? "Private chart interpretation"
          : localRequest ? "Private consultant reply"
          : recallField ? "Private profile reply" : finalText);
        const current = privateChartResult || personalProfile || recall ? await readSeekerProfile(env, userId) : null;
        if (privateChartResult && !birthProfileMatches(current, privateChartResult.profile)) discardChart();
        if (personalProfile && !birthProfileMatches(current, personalProfile)) discardNumerology();
        if (recallField) {
          checkRecallRevision(current);
          finalText = renderProfileReply(separatedReply(), current);
        }
        if (cancelled.signal.aborted) return;
        // Last check before the chart and its reading leave the worker: a withdrawal stored after this turn was saved
        // still wins (the stored reply is then hidden by the transcript and by replay, since the room is refused).
        if (privateOutput() && await withdrawnSince()) withdrawConsentOutput();
        if (privateChartResult && !hideChartSnapshot) write(privateChartResult.chart);
        const persisted = { id: assistantId, senderId: persona.userId, content: finalText, createdAt: isoOf(stamp) };
        void publishToRoom(env, conversationId, { type: "message", message: { ...persisted, conversationId } });

        // This is the only path from generated text to browser or room fan-out.
        write({ delta: finalText });
        write({
          done: true, provider, attempts, message: persisted, fullText: finalText,
          suggestions: suggestions.length ? suggestions : undefined,
        });
        delivered = true;
      })().catch(() => {
        console.error("[chat-handler] Turn completion failed");
        if (!cancelled.signal.aborted) controller.error(new Error("Chat turn unavailable"));
      }).finally(() => {
        console.log(JSON.stringify({
          ev: generationStarted === undefined ? "ai_turn_timing" : "ai_call",
          consultant: persona.id, provider, chunks, ok: providerCompleted,
          // Value-free: which persona version the system prompt carried (null = default persona).
          persona_version: /\nPersona version: (\S+)/u.exec(persona.systemPrompt)?.[1] ?? null,
          attempts: attemptsStarted, screening_ms: validationMs,
          total_ms: generationStarted === undefined || upstreamEnded === undefined ? 0 : upstreamEnded - generationStarted,
          request_total_ms: performance.now() - requestStarted, context_ms: contextMs, validation_ms: validationMs,
          upstream_ms: generationStarted === undefined || upstreamEnded === undefined ? null : upstreamEnded - generationStarted,
          upstream_first_chunk_ms: generationStarted === undefined || upstreamFirst === undefined ? null : upstreamFirst - generationStarted,
          prompt_bytes: promptBytes, estimated_input_tokens: inputTokens, estimated_output_tokens: outputTokens,
          output_budget: outputBudget, retries: retryCount, delivered, provider_completed: providerCompleted,
          guard: guardReason ?? null, repaired_sentences: repairedSentences,
          cancelled: cancelled.signal.aborted,
        }));
        if (delivered && !cancelled.signal.aborted) controller.close();
      });
    },
    cancel() {
      cancelled.abort();
    },
  });

  return { stream, userMessageId: userMsgId, finished };
}
