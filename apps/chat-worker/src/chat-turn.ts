import { PROFILE_REPLY, profileReply, renderProfileReply, PROFILE_REPLY_UNAVAILABLE, isLegacyProfileReply } from "./kundali/profile-reply";
import type { Env } from "./env";
import { isoOf, type MessageRow } from "./conversation-store";
import { buildOpenerChartEvent, buildProfileUpdate } from "./kundali/orchestrator";
import { chartInterpretationUnavailable, isPrivateChartReply, privateChartRevision } from "./kundali/private-interpretation";
import { chartConsentReply } from "./kundali/turn-intent";
import type { ConversationLanguage } from "./support/multilingual";
import { buildPrivateKundali } from "./kundali/private-chart";
import { WESTERN_CHART_VERSION, type ChartTradition } from "./kundali/chart-tradition";
import { canUsePrivateChart, hasVedicCalculator, roomChartConsent } from "./kundali/private-intake";
import { profileRevision, readSeekerProfile } from "./seeker-profile";
import { buildTarotSSEEvent, restoreTarot } from "./tarot/orchestrator";
import type { Suggestion } from "./support/suggestions";

export interface ChatTurn {
  id: string;
  userMessageId: string;
  assistantMessageId: string;
  lease: string;
}

interface Completion {
  provider: string;
  hasChart: boolean;
  hasProfileUpdate: boolean;
  privateKundali?: boolean;
  privateBirthDisclosure?: boolean;
  displayUserContent?: string;
  personalProfileRevision?: number;
  interpretationRevision?: string;
  interpretationLanguage?: ConversationLanguage;
  suggestions?: Suggestion[];
  excludedDivisions?: number[];
  /** Dual-tradition rooms: the tradition(s) the reply was calculated in; a replay rebuilds each or reports it stale. */
  chartTraditions?: ChartTradition[];
  /** The method(s) the reply's snapshot(s) were calculated with. Absent on turns completed before Phase 3B. */
  chartMethods?: string[];
  /** WESTERN_CHART_VERSION the reply was read from; absent before Phase 3B. */
  westernChartVersion?: number;
  /** The chart-consent change this turn recorded (BUG-001). */
  consentDecision?: "refuse" | "grant";
}

const LEASE_MS = 120_000; // Longer than the Worker generation deadline.
export const CLIENT_TURN_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
export class ChatTurnConflict extends Error {}

export async function claimChatTurn(env: Env, room: string, owner: string, clientId: string, opener: boolean) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([room, owner, clientId.toLowerCase()])));
  const id = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const turn: ChatTurn = { id, userMessageId: `turn-user-${id}`, assistantMessageId: `turn-ai-${id}`, lease: crypto.randomUUID() };
  const now = Date.now();
  const claimed = await env.DB.prepare(
    `INSERT INTO ai_chat_turn (id, conversation_id, opener, lease_token, expires_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET lease_token = excluded.lease_token, expires_at = excluded.expires_at
     WHERE ai_chat_turn.opener = excluded.opener AND completion IS NULL AND ai_chat_turn.expires_at <= ?`,
  ).bind(id, room, Number(opener), turn.lease, now + LEASE_MS, now).run();
  if (claimed.meta.changes === 1) return { status: "claimed" as const, turn };
  const current = await env.DB.prepare("SELECT opener, completion FROM ai_chat_turn WHERE id = ?")
    .bind(id).first<{ opener: number; completion: string | null }>();
  if (current && current.opener !== Number(opener)) return { status: "conflict" as const };
  if (!current?.completion) return { status: "busy" as const };
  return { status: "complete" as const, turn, completion: JSON.parse(current.completion) as Completion };
}

export async function releaseChatTurn(env: Env, turn: ChatTurn) {
  await env.DB.prepare("UPDATE ai_chat_turn SET expires_at = 0 WHERE id = ? AND lease_token = ? AND completion IS NULL")
    .bind(turn.id, turn.lease).run();
}

