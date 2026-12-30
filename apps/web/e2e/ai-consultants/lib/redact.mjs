// Removes credential-like material from anything written to reports or logs.
const RULES = [
  [/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{8,}/g, "[REDACTED_JWT]"],
  [/\b(sk|rk|pk)[-_](?:live|test|proj|ant)?[-_]?[A-Za-z0-9_-]{16,}/g, "[REDACTED_KEY]"],
  [/\bsb_(?:secret|publishable)_[A-Za-z0-9_-]+/g, "[REDACTED_KEY]"],
  [/\brzp_(?:live|test)_[A-Za-z0-9]+/g, "[REDACTED_KEY]"],
  [/\b(sb-[a-z0-9]+-auth-token(?:\.\d+)?)=[^;\s]+/gi, "$1=[REDACTED]"],
  [/\b(access_token|refresh_token|authorization|cookie|apikey|api_key|password)(["']?\s*[:=]\s*["']?)[^"'\s,;}]+/gi, "$1$2[REDACTED]"],
  [/\bBearer\s+[A-Za-z0-9._-]{16,}/g, "Bearer [REDACTED]"],
];
export function redact(value) {
  if (value == null) return value;
  if (typeof value === "string") return RULES.reduce((s, [re, rep]) => s.replace(re, rep), value);
  if (Array.isArray(value)) return value.map(redact);
  if (typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, /^(cookies?|authorization|password|token|access_?token|refresh_?token|id_?token|api_?key|apikey|secret|storageState|headers)$/i.test(k) ? "[REDACTED]" : redact(v)]));
  return value;
}
