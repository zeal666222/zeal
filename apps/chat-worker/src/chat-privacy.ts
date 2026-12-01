// Structured intake, chart summaries and attachments stay within Zeal. This
// redacts common identifiers in optional conversation text before model egress.
// Free-form text can still be sensitive and requires an approved destination.
const PERSONAL_TEXT: RegExp[] = [
  /<!--tarot:[\s\S]*?-->/giu,
  /!?\[[^\]\r\n]*\]\(\s*[^)\r\n]+\)/gu,
  /(?:https?:\/\/|www\.)[^\s<>"']+/giu,
  /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/giu,
  /\b[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\b/giu,
  /(?<!\p{N})\+?\p{N}(?:[\s().-]*\p{N}){6,}(?!\p{N})/gu,
  /\b\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}\b/gu,
  /\b\d{1,2}:\d{2}(?::\d{2})?\b/gu,
  /\b(?:my name is|my (?:email|address|phone(?: number)?) is|i (?:was born|live) (?:in|at|on)|dob\s*[:=]|mera naam(?: hai)?)\s+[^.!?\n;,]+/giu,
  /मेरा नाम\s+[^।.!?\n;,]+/gu,
];

export function minimizeChatText(text: string, privateValues: readonly (string | null | undefined)[] = []): string {
  let result = text;
  const values = [...new Set(privateValues.map((value) => value?.trim()))]
    .filter((value): value is string => Boolean(value && value.length >= 2))
    .sort((a, b) => b.length - a.length);
  for (const value of values) {
    if (!result.toLowerCase().includes(value.toLowerCase())) continue;
    const pattern = value.replace(/[.*+?^\${}()|[\]\\]/g, "\\$&");
    result = result.replace(new RegExp(pattern, "giu"), "[private]");
  }
  for (const pattern of PERSONAL_TEXT) result = result.replace(pattern, "[private]");
  return result.trim();
}
