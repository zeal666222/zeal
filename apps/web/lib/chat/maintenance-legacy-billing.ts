import "server-only";
import { createAdminClient } from "@zeal/database/server";
import { humanChatMaintenanceResponse } from "./maintenance";

// The shared billing routes also serve AI and booked calls. Use the durable
// session type, with the same ownership rules as those routes.
export async function legacyHumanChatBillingMaintenance(
  sessionId: string,
  userId: string,
  allowConsultant = false,
) {
  const maintenance = humanChatMaintenanceResponse();
  if (!maintenance) return null;

  const admin = createAdminClient();
  const query = admin.from("CallSession").select("userId, consultantId")
    .eq("id", sessionId).eq("isAI", false).is("bookingId", null).not("conversationId", "is", null);
  const { data: session, error } = await (allowConsultant ? query : query.eq("userId", userId)).maybeSingle();
  if (error) return maintenance;
  if (!session) return null;
  if (session.userId === userId) return maintenance;
  if (!allowConsultant || !session.consultantId) return null;

  const { data: consultant, error: lookupError } = await admin.from("Consultant").select("id")
    .eq("id", session.consultantId).eq("userId", userId).maybeSingle();
  return lookupError || consultant ? maintenance : null;
}
