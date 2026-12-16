import { screenReply } from "../moderation";
import { profileRevision, type SeekerProfileRow } from "../seeker-profile";
import type { ConversationLanguage } from "../support/multilingual";
import { isSavedProfileReply, savedProfileReply, type RecallField } from "./private-intake";

export const PROFILE_REQUEST = "private_profile_request";
export const PROFILE_REPLY = "private_profile_reply";

export interface ProfileReply {
  recall?: { field: RecallField; revision: number; language: ConversationLanguage };
  answer: string;
  providerText: string;
  chartFirst: boolean;
  chartRevision?: number;
  tarot?: string;
}

function decode(content: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(content);
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

export function profileRequest(content: string) {
  const value = decode(content);
  return typeof value.ownerText === "string" && typeof value.providerText === "string"
    ? { ownerText: value.ownerText, providerText: value.providerText } : undefined;
}

export function profileReply(content: string): ProfileReply | undefined {
  const value = decode(content);
  if (typeof value.answer !== "string" || typeof value.providerText !== "string" || typeof value.chartFirst !== "boolean") return;
  const recall = value.recall as Partial<NonNullable<ProfileReply["recall"]>> | undefined;
  if (recall !== undefined && (!recall || !["date", "time", "place", "all"].includes(recall.field ?? "")
    || !Number.isSafeInteger(recall.revision) || (recall.revision ?? -2) < -1
    || !["en", "hi", "mixed", "hinglish", "roman-hi"].includes(recall.language ?? ""))) return;
  return { answer: value.answer, providerText: value.providerText, chartFirst: value.chartFirst,
    ...(recall ? { recall: recall as NonNullable<ProfileReply["recall"]> } : {}),
    ...(typeof value.chartRevision === "number" && Number.isSafeInteger(value.chartRevision) ? { chartRevision: value.chartRevision } : {}),
    ...(typeof value.tarot === "string" ? { tarot: value.tarot } : {}) };
}

export const PROFILE_REPLY_UNAVAILABLE = "Saved details are unavailable in this reply. Please ask again.";

export function renderProfileReply(reply: ProfileReply, profile: SeekerProfileRow | null) {
  const answer = reply.chartFirst && (profile?.consultant_consent !== 1 || reply.chartRevision !== profileRevision(profile))
    ? "" : reply.answer;
  if (!reply.recall) return answer || PROFILE_REPLY_UNAVAILABLE;
  const { revision, language, field } = reply.recall;
  const rendered = profileRevision(profile) === revision ? savedProfileReply(profile, language, field) : "";
  const lead = rendered && screenReply(rendered, {}) ? rendered : PROFILE_REPLY_UNAVAILABLE;
  if (!answer) return lead;
  return reply.chartFirst ? answer + "\n\n" + lead : lead + "\n\n" + answer;
}

export function ownerProfileMessage(type: string, content: string, profile: SeekerProfileRow | null) {
  if (type === PROFILE_REQUEST) return { type: "text", content: profileRequest(content)?.ownerText ?? "" };
  if (type === PROFILE_REPLY) {
    const reply = profileReply(content);
    const text = reply ? renderProfileReply(reply, profile) : PROFILE_REPLY_UNAVAILABLE;
    return reply?.tarot ? { type: "tarot_spread", content: reply.tarot + "\n" + text } : { type: "text", content: text };
  }
  if (isLegacyProfileReply(content)) return { type: "text", content: PROFILE_REPLY_UNAVAILABLE };
  return { type, content };
}

// Historical replies have no trusted separation. A known private opening anywhere
// in the body makes the entire message ineligible for history or replay.
export const isLegacyProfileReply = (content: string) => content.split("\n").some(isSavedProfileReply);
