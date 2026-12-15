export const ATTACHMENT_LIMIT = 5;
export const ATTACHMENT_BYTES = 4 * 1024 * 1024;
export const ATTACHMENT_MIMES = ["image/png", "image/jpeg", "image/webp", "text/plain"] as const;
export const ATTACHMENT_PLACEHOLDER = "[Attachment]";

export interface HumanAttachment {
  id: string;
  name: string;
  mime: string;
  size: number;
}

export function humanMessageText(content: string, hasAttachments = false) {
  if (hasAttachments && content === ATTACHMENT_PLACEHOLDER) return "";
  // Historical chat encoded public attachments as Markdown. Keep a marker
  // without linking to it or requesting any message-supplied URL.
  return content.replace(/!?\[[^\]\r\n]*\]\(https?:\/\/[^\s)]+\)/gi, "[Legacy link unavailable]");
}
