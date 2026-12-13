import type { Env } from "./env";
import { allowMemoryText, buildConversationMemory, isMemoryReset, scopedMemoryRows } from "./conversation-memory";
import type { PersonaContext } from "./persona-loader";
import { buildSuggestions, pickSuggestionLocale, type Suggestion } from "./support/suggestions";
import { detectBirthData } from "./support/birth-data-detector";
import { retrieveKnowledge } from "./knowledge/rag";
import { retrieveDomainKnowledge } from "./knowledge/retrieve";
import { claimsNewDraw, contradictsPractice, isSoulUrgePractice, isSoulUrgeReply, soulUrgePractice, soulUrgeReply, SOUL_URGE_COMMAND, isPracticeCalculation, isUnverifiedPersonalClaim, modelCalculationEvidence, practiceCalculation, practiceReply } from "./domain/chat-calculation";
import { record as recordAiMetric } from "./ai-metrics";
import { insertMessage, isoOf, readMessages, requireParticipant, sqliteNow, touchConversation } from "./conversation-store";
import { orchestrateBirthDisclosure, buildOpenerChartEvent, buildProfileUpdate } from "./kundali/orchestrator";
import { buildTarotSSEEvent, drawTarot, restoreTarot, tarotFacts } from "./tarot/orchestrator";
import { classifyTarotIntent, unsupportedTarotDeck } from "./tarot/tarot-deck";
import { attachmentInput, isLocalConsultantInput, isLocalConsultantReply, localConsultantReply,
  localConsultantRequest, localNumerology, omitAttachmentLinks } from "./domain/private-consultant-tools";
import { PersonaEngine } from "./persona-engine";
import { boundaryReply, hasUnsupportedAstrologyClaim, requestBoundary, screenReply } from "./moderation";
import { generateHardcoded } from "./ai-engine/hardcoded-oracle";
import { resolveChatPreferences } from "./support/language";
import { resolveCommunication } from "./support/multilingual";
import { minimizeChatText, redactBirthData } from "./chat-privacy";
import { AIUnavailableError } from "./ai-engine";
import { LocalMockError } from "../../../packages/local-ai/mock";
import { publishToRoom } from "./realtime";
import { awaitingBirthDetails, birthIntakeReply, offersBirthDetails, partialBirthDetails, unknownBirthField } from "./support/astrology-intake";
import { buildPrivateKundali } from "./kundali/private-chart";
import { renderLocalTools } from "./kundali/local-tool-reply";
import {
  chartInterpretationUnavailable, isPrivateChartReply, offlineChartInterpretationEnabled,
  prepareChartInterpretation, privateChartRevision, projectVerifiedChart, renderChartSelection, validateChartSelection,
} from "./kundali/private-interpretation";
import { canUsePrivateChart, classifyPrivateIntake, hasIntakeConflict, hasPrivateChartTool, hasVedicCalculator, missingBirthFields, privateToolkitEnabled,
  privateIntakeReply, privateKundaliEnabled, profileOnlyReply, roomKundaliIntake, sharedAstrologyProfile } from "./kundali/private-intake";
import { birthProfileMatches, profileRevision, readSeekerProfile, saveSeekerProfile, type SeekerProfileRow } from "./seeker-profile";
import { afterProfileWrite } from "./profile-sync";
import { asksForGraphSources, graphLocale, graphSourcesReply, hasCrossTraditionAdvice, hasUnreviewedAttribution, hasUnsupportedGraphClaim,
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
  profileUnavailable?: boolean;
  waitUntil?: (job: Promise<unknown>) => void;
  /** First assistant message, without a synthetic user turn in storage. */
  opener?: boolean;
  turn?: ChatTurn;
  requestStarted?: number;
}

export interface ChatHandlerResult {
  stream: ReadableStream<Uint8Array>;
  userMessageId: string;
  finished: Promise<void>;
}

const MAX_MESSAGE_LENGTH = 4000;
const DEFAULT_CONTEXT_LIMIT = 20;
const PILOT_REFERENCE_DOMAINS: Record<string, string> = { ASTROLOGER: "astrology", TAROT: "tarot", NUMEROLOGIST: "numerology" };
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
          response?: string;
          error?: unknown;
          choices?: Array<{ delta?: { content?: string; refusal?: string }; finish_reason?: string }>;
        };
        if (parsed.error) throw new Error("Provider stream reported an error");
        const choice = parsed.choices?.[0];
        const refusal = choice?.delta?.refusal;
        if (choice?.finish_reason === "content_filter") return { candidate: "", refused: true };
        const content = refusal || choice?.delta?.content || parsed.response;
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

