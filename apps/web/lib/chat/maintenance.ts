import "server-only";

export const HUMAN_CHAT_MAINTENANCE_CODE = "HUMAN_CHAT_MAINTENANCE";
export const HUMAN_CHAT_MAINTENANCE_MESSAGE = "Human Chat is temporarily paused for maintenance. Please try again later.";

export function isHumanChatMaintenanceEnabled() {
  return process.env.HUMAN_CHAT_MAINTENANCE === "true";
}

export function humanChatMaintenanceResponse() {
  return isHumanChatMaintenanceEnabled() ? Response.json({
    error: HUMAN_CHAT_MAINTENANCE_MESSAGE,
    code: HUMAN_CHAT_MAINTENANCE_CODE,
  }, { status: 503, headers: { "Cache-Control": "private, no-store" } }) : null;
}
