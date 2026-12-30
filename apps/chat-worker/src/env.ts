export interface Env {
  DB: D1Database;
  BUCKET: R2Bucket;
  AI: Ai;
  CHAT_GATE: DurableObjectNamespace;
  CHAT_ROOM: DurableObjectNamespace;
  ENVIRONMENT: string;
  ASTRO_WORKER_URL: string;

  // Supabase (secrets)
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  SUPABASE_JWT_SECRET: string;

  // AI provider keys (secrets)
  GROQ_API_KEY: string;
  ZHIPU_API_KEY?: string;
  CF_ACCOUNT_ID: string;
  CF_AI_TOKEN: string;
  CF_AI_MODEL?: string;
  // Exact provider:model entries approved for minimized chat text and its retention.
  // Empty or missing means no model egress.
  AI_CHAT_APPROVED_PROVIDERS?: string;
  AI_PROVIDER_MODE?: string;
  AI_MOCK_SCENARIO?: string;
  // Opt in to the six source-versioned personas with the exact version.
  AI_CHAT_PERSONA_PILOT_VERSION?: string;
  /** Guarded production test: "<persona version>:<user id>[,<user id>…]" gives that version to the named test
   *  accounts only; every other user keeps the default persona. Set as a secret, never in wrangler.toml. */
  AI_CHAT_PERSONA_TEST_SCOPE?: string;
  AI_CHAT_PRIVATE_KUNDALI?: string;
  AI_CHAT_SHARED_PROFILE?: string;
  /** "online" enables consented third-party geocoding; anything else stays offline. */
  AI_CHAT_GEOCODER?: string;
  /** Set by local-mock and live-test configs; requires loopback requests and an isolated D1 marker. */
  RESOURCE_SCOPE?: string;
  /** Live-test only: ISO expiry of the operator's approval (max 7 days ahead). Unset means no provider calls. */
  AI_LIVE_TEST_APPROVED_UNTIL?: string;
  AI_LIVE_TEST_MAX_REQUESTS_PER_DAY?: string;
  AI_LIVE_TEST_MAX_TOKENS_PER_DAY?: string;
  AI_LIVE_TEST_MAX_OUTPUT_TOKENS?: string;
  AI_CHART_INTERPRETATION_MODE?: string;
  /** "approved-v1" enables LLM narration of verified D1/D9 facts; "consultation-v1" instead answers a chart turn with
   *  the one persona call carrying those facts (template as fallback). Both need DB approval + consent receipts. */
  AI_CHART_NARRATION?: string;
  AI_CHART_INTERPRETATION_POLICY?: string;
  AI_CHART_INTERPRETATION_APPROVED_MODEL?: string;
  // Exact legacy mode is reserved for replaying the Phase 9D.2 comparison.
  AI_CHAT_MEMORY_VERSION?: string;
  // Exact legacy version is reserved for separately pinned evaluation replay.
  AI_CHAT_DOMAIN_VERSION?: string;
  AI_CHAT_COMMUNICATION_VERSION?: string;
  AI_TRAINING_MODE?: string;
  AI_TRAINING_BUNDLE_PIN?: string;
  AI_TRAINING_BUNDLE_JSON?: string;
}

export interface JWTPayload {
  sub: string;
  role: string;
  exp: number;
  iat: number;
  aud?: string;
}