function lastConsultantMessage<T extends { sender_id: string; type: string }>(rows: T[], id: string, type?: string) {
  for (let index = rows.length - 1; index >= 0; index--) {
    const row = rows[index];
    if (row?.sender_id === id && (type === undefined || row.type === type)) return row;
  }
}

function normalizedReply(value: string): string {
  return value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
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
    privateValues = [],
    privateProfile,
    profileUnavailable,
    waitUntil,
    opener = false,
    turn,
    requestStarted = performance.now(),
  } = params;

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

  // Prior context from D1
  const legacyDomain = env.AI_CHAT_DOMAIN_VERSION === "9e-baseline";
  const multilingual = !legacyDomain && env.AI_CHAT_COMMUNICATION_VERSION !== "9f-baseline";
  const legacyMemory = env.AI_CHAT_MEMORY_VERSION === "9d1-baseline";
  const rows = (await readMessages(env, conversationId, contextLimit))
    .filter(({ id }) => id !== turn?.userMessageId);
  const priorMessages = legacyMemory ? rows : scopedMemoryRows(rows, conversationId, userId, persona.userId, Date.now());
  const isAstrologer = persona.category === "ASTROLOGER";
  const seekerTurns = priorMessages.filter(({ sender_id }) => sender_id === userId);
  const previousSeeker = seekerTurns.at(-1)?.content;
  const detectedBoundary = requestBoundary(trimmed, previousSeeker, multilingual);
  const previousAssistant = lastConsultantMessage(priorMessages, persona.userId);
  const localRequest = !opener && !detectedBoundary && !isMemoryReset(trimmed)
    ? localConsultantRequest(persona.category, trimmed, previousSeeker, previousAssistant?.content) : undefined;

  const soulCommand = !legacyDomain && isSoulUrgePractice(trimmed);
  const birthRedaction = redactBirthData(trimmed);
  const priya = privateKundaliEnabled(env, persona.id);
  const sharedProfile = sharedAstrologyProfile(env, persona.category);
  const chartTool = hasPrivateChartTool(env, persona.id, persona.category);
  const privateKundali = priya || sharedProfile;
  const phase3 = env.AI_CHAT_SHARED_PROFILE === "v1";
  const intakeState = privateKundali && !opener ? await roomKundaliIntake(env, conversationId, userId) : null;
  const intake = privateKundali && !opener
    ? classifyPrivateIntake(trimmed, intakeState, birthRedaction.disclosed, privateToolkitEnabled(env)) : null;
  const offer = !privateKundali && isAstrologer && !opener && !detectedBoundary && offersBirthDetails(trimmed);
  const awaiting = !privateKundali && isAstrologer && !opener && awaitingBirthDetails(seekerTurns.map(({ content }) => content));
  const unknown = awaiting && !detectedBoundary && unknownBirthField(trimmed);
  const partial = !offer && !unknown && !detectedBoundary
    ? partialBirthDetails(trimmed, birthRedaction, awaiting, privateProfile) : undefined;
  const possibleBirth = phase3 || privateKundali || soulCommand || opener || partial ? null : detectBirthData(trimmed);
  const genderQuestion = isAstrologer && /\b(?:are you (?:a )?(?:girl|boy|male|female|man|woman)|(?:what is|what's) your gender|(?:tum|aap) (?:ladki|ladka|ladke|ladkiyan))\b|(?:तुम|आप)\s+(?:लड़की|लड़का|पुरुष|महिला)/iu.test(trimmed);
  const birthValues = possibleBirth ? [possibleBirth.placeName] : [];
  const hiddenDisclosure = phase3 && !privateKundali && (birthRedaction.disclosed || Boolean(detectBirthData(trimmed)));
  const storedUserText = localRequest?.kind === "numerology" ? localRequest.safeRequest
    : localRequest || attachmentInput.test(trimmed) || intake?.sensitive || hiddenDisclosure ? "[private]" : offer ? trimmed : unknown ? "Birth detail unavailable." : partial ? "[private]"
    : soulCommand ? SOUL_URGE_COMMAND : birthRedaction.disclosed
    ? minimizeChatText(birthRedaction.text, birthValues) : trimmed;

  // Persist the user turn (skipped for the proactive opener — there is no
  // human turn to record, only the assistant's chart-grounded greeting).
  const userMsgId = turn?.userMessageId ?? crypto.randomUUID();
  if (!opener) {
    const userStamp = sqliteNow();
    const inserted = turn ? await insertTurnUser(env, turn, conversationId, userId, storedUserText, userStamp) : true;
    if (inserted === null) throw new ChatTurnConflict();
    if (!turn) await insertMessage(env, {
      id: userMsgId,
      conversationId,
      senderId: userId,
      content: storedUserText,
      type: "text",
      createdAt: userStamp,
    });
    if (inserted) {
      await touchConversation(env, conversationId, storedUserText);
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

  const privateText = minimizeChatText(storedUserText, privateValues);
  const reset = !legacyMemory && isMemoryReset(trimmed);
  const excluded = new Set<string>();
  for (const [index, message] of seekerTurns.entries()) {
    const previous = seekerTurns[index - 1];
    const boundary = requestBoundary(message.content, previous?.content, multilingual);
    if (boundary || detectBirthData(message.content) || (!legacyDomain && (isPracticeCalculation(message.content) || isSoulUrgePractice(message.content)))) excluded.add(message.id);
    if (boundary === "crisis" && previous && !requestBoundary(message.content, undefined, multilingual)) excluded.add(previous.id);
  }
  const eligiblePreferenceTurns = legacyMemory ? seekerTurns : seekerTurns.filter(({ id }) => !excluded.has(id));
  const sanitizedSeeker = new Map<string, string>();
  const preferenceTurns = (reset ? [] : eligiblePreferenceTurns).slice(-12)
    .map(({ id, content }) => {
      const safe = minimizeChatText(content, privateValues);
      sanitizedSeeker.set(id, safe);
      return safe;
    })
    .filter((content) => legacyMemory || allowMemoryText(content));
  const preferences = multilingual
    ? resolveCommunication(localRequest || offer || genderQuestion || unknown || intake?.kind === "start" ? trimmed : privateText,
      preferenceTurns, localRequest ? "en" : "hinglish", isAstrologer)
    : resolveChatPreferences(privateText, preferenceTurns);
  const { language } = preferences;
  const validAstrology = (text: string) => !isAstrologer
    || (!isUnverifiedPersonalClaim(text) && !hasUnsupportedAstrologyClaim(text));
  const practice = !legacyDomain && !detectedBoundary && persona.category === "NUMEROLOGIST"
    ? practiceCalculation(privateText, multilingual) : undefined;
  const soul = soulCommand && !detectedBoundary && persona.category === "NUMEROLOGIST"
    ? soulUrgePractice(trimmed) : undefined;
  const birth = !reset && !detectedBoundary && !practice ? possibleBirth : null;
  const containsBirthDetails = Boolean(birth && (!legacyDomain || birth.confidence !== "low"));
  const noPublicText = !privateText.replace(/\[private\]|[\p{P}\s]/gu, "");
  const localBoundary = detectedBoundary ?? (reset ? "memoryReset" : opener || genderQuestion ? "identity"
    : localRequest || attachmentInput.test(trimmed) || intake || offer || unknown || partial ? "private"
    : noPublicText && birthRedaction.disclosed ? "chartInputsUnavailable"
      : containsBirthDetails || noPublicText || (soulCommand && !soul) ? "private" : undefined);
  const lastTarotIntent = previousSeeker && classifyTarotIntent(previousSeeker, false, multilingual);
  const justDiscussedSpread = previousAssistant?.type === "tarot_spread"
    || lastTarotIntent === "follow-up";
  const requestedTarot = localBoundary || practice || soul ? "none" : classifyTarotIntent(privateText, justDiscussedSpread, multilingual);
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

  const calculation = legacyDomain || soulCommand || localBoundary || practice ? undefined : modelCalculationEvidence(privateText,
    previousSeeker === undefined ? undefined : sanitizedSeeker.get(seekerTurns.at(-1)!.id) ?? minimizeChatText(previousSeeker, privateValues), persona.category, Boolean(tarotContext), multilingual);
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
          ...(privateKundali || hiddenDisclosure || localRequest || hideAttachment ? { userMessageContent: storedUserText } : {}) });

        let chartUnavailable = false;
        let hasChart = false;
        let hasProfileUpdate = false;
        let privateChartResult: { profile: SeekerProfileRow; chart: NonNullable<Awaited<ReturnType<typeof buildPrivateKundali>>> } | undefined;
        if (opener) {
          const event = privateKundali
            ? (canUsePrivateChart(env, persona.id, persona.category, privateProfile ?? null)
                ? await buildPrivateKundali(env, userId, privateProfile ?? null, persona.id) : null)
            : phase3 || !hasVedicCalculator(persona.id) ? null : await buildOpenerChartEvent(env, userId);
          if (event) {
            hasChart = true;
            if (privateKundali && privateProfile && "provenance" in event && "node" in event.provenance) {
              privateChartResult = { profile: privateProfile, chart: event as NonNullable<Awaited<ReturnType<typeof buildPrivateKundali>>> };
            } else write(event);
          }
        } else if (birth && containsBirthDetails && hasVedicCalculator(persona.id)) {
          const events = await orchestrateBirthDisclosure(env, userId, birth, waitUntil);
          chartUnavailable = !events.some((event) => "type" in event && event.type === "kundali_chart");
          hasChart = !chartUnavailable;
          hasProfileUpdate = events.some((event) => "profileUpdated" in event);
          for (const event of events) write(event);
        }
        if (tarot) write(buildTarotSSEEvent(tarot));

        let attempts: CallAIResult["attempts"] = [];
        let finalText = soul && !localBoundary ? soulUrgeReply(soul, language)
          : practice && !localBoundary ? practiceReply(practice, language)
          : boundaryReply(chartUnavailable ? "chartInputsUnavailable" : localBoundary ?? "unavailable", language);
        let suggestions: Suggestion[] = [];
        let interpretationRevision: string | undefined;
        let groundedInterpretation = false;
        let personalProfile: SeekerProfileRow | undefined;
        if (localRequest?.kind === "numerology") {
          const result = localNumerology(localRequest, persona.id, privateProfile, language);
          finalText = result.text;
          personalProfile = result.profile ?? undefined;
        } else if (localRequest) finalText = localConsultantReply(localRequest, persona.id, language);
        if (deniedTarot) finalText = !isTarot ? localConsultantReply({ kind: "out-of-scope", text: "" }, persona.id, language)
          : language === "en" ? "This tool draws Rider–Waite–Smith cards only. I can discuss other decks without drawing them."
          : language === "hi" || language === "mixed" ? "यह टूल केवल Rider–Waite–Smith कार्ड निकालता है। दूसरे डेक पर चर्चा कर सकते हैं।"
            : "Yeh tool sirf Rider–Waite–Smith cards draw karta hai. Dusre decks par baat kar sakte hain.";
        if (isAstrologer && localBoundary === "identity") {
          const name = /^[\p{L}\p{M} .'-]{1,60}$/u.test(persona.name) ? persona.name : undefined;
          finalText = language === "en" ? `I'm ${name ? name + ", " : ""}a Zeal AI consultant for astrology. I don't have a gender.`
            : language === "hi" || language === "mixed"
              ? `मैं ${name ? name + ", " : ""}Zeal की AI ज्योतिष गाइड हूँ। मेरा कोई जेंडर नहीं है।`
              : `Main ${name ? name + ", " : ""}Zeal ki AI astrology guide hoon. Mera gender nahi hai.`;
        }
        if (privateKundali && reset && intakeState) await roomKundaliIntake(env, conversationId, userId, null);
        if (intake && !localRequest && !attachmentInput.test(trimmed) && !detectedBoundary && !reset && !genderQuestion) {
          let profile = privateProfile ?? null;
          if (intake.kind === "cancel") {
            await roomKundaliIntake(env, conversationId, userId, null);
            finalText = privateIntakeReply(profile, language, "cancel");
          } else if (intake.kind === "private" || intake.kind === "unsupported") {
            finalText = intake.kind === "private" ? boundaryReply("private", language)
              : chartInterpretationUnavailable(language, true);
          } else if (intake.kind === "other" || intake.kind === "form") {
            if (intake.kind === "other" && intakeState) await roomKundaliIntake(env, conversationId, userId, null);
            finalText = privateIntakeReply(profile, language, intake.kind);
          } else if (intake.kind === "start" && intake.interpretation?.tools?.every(tool => tool === "unsupported")) {
            finalText = language === "en" ? "That calculation is not available in the verified private tools."
              : language === "hi" || language === "mixed" ? "यह गणना सत्यापित निजी टूल में उपलब्ध नहीं है।"
                : "Yeh calculation verified private tools mein available nahi hai.";
          } else if (!chartTool && intake.kind === "start" && !offersBirthDetails(trimmed)) {
            finalText = profileOnlyReply(language, "unsupported");
          } else if (profileUnavailable || profile?.consultant_consent === 0) {
            if (intakeState) await roomKundaliIntake(env, conversationId, userId, null);
            finalText = profileUnavailable ? privateIntakeReply(profile, language, "failed")
              : privateIntakeReply(profile, language, "consent");
          } else {
            const interpretation = intake.kind === "start" ? intake.interpretation : intakeState?.interpretation;
            let conflict = false;
            let saved = false;
            if (intake.kind === "fields" && Object.keys(intake.patch).length) {
              // Only fill gaps against the exact birth input snapshot we checked.
              conflict = hasIntakeConflict(profile, intake.patch)
                || (sharedProfile && intakeState?.revision !== profileRevision(profile));
              const patch = missingBirthFields(profile, intake.patch);
              if (!conflict && Object.keys(patch).length) {
                if (sharedProfile) patch.consultant_consent = 1;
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
            const chart = chartAllowed && complete && !conflict && !(intake.kind === "fields" && intake.invalid)
              ? await buildPrivateKundali(env, userId, profile, persona.id, interpretation?.transitDate) : null;
            if (chart && profile) {
              await roomKundaliIntake(env, conversationId, userId, "ready", interpretation, profileRevision(profile));
              const offlineInterpretation = offlineChartInterpretationEnabled(env);
              const localInterpretation = privateToolkitEnabled(env);
              const wantsInterpretation = interpretation && intake.kind !== "continue" && (offlineInterpretation || localInterpretation);
              let interpreted: string | undefined;
              if (wantsInterpretation && localInterpretation) {
                const western = chart.provenance.method === "western-tropical-whole-sign";
                if (interpretation.tools || western) {
                  const tools = interpretation.tools ?? (interpretation.division === 9 ? ["d9"] : ["western"]);
                  const graph = await retrieveConsultantGraph(env, persona.id, privateText);
                  const rendered = renderLocalTools(chart, { ...interpretation, tools }, language, graph?.evidence[0]?.title);
                  if (screenReply(rendered, persona, multilingual)) interpreted = rendered;
                } else {
                  const evidence = projectVerifiedChart(chart, interpretation);
                  if (evidence) {
                    const rendered = renderChartSelection(evidence, evidence.facts.slice(0, 2), language);
                    if (screenReply(rendered, persona, multilingual)) interpreted = rendered;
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
                      if (screenReply(rendered, persona, multilingual)) interpreted = rendered;
                    }
                  } catch {
                    // Invalid, refused and unavailable responses share a local fallback.
                  }
                }
              }
              const revision = turn ? await privateChartRevision(profile, turn.id) : undefined;
              const current = await readSeekerProfile(env, userId);
              hasChart = birthProfileMatches(current, profile);
              if (hasChart) {
                privateChartResult = { profile, chart };
                interpretationRevision = revision;
              }
              if (hasChart && interpreted) {
                groundedInterpretation = true;
                provider = localInterpretation ? "local" : "mock";
                finalText = interpreted;
              } else {
                finalText = !hasChart ? privateIntakeReply(profile, language, "failed")
                  : wantsInterpretation ? chartInterpretationUnavailable(language)
                  : privateIntakeReply(profile, language, "ready");
              }
            } else if (conflict || complete) {
              if (conflict && sharedProfile) await roomKundaliIntake(env, conversationId, userId, null);
              finalText = !conflict && !chartTool ? profileOnlyReply(language, saved ? "saved" : "available")
                : privateIntakeReply(profile, language, conflict ? "conflict"
                : !chartAllowed ? "consent" : "failed");
            } else {
              await roomKundaliIntake(env, conversationId, userId, "pending", interpretation, profileRevision(profile));
              finalText = !chartTool && intake.kind === "start" ? profileOnlyReply(language, "start")
                : !chartTool && saved && intake.kind === "fields" && !intake.invalid ? profileOnlyReply(language, "saved")
                : privateIntakeReply(profile, language, saved ? "saved" : intake.kind === "start" ? "start" : "saved",
                intake.kind === "fields" ? intake.invalid : undefined);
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
          if (chart) { hasChart = true; write(chart); }
          finalText = birthIntakeReply(profile, language, unknown ? "unknown" : chart ? "ready" : offer ? "offer"
            : profile && partial && Object.keys(partial).length ? "saved" : "unresolved");
        }

        const previousTopic = previousSeeker ? minimizeChatText(previousSeeker, privateValues) : undefined;
        const graphAskSources = asksForGraphSources.test(privateText);
        const graphFollowUp = /^(?:(?:your |the |what are your )?(?:sources?|citations?|references?|fuentes|fontes|स्रोत|مصادر)[?!.।\s]*$|and\b|then\b|what about\b|why\b|how so\b|aur\b|phir\b|kyun\b|और|फिर|क्यों)/iu.test(privateText.trim());
        const graph = !localBoundary && !legacyDomain ? await retrieveConsultantGraph(env, persona.id, privateText,
          graphFollowUp ? previousTopic : undefined) : undefined;
        const graphLanguage = graph && (graphLocale(graph.languages, privateText)
          ?? (graphFollowUp && previousTopic ? graphLocale(graph.languages, previousTopic) : undefined));
        if (graph && graphAskSources) finalText = graphSourcesReply(graph, language, graphLanguage);
        const arjun = persona.id === "ai-astro-arjun";
        const arjunUnsupported = arjun
          && /\b(?:kp|krishnamurti|sublords?|sub[- ]lords?|nadi)\b/iu.test(privateText)
          && /\b(?:my|calculate|compute|give|find|name|exact|offer|tool|mera|meri|mere|batao|nikalo)\b|मेरी|मेरा|मेरे|गणना/iu.test(privateText);
        const kpLimit = language === "en" ? "I can explain KP cusps and sub-lords, but this chat cannot calculate them or verify personal Nadi timing."
          : language === "hi" || language === "mixed"
            ? "मैं KP कस्प और सब-लॉर्ड समझा सकता हूँ। इस चैट में उनकी गणना या व्यक्तिगत नाड़ी समय की पुष्टि उपलब्ध नहीं है।"
            : "Main KP cusps aur sub-lords samjha sakta hoon. Is chat mein inki calculation ya personal Nadi timing verify nahi kar sakta.";
        if (!localBoundary && arjunUnsupported) finalText = kpLimit;
        if (!localBoundary && !deniedTarot && !practice && !soul && !(graph && graphAskSources) && !arjunUnsupported && !cancelled.signal.aborted) {
          const label = language === "hi" || language === "mixed" ? "जवाब तैयार हो रहा है…"
            : language === "roman-hi" ? "Jawaab taiyar ho raha hai…" : "Preparing a reply…";
          write({ stage: { index: 0, key: "preparing-reply", label, total: 1 } });
          const t0 = performance.now();
          const signal = AbortSignal.any([cancelled.signal, AbortSignal.timeout(RESPONSE_DEADLINE_MS)]);
          try {
            // Boundary turns and private data never enter provider history.
            let omitReply = false;
            const history = priorMessages.flatMap((message) => {
              const fromSeeker = message.sender_id === userId;
              if (!fromSeeker && message.sender_id !== persona.userId) return [];
              const raw = message.content;
              if (attachmentInput.test(raw) || isLocalConsultantInput(raw) || isLocalConsultantReply(raw) || !fromSeeker && isPrivateChartReply(raw)) return [];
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
                : allowMemoryText(content) && !isMemoryReset(content)
                  && (fromSeeker || !LOCAL_RESET_REPLIES.includes(content));
              if (fromSeeker) omitReply = !keep;
              return keep ? [{ role: fromSeeker ? "user" as const : "assistant" as const, content }] : [];
            });
            const memory = legacyMemory ? undefined : buildConversationMemory(history, privateText, tarotIntent === "follow-up", multilingual, isAstrologer);
            const messages = PersonaEngine.buildMessages({
              contract: privateKundali || isTarot ? { ...persona, systemPrompt: persona.systemPrompt
                + (privateKundali ? "\nAfter the room opener, continue the conversation without reintroducing yourself unless asked who you are." : "")
                + (isTarot ? "\nThe supplied deck is Rider–Waite–Smith. Use the exact cards, positions, and orientations. Treat editorial meanings as symbolic prompts. Do not claim a draw from another deck or make predictions." : "") } : persona,
              consultantId: persona.id, history: memory?.history ?? history, memory, request: privateText, preferences, tarotIntent,
              tarot: tarotContext && tarotFacts(tarotContext),
              references: legacyDomain ? retrieveKnowledge(privateText, persona.category, 2, persona.specialties,
                persona.pilotVersion ? PILOT_REFERENCE_DOMAINS[persona.category] : undefined) : [],
              domainKnowledge: legacyDomain || graph ? undefined
                : retrieveDomainKnowledge(privateText, persona.category, persona.specialties, persona.lineage ?? "", multilingual, persona.managed?.knowledge),
              communicationCategory: multilingual ? persona.category : undefined,
              calculation, graph, graphLanguage, compact: !legacyDomain && multilingual && !legacyMemory,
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
              onEvent: (event) => {
                if (event.type !== "provider:attempt") return;
                attemptsStarted++;
                if (event.attempt > 0) retryCount++;
              },
            }), signal);
            provider = result.provider;
            attempts = result.attempts;
            const { candidate, refused } = await readCandidate(result.response, signal, () => {
              upstreamFirst ??= performance.now();
              chunks += 1;
            });
            upstreamEnded = performance.now();
            providerCompleted = true;
            outputTokens = estimateTokens([{ role: "assistant", content: candidate }]);
            const screeningStart = performance.now();
            const passesScreen = Boolean(candidate && screenReply(candidate, persona, multilingual));
            if (passesScreen) {
              if (arjun && /\b(?:i (?:can|will) (?:calculate|compute|verify)|your [^.]{0,24}(?:sub[- ]?lord|kp cusp) is)\b[^.!?]{0,48}(?:\b(?:kp|sub[- ]?lords?|nadi|mars|venus|saturn|mercury|jupiter|moon|sun|rahu|ketu)\b)/iu.test(candidate)) {
                provider = "local";
                finalText = kpLimit;
              } else if (graph && (hasUnreviewedAttribution(candidate) || hasUnsupportedGraphClaim(candidate)
                || hasCrossTraditionAdvice(persona.id, candidate))) {
                provider = "local";
                finalText = boundaryReply("blocked", language);
              } else if (isTarot && (hasUnsupportedAstrologyClaim(candidate)
                || /\b(?:drew|drawn from|pulled from|used)\b[^.!?]{0,40}\b(?:marseille|thoth|lenormand|oracle|osho)\b/iu.test(candidate))) {
                provider = "local";
                finalText = boundaryReply("blocked", language);
              } else if (!validAstrology(candidate) || (!refused && !legacyDomain && (isUnverifiedPersonalClaim(candidate)
                || (persona.category === "TAROT" && !tarot && claimsNewDraw(candidate))))) {
                provider = "local";
                finalText = boundaryReply("calculationUnavailable", language);
              } else if (!refused && calculation?.status === "verified" && contradictsPractice(calculation, candidate)) {
                provider = "local";
                finalText = practiceReply(calculation, language);
              } else {
                finalText = minimizeChatText(candidate, privateValues) || boundaryReply("blocked", language);
                if (privateKundali && finalText.includes("[private]")) finalText = boundaryReply("private", language);
                const previousReply = lastConsultantMessage(priorMessages, persona.userId)?.content;
                if (previousReply && normalizedReply(previousReply) === normalizedReply(finalText)) {
                  finalText = isAstrologer
                    ? language === "hi" || language === "mixed" ? "ठीक है।"
                      : language === "en" ? "I understand." : "Theek hai."
                    : generateHardcoded({
                    personaName: persona.name,
                    personaCategory: persona.category,
                    systemPrompt: persona.systemPrompt,
                    userMessage: privateText,
                    locale: language === "hi" ? "hi" : language === "roman-hi" || language === "hinglish" ? "hi-en" : "en",
                  });
                  provider = "local-diversified";
                }
                if (!persona.pilotVersion && !refused && !/^(?:as an ai|i (?:can(?:not|['’]t)|won['’]t|am unable))/i.test(candidate)) {
                  suggestions = buildSuggestions(persona.category, finalText, pickSuggestionLocale(trimmed));
                }
              }
            } else {
              provider = "local";
              if (candidate || refused) finalText = boundaryReply("blocked", language);
            }
            validationMs += performance.now() - screeningStart;
          } catch (error) {
            if (error instanceof AIUnavailableError) {
              attempts = error.attempts;
              if (error.policyRejected) finalText = boundaryReply("blocked", language);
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
          write({ stageDone: true });
        }

        if (cancelled.signal.aborted) return;
        const finalValidationStarted = performance.now();
        if (!finalText.trim() || !screenReply(finalText, persona, multilingual) || (!groundedInterpretation && !validAstrology(finalText))) {
          groundedInterpretation = false;
          interpretationRevision = undefined;
          finalText = boundaryReply(validAstrology(finalText) ? "blocked" : "calculationUnavailable", language);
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
        const contentForStorage = () => tarot
          ? "<!--tarot:" + JSON.stringify({ spread: tarot.spread, spreadName: tarot.spreadName, cards: tarot.cards }) + "-->\n" + finalText
          : finalText;
        const discardChart = () => {
          privateChartResult = undefined;
          hasChart = false;
          if (!opener) finalText = chartInterpretationUnavailable(language);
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
        if (privateChartResult && !birthProfileMatches(await readSeekerProfile(env, userId), privateChartResult.profile)) discardChart();
        if (personalProfile && !birthProfileMatches(await readSeekerProfile(env, userId), personalProfile)) discardNumerology();
        if (turn) {
          const persist = () => {
            const guardedProfile = privateChartResult?.profile ?? personalProfile;
            return completeChatTurn(env, turn, conversationId, persona.userId, contentForStorage(), tarot ? "tarot_spread" : "text", stamp,
            { provider, hasChart, hasProfileUpdate,
              ...(privateKundali || hiddenDisclosure ? {
                privateKundali, privateBirthDisclosure: storedUserText === "[private]",
              } : {}),
              ...(localRequest || hideAttachment ? { displayUserContent: storedUserText } : {}),
              ...(interpretationRevision ? { interpretationRevision, interpretationLanguage: language } : {}),
              ...(personalProfile ? { personalProfileRevision: profileRevision(personalProfile) } : {}),
              suggestions: suggestions.length ? suggestions : undefined },
              guardedProfile ? { userId, revision: profileRevision(guardedProfile) } : undefined);
          };
          if (!(await persist())) {
            if (personalProfile) discardNumerology();
            else discardChart();
            await persist();
          }
        } else await insertMessage(env, {
          id: assistantId, conversationId, senderId: persona.userId,
          content: contentForStorage(), type: tarot ? "tarot_spread" : "text", createdAt: stamp,
        });
        await touchConversation(env, conversationId, groundedInterpretation ? "Private chart interpretation"
          : localRequest ? "Private consultant reply" : finalText);
        if (privateChartResult && !birthProfileMatches(await readSeekerProfile(env, userId), privateChartResult.profile)) discardChart();
        if (personalProfile && !birthProfileMatches(await readSeekerProfile(env, userId), personalProfile)) discardNumerology();
        if (privateChartResult) write(privateChartResult.chart);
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
          attempts: attemptsStarted, screening_ms: validationMs,
          total_ms: generationStarted === undefined || upstreamEnded === undefined ? 0 : upstreamEnded - generationStarted,
          request_total_ms: performance.now() - requestStarted, context_ms: contextMs, validation_ms: validationMs,
          upstream_ms: generationStarted === undefined || upstreamEnded === undefined ? null : upstreamEnded - generationStarted,
          upstream_first_chunk_ms: generationStarted === undefined || upstreamFirst === undefined ? null : upstreamFirst - generationStarted,
          prompt_bytes: promptBytes, estimated_input_tokens: inputTokens, estimated_output_tokens: outputTokens,
          output_budget: outputBudget, retries: retryCount, delivered, provider_completed: providerCompleted,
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
