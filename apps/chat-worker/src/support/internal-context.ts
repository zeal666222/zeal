// Sentences that talk about the prompt's own machinery: the read-only context block, an empty knowledge result, the
// knowledge library's source labels or the hidden instructions (BUG-019: "Yeh data empty hai", "Aapne kuch context
// data bheja hai", "the Zeal Vastu category overview notes…"). The seeker never sees that context, so such a sentence
// is removed from the reply; the rest of the reply stays as written.
const INTERNAL_REFERENCE = new RegExp([
  String.raw`\b(?:read-only )?context data\b`,
  String.raw`\b(?:this|the|that|yeh|ye|yah|is|iss|woh)\s+data\s+(?:is\s+|seems\s+|hai\s+)?(?:empty|khali|blank)\b`,
  String.raw`\bdata\s+(?:empty|khali|blank)\s+hai\b`,
  String.raw`\b(?:category overview|tool scope note|scope note|knowledge graph|editorial (?:profile|focus)|application facts)\b`,
  String.raw`\b(?:supplied|provided|retrieved|attached)\s+(?:context|data|references?|knowledge|excerpts?)\b`,
  String.raw`\bZeal original\b`,
  String.raw`(?:संदर्भ|कॉन्टेक्स्ट)\s*डेटा|डेटा\s+(?:खाली|रिक्त)`,
].join("|"), "iu");

export const mentionsInternalContext = (text: string) => INTERNAL_REFERENCE.test(text.normalize("NFKC"));

/** The reply without sentences about internal context; "" when nothing else remains. */
export function withoutInternalContext(text: string): string {
  if (!mentionsInternalContext(text)) return text;
  return text.split(/\n/u).map((line) => line.split(/(?<=[.!?।])\s+/u)
    .filter((sentence) => !mentionsInternalContext(sentence)).join(" ")).join("\n")
    .replace(/\n{3,}/gu, "\n\n").trim();
}
