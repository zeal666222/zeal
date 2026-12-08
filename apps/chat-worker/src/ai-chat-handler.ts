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
import { orchestrateBirthDisclosure, buildOpenerChartEvent } from "./kundali/orchestrator";
import { buildTarotSSEEvent, drawTarot, restoreTarot, tarotFacts } from "./tarot/orchestrator";
import { classifyTarotIntent } from "./tarot/tarot-deck";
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
import { saveSeekerProfile, type SeekerProfileRow } from "./seeker-profile";
import { ensureChart } from "./kundali/service";
import { ChatTurnConflict, completeChatTurn, insertTurnUser, type ChatTurn } from "./chat-turn";
import type { EngineEventHandler } from "./ai-engine/types";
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
    opener = false,
    turn,
    requestStarted = performance.now(),
  } = params;

  const trimmed = opener ? "" : content.trim();
  if (!opener && !trimmed) throw new Error("Empty message");
  if (!opener && trimmed.length > MAX_MESSAGE_LENGTH) throw new Error(`Message exceeds ${MAX_MESSAGE_LENGTH} characters`);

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

  const soulCommand = !legacyDomain && isSoulUrgePractice(trimmed);
  const birthRedaction = redactBirthData(trimmed);
  const offer = isAstrologer && !opener && !detectedBoundary && offersBirthDetails(trimmed);
  const awaiting = isAstrologer && !opener && awaitingBirthDetails(seekerTurns.map(({ content }) => content));
  const unknown = awaiting && !detectedBoundary && unknownBirthField(trimmed);
  const partial = !offer && !unknown && !detectedBoundary
    ? partialBirthDetails(trimmed, birthRedaction, awaiting, privateProfile) : undefined;
  const possibleBirth = soulCommand || opener || partial ? null : detectBirthData(trimmed);
  const genderQuestion = isAstrologer && /\b(?:are you (?:a )?(?:girl|boy|male|female|man|woman)|(?:what is|what's) your gender|(?:tum|aap) (?:ladki|ladka|ladke|ladkiyan))\b|(?:तुम|आप)\s+(?:लड़की|लड़का|पुरुष|महिला)/iu.test(trimmed);
  const birthValues = possibleBirth ? [possibleBirth.placeName] : [];
  const storedUserText = offer ? trimmed : unknown ? "Birth detail unavailable." : partial ? "[private]"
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
    ? resolveCommunication(offer || genderQuestion || unknown ? trimmed : privateText, preferenceTurns, "hinglish", isAstrologer)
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
    : offer || unknown || partial ? "private"
    : noPublicText && birthRedaction.disclosed ? "chartInputsUnavailable"
      : containsBirthDetails || noPublicText || (soulCommand && !soul) ? "private" : undefined);
  const latestAssistant = lastConsultantMessage(priorMessages, persona.userId);
  const lastTarotIntent = previousSeeker && classifyTarotIntent(previousSeeker, false, multilingual);
  const justDiscussedSpread = latestAssistant?.type === "tarot_spread"
    || lastTarotIntent === "follow-up";
  const tarotIntent = localBoundary || practice || soul ? "none" : classifyTarotIntent(privateText, justDiscussedSpread, multilingual && persona.category === "TAROT");
  const tarot = tarotIntent === "draw" ? drawTarot(privateText) : undefined;
  const previousSpread = tarotIntent === "follow-up"
    ? lastConsultantMessage(priorMessages, persona.userId, "tarot_spread")
    : undefined;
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
        if (!opener) write({ userMessageId: userMsgId });

        let chartUnavailable = false;
        let hasChart = false;
        let hasProfileUpdate = false;
        if (opener) {
          const event = await buildOpenerChartEvent(env, userId);
          if (event) { hasChart = true; write(event); }
        } else if (birth && containsBirthDetails) {
          const events = await orchestrateBirthDisclosure(env, userId, birth);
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
        if (isAstrologer && localBoundary === "identity") {
          const name = /^[\p{L}\p{M} .'-]{1,60}$/u.test(persona.name) ? persona.name : undefined;
          finalText = language === "en" ? `I'm ${name ? name + ", " : ""}a Zeal AI consultant for astrology. I don't have a gender.`
            : language === "hi" || language === "mixed"
              ? `मैं ${name ? name + ", " : ""}Zeal की AI ज्योतिष गाइड हूँ। मेरा कोई जेंडर नहीं है।`
              : `Main ${name ? name + ", " : ""}Zeal ki AI astrology guide hoon. Mera gender nahi hai.`;
        }
        if (offer || unknown || partial) {
          let profile = privateProfile;
          if (partial && Object.keys(partial).length) profile = await saveSeekerProfile(env, userId, partial);
          const chart = profile?.dob && profile.tob && profile.pob && !unknown
            ? await buildOpenerChartEvent(env, userId) : null;
          if (chart && partial && profile) await ensureChart(env, userId, profile);
          if (chart) { hasChart = true; write(chart); }
          finalText = birthIntakeReply(profile, language, unknown ? "unknown" : chart ? "ready" : offer ? "offer"
            : profile && partial && Object.keys(partial).length ? "saved" : "unresolved");
        }

        if (!localBoundary && !practice && !soul && !cancelled.signal.aborted) {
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
              contract: persona, consultantId: persona.id, history: memory?.history ?? history, memory, request: privateText, preferences, tarotIntent,
              tarot: tarotContext && tarotFacts(tarotContext),
              references: legacyDomain ? retrieveKnowledge(privateText, persona.category, 2, persona.specialties,
                persona.pilotVersion ? PILOT_REFERENCE_DOMAINS[persona.category] : undefined) : [],
              domainKnowledge: legacyDomain ? undefined
                : retrieveDomainKnowledge(privateText, persona.category, persona.specialties, persona.lineage ?? "", multilingual, persona.managed?.knowledge),
              communicationCategory: multilingual ? persona.category : undefined,
              calculation, compact: !legacyDomain && multilingual && !legacyMemory,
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
              if (!validAstrology(candidate) || (!refused && !legacyDomain && (isUnverifiedPersonalClaim(candidate)
                || (persona.category === "TAROT" && !tarot && claimsNewDraw(candidate))))) {
                provider = "local";
                finalText = boundaryReply("calculationUnavailable", language);
              } else if (!refused && calculation?.status === "verified" && contradictsPractice(calculation, candidate)) {
                provider = "local";
                finalText = practiceReply(calculation, language);
              } else {
                finalText = minimizeChatText(candidate, privateValues) || boundaryReply("blocked", language);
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
        if (!finalText.trim() || !screenReply(finalText, persona, multilingual) || !validAstrology(finalText)) {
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
        const msgContent = tarot
          ? "<!--tarot:" + JSON.stringify({ spread: tarot.spread, spreadName: tarot.spreadName, cards: tarot.cards }) + "-->\n" + finalText
          : finalText;
        if (turn) {
          await completeChatTurn(env, turn, conversationId, persona.userId, msgContent, tarot ? "tarot_spread" : "text", stamp,
            { provider, hasChart, hasProfileUpdate, suggestions: suggestions.length ? suggestions : undefined });
        } else await insertMessage(env, {
          id: assistantId, conversationId, senderId: persona.userId,
          content: msgContent, type: tarot ? "tarot_spread" : "text", createdAt: stamp,
        });
        await touchConversation(env, conversationId, finalText);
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
