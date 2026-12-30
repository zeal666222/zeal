import { managedConfiguration } from "./training/release";
import type { TrainingConfig } from "./training/config";
import type { Env } from "./env";
import { AI_IDENTITY, PERSONA_VERSIONS, PersonaEngine } from "./persona-engine";
import { CHAT_SAFETY_INSTRUCTIONS } from "./moderation";

export interface ConsultantRow {
  id: string;
  name: string;
  category: string;
  bio: string | null;
  specialties: string;
  languages: string;
  persona: string | null;
  is_paid: number;
  per_minute_rate: number;
  safety_level: string;
  banned_patterns: string;
  is_active: number;
  location: string | null;
  country: string | null;
  religion: string | null;
  lineage: string | null;
  native_language: string | null;
  gender: string | null;
}

export interface PersonaContext {
  id: string;
  userId: string;
  name: string;
  category: string;
  systemPrompt: string;
  persona: string | null;
  bio: string;
  specialties: string[];
  languages: string[];
  isPaid: boolean;
  perMinuteRate: number;
  safetyLevel: "RELAXED" | "STANDARD" | "STRICT";
  bannedPatterns: string[];
  managed?: TrainingConfig;
  pilotVersion?: ReturnType<typeof PersonaEngine.build>["pilotVersion"];
  personaBytes?: number;
  location: string | null;
  country: string | null;
  religion: string | null;
  lineage: string | null;
  nativeLanguage: string | null;
  gender: "male" | "female" | null;
}

function parseJsonArray(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((item) => typeof item === "string") : [];
  } catch {
    return [];
  }
}

const USER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

/**
 * The persona version AI_CHAT_PERSONA_TEST_SCOPE gives this user, if any. The scope names one supported version and
 * one or more user ids; anything malformed (unknown version, an id that is not a UUID, no ids) gives nobody a persona.
 */
export function scopedPersonaVersion(env: Pick<Env, "AI_CHAT_PERSONA_TEST_SCOPE">, userId?: string | null): string | undefined {
  const scope = env.AI_CHAT_PERSONA_TEST_SCOPE?.trim();
  if (!scope || !userId) return undefined;
  const separator = scope.indexOf(":");
  const version = scope.slice(0, separator);
  const users = scope.slice(separator + 1).split(",").map((id) => id.trim().toLowerCase());
  if (separator < 1 || !(PERSONA_VERSIONS as readonly string[]).includes(version)
    || !users.length || !users.every((id) => USER_ID.test(id))) return undefined;
  return users.includes(userId.trim().toLowerCase()) ? version : undefined;
}

/** `userId` is the signed-in seeker; only the chat turn passes it, so only that path can use a test scope. */
export async function loadPersona(
  env: Env,
  consultantId: string,
  userId?: string,
): Promise<PersonaContext | null> {
  const row = await env.DB.prepare(
    `SELECT id, name, category, bio, specialties, languages, persona,
            is_paid, per_minute_rate, safety_level,
            banned_patterns, is_active, location, country,
            religion, lineage, native_language, gender
     FROM ai_consultant WHERE id = ? AND is_active = 1`
  ).bind(consultantId).first<ConsultantRow>();

  if (!row) return null;

  const managed = await managedConfiguration(env, row.id, row.category);
  const specialties = parseJsonArray(row.specialties);
  const languages = parseJsonArray(row.languages);
  const bannedPatterns = parseJsonArray(row.banned_patterns);

  let contract: ReturnType<typeof PersonaEngine.build>;
  try {
    contract = PersonaEngine.build({
      id: row.id,
      name: row.name,
      category: row.category,
      specialties,
      lineage: row.lineage,
      legacyVoice: row.persona,
      safetyLevel: row.safety_level,
      pilotVersion: env.AI_CHAT_PERSONA_PILOT_VERSION ?? scopedPersonaVersion(env, userId),
    });
  } catch {
    console.error("[persona-loader] PersonaEngine.build failed");
    contract = { systemPrompt: CHAT_SAFETY_INSTRUCTIONS + "\n" + AI_IDENTITY };
  }

  return {
    id: row.id,
    userId: row.id,
    name: row.name,
    category: row.category,
    systemPrompt: contract.systemPrompt,
    persona: row.persona,
    bio: row.bio ?? "",
    specialties,
    languages,
    isPaid: row.is_paid === 1,
    perMinuteRate: row.per_minute_rate ?? 0,
    safetyLevel: (row.safety_level ?? "STANDARD") as PersonaContext["safetyLevel"],
    bannedPatterns,
    pilotVersion: contract.pilotVersion,
    personaBytes: contract.personaBytes,
    managed,
    location: row.location,
    country: row.country,
    religion: row.religion,
    lineage: row.lineage,
    nativeLanguage: row.native_language,
    gender: (row.gender === "male" || row.gender === "female") ? row.gender as "male" | "female" : null,
  };
}
