import type { Env } from "../env";
import { loadConversation, requireParticipant } from "../conversation-store";
import { birthProfileMatches, profileRevision, readSeekerProfile } from "../seeker-profile";
import { buildPrivateKundali } from "./private-chart";
import { privateKundaliEnabled } from "./private-intake";
import { projectVerifiedChart } from "./private-interpretation";
import type { InterpretationIntent } from "./interpretation-intent";

/** Prepare approved evidence only. No route or provider transport calls this preflight. */
export async function prepareApprovedChartEvidence(env: Env, scope: {
  userId: string; roomId: string; consultantId: string; consentId: string;
  policyId: string; model: string; transport: string; intent: InterpretationIntent;
}) {
  try {
    const { userId, roomId, consultantId, consentId, policyId, model, transport, intent } = scope;
    if (intent.tools || !privateKundaliEnabled(env, consultantId) || transport !== "cfBinding" || !model ||
        model !== env.CF_AI_MODEL || !env.AI_CHAT_APPROVED_PROVIDERS?.split(",").map(x => x.trim()).includes(transport + ":" + model)) return null;
    if (!await requireParticipant(env, roomId, userId)) return null;
    const room = await loadConversation(env, roomId);
    if (room?.user_id !== userId || room.ai_consultant_id !== consultantId) return null;
    const profile = await readSeekerProfile(env, userId);
    if (!profile || profile.consultant_consent === 0) return null;
    const receiptIsCurrent = async () => {
      const now = Date.now();
      const grant = await env.DB.prepare(`
        SELECT 1 AS allowed FROM chart_egress_consent c JOIN chart_egress_approval a USING(policy_id)
        WHERE c.id = ? AND c.user_id = ? AND c.room_id = ? AND c.consultant_id = ? AND c.profile_revision = ?
          AND c.division = ? AND c.policy_id = ? AND a.transport = ? AND a.model = ?
          AND c.revoked_at IS NULL AND a.revoked_at IS NULL AND c.granted_at <= ?
          AND c.expires_at > ? AND a.expires_at > ?
      `).bind(consentId, userId, roomId, consultantId, profileRevision(profile), intent.division, policyId,
        transport, model, now, now, now).first<{allowed: number}>();
      return grant?.allowed === 1 && birthProfileMatches(await readSeekerProfile(env, userId), profile);
    };
    if (!await receiptIsCurrent()) return null;
    const chart = await buildPrivateKundali(env, userId, profile);
    // External selectors need no fine position or period precision.
    const projection = chart && projectVerifiedChart(chart, { ...intent, degrees: false });
    if (!projection || new TextEncoder().encode(JSON.stringify(projection)).length > 1200 || !await receiptIsCurrent()) return null;
    return projection;
  } catch {
    return null;
  }
}
