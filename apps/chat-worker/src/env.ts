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
  AI_CHAT_PRIVATE_KUNDALI?: string;
  AI_CHAT_SHARED_PROFILE?: string;
  AI_CHART_INTERPRETATION_MODE?: string;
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
