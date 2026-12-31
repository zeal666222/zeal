import { managedConfiguration } from "./training/release";
import type { TrainingConfig } from "./training/config";
import type { Env } from "./env";
import { AI_IDENTITY, PersonaEngine } from "./persona-engine";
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

export async function loadPersona(
  env: Env,
  consultantId: string,
): Promise<PersonaContext | null> {
  let row = await env.DB.prepare(
    `SELECT id, name, category, bio, specialties, languages, persona,
            is_paid, per_minute_rate, safety_level,
            banned_patterns, is_active, location, country,
            religion, lineage, native_language, gender
     FROM ai_consultant WHERE id = ? AND is_active = 1`
  ).bind(consultantId).first<ConsultantRow>();

  // Fallback to Supabase AIConsultant so newly created consultants (not yet synced to D1) can chat immediately.
  if (!row && env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      const baseUrl = env.SUPABASE_URL.trim().replace(/\/+$/, "");
      const url = `${baseUrl}/rest/v1/AIConsultant?id=eq.${encodeURIComponent(consultantId)}&isActive=eq.true&select=*&limit=1`;
      const res = await fetch(url, {
        headers: {
          apikey: env.SUPABASE_SERVICE_ROLE_KEY.trim(),
          Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY.trim()}`,
        },
      });
      if (res.ok) {
        const list = (await res.json()) as Array<Record<string, unknown>>;
        const sup = list[0];
        if (sup && typeof sup.id === "string") {
          row = {
            id: sup.id,
            name: String(sup.name ?? "AI Consultant"),
            category: String(sup.category ?? "ASTROLOGER"),
            bio: typeof sup.bio === "string" ? sup.bio : "",
            specialties: JSON.stringify(Array.isArray(sup.specialties) ? sup.specialties : []),
            languages: JSON.stringify(Array.isArray(sup.languages) ? sup.languages : ["English"]),
            persona: typeof sup.persona === "string"
              ? sup.persona
              : typeof sup.systemPrompt === "string"
                ? sup.systemPrompt
                : null,
            is_paid: sup.isPaid ? 1 : 0,
            per_minute_rate: Number(sup.perMinuteRate ?? 0),
            safety_level: "STANDARD",
            banned_patterns: "[]",
            is_active: 1,
            location: typeof sup.location === "string" ? sup.location : null,
            country: null,
            religion: null,
            lineage: null,
            native_language: null,
            gender: null,
          };
        }
      }
    } catch {
      console.warn("[persona-loader] Supabase fallback lookup failed");
    }
  }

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
      pilotVersion: env.AI_CHAT_PERSONA_PILOT_VERSION,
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