export async function insertTurnUser(env: Env, turn: ChatTurn, room: string, owner: string, content: string, stamp: string, type = "text") {
  const inserted = await env.DB.prepare(
    `INSERT INTO message (id, conversation_id, sender_id, content, type, created_at)
     VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`,
  ).bind(turn.userMessageId, room, owner, content, type, stamp).run();
  if (inserted.meta.changes === 1) return true;
  const original = await env.DB.prepare("SELECT content FROM message WHERE id = ?")
    .bind(turn.userMessageId).first<{ content: string }>();
  return original?.content === content ? false : null;
}

export async function completeChatTurn(
  env: Env, turn: ChatTurn, room: string, sender: string, content: string, type: string, stamp: string, completion: Completion,
  chartGuard?: { userId: string; revision: number },
) {
  const guard = chartGuard ? chartGuard.revision === -1
    ? " AND NOT EXISTS (SELECT 1 FROM seeker_profile WHERE user_id = ?)"
    : " AND EXISTS (SELECT 1 FROM seeker_profile WHERE user_id = ? AND revision = ?)" : "";
  const args = chartGuard ? chartGuard.revision === -1 ? [chartGuard.userId] : [chartGuard.userId, chartGuard.revision] : [];
  const [inserted, updated] = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO message (id, conversation_id, sender_id, content, type, created_at)
       SELECT ?, ?, ?, ?, ?, ? WHERE EXISTS (
         SELECT 1 FROM ai_chat_turn WHERE id = ? AND lease_token = ? AND completion IS NULL
       )${guard}`,
    ).bind(turn.assistantMessageId, room, sender, content, type, stamp, turn.id, turn.lease, ...args),
    env.DB.prepare("UPDATE ai_chat_turn SET completion = ?, expires_at = 0 WHERE id = ? AND lease_token = ? AND completion IS NULL" + guard)
      .bind(JSON.stringify(completion), turn.id, turn.lease, ...args),
  ]);
  if (chartGuard && inserted?.meta.changes === 0 && updated?.meta.changes === 0) return false;
  if (inserted?.meta.changes !== 1) throw new Error("Chat turn lease lost");
  return true;
}

export async function replayChatTurn(env: Env, owner: string, room: string, turn: ChatTurn, completion: Completion, opener: boolean) {
  const row = await env.DB.prepare(
    "SELECT id, conversation_id, sender_id, content, type, created_at FROM message WHERE id = ? AND conversation_id = ?",
  ).bind(turn.assistantMessageId, room).first<MessageRow>();
  if (!row) throw new Error("Completed chat message missing");
  // BUG-001: a retried turn that read the saved profile or a chart (a chart reply, a saved-details recall, a profile
  // update or a disclosure) replays nothing private once the room has refused consent: not the stored reply, which
  // carries the calculated placements, and no chart or profile event. Only the consent reply is returned.
  // The turn that recorded a refusal answered without the saved profile ("Understood. I won't use…"): its stored reply
  // is replayed as it is. It still carries privateKundali (an astrologer room), which alone must not swap in the
  // "You haven't given permission…" reply (production retest prod-t1, Z01-04).
  const refusalTurn = completion.consentDecision === "refuse";
  const privateTurn = completion.hasChart || completion.hasProfileUpdate || (!refusalTurn && completion.privateKundali === true)
    || completion.privateBirthDisclosure === true || completion.interpretationRevision !== undefined
    || completion.personalProfileRevision !== undefined || row.type === PROFILE_REPLY
    || isLegacyProfileReply(row.content) || isPrivateChartReply(row.content);
  // A retried grant never re-grants, and once the room is refused again its replay no longer says consent was given.
  if ((privateTurn || completion.consentDecision === "grant") && await roomChartConsent(env, room, owner)) {
    const content = chartConsentReply("refused", completion.interpretationLanguage ?? "en");
    const message = { id: row.id, senderId: row.sender_id, content, createdAt: isoOf(row.created_at) };
    return sseStream([
      ...(opener ? [] : [{ userMessageId: turn.userMessageId, ...(completion.displayUserContent !== undefined
        ? { userMessageContent: completion.displayUserContent } : completion.privateBirthDisclosure ? { userMessageContent: "[private]" } : {}) }]),
      { type: "chart_consent", refused: true },
      { delta: content },
      { done: true, provider: "local", attempts: [], message, fullText: content, suggestions: [] },
    ]);
  }
  const separated = row.type === PROFILE_REPLY ? profileReply(row.content) : undefined;
  const tarot = separated?.tarot ? restoreTarot(separated.tarot + "\n")
    : row.type === "tarot_spread" ? restoreTarot(row.content) : undefined;
  const interpretedProfile = completion.interpretationRevision ? await readSeekerProfile(env, owner) : null;
  const staleRevision = completion.interpretationRevision && (!interpretedProfile
    || await privateChartRevision(interpretedProfile, turn.id) !== completion.interpretationRevision);
  const chartProfile = completion.hasChart && completion.privateKundali && !staleRevision
    ? interpretedProfile ?? await readSeekerProfile(env, owner) : null;
  const traditions = completion.chartTraditions?.length ? completion.chartTraditions : [undefined];
  const charts = completion.hasChart && !staleRevision ? completion.privateKundali
    ? canUsePrivateChart(env, row.sender_id, "ASTROLOGER", chartProfile)
      ? await Promise.all(traditions.map((tradition) =>
        buildPrivateKundali(env, owner, chartProfile, row.sender_id, undefined, completion.excludedDivisions, tradition))) : [null]
    : [hasVedicCalculator(row.sender_id) ? await buildOpenerChartEvent(env, owner) : null] : [null];
  // A reply replays its chart only when every snapshot it was read from still verifies with the same method and, for a
  // Western chart, the same calculation version. Replies stored before Phase 3B carry neither: their Western charts
  // used the old houses and obliquity, so they are stale; the Vedic calculation did not change and still replays.
  const methods = charts.flatMap((built) => built && "provenance" in built && "method" in built.provenance ? [built.provenance.method as string] : []);
  const methodChanged = (completion.chartMethods !== undefined && completion.chartMethods.join() !== methods.join())
    || (methods.some((method) => method.startsWith("western-")) && completion.westernChartVersion !== WESTERN_CHART_VERSION);
  const chart = charts.every(Boolean) && !methodChanged ? charts[0] : null;
  const stalePersonal = completion.personalProfileRevision !== undefined
    && profileRevision(await readSeekerProfile(env, owner)) !== completion.personalProfileRevision;
  const stale = staleRevision || (completion.interpretationRevision && completion.hasChart && !chart) || stalePersonal;
  const profile = completion.hasProfileUpdate ? await readSeekerProfile(env, owner) : null;
  const recallProfile = separated && (separated.recall || separated.chartFirst) ? await readSeekerProfile(env, owner) : null;
  const content = stalePersonal ? "Your saved profile changed. Please authorize a new calculation."
    : stale ? chartInterpretationUnavailable(completion.interpretationLanguage ?? "en")
    : row.type === PROFILE_REPLY ? separated ? renderProfileReply(separated, recallProfile) : PROFILE_REPLY_UNAVAILABLE
    : isLegacyProfileReply(row.content) ? PROFILE_REPLY_UNAVAILABLE
    : tarot ? row.content.replace(/^<!--tarot:[^\n]*?-->\n/u, "") : row.content;
  const message = { id: row.id, senderId: row.sender_id, content, createdAt: isoOf(row.created_at) };
  const events = [
    ...(opener ? [] : [{ userMessageId: turn.userMessageId, ...(completion.displayUserContent !== undefined
      ? { userMessageContent: completion.displayUserContent } : completion.privateBirthDisclosure ? { userMessageContent: "[private]" } : {}) }]),
    ...(profile && !completion.privateKundali ? [buildProfileUpdate(profile)] : []),
    ...(chart ? [chart] : []),
    ...(tarot ? [buildTarotSSEEvent(tarot)] : []),
    { delta: content },
    { done: true, provider: stale ? "local" : completion.provider, attempts: [], message, fullText: content, suggestions: completion.suggestions },
  ];
  return sseStream(events);
}

function sseStream(events: unknown[]) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("")));
      controller.close();
    },
  });
}
