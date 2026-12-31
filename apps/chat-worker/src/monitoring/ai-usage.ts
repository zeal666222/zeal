// Best-effort persistent AI usage telemetry writer for Cloudflare chat-worker.
// Inserts directly into public."AIUsageMetric" via Supabase PostgREST using service_role.
// Never throws, never blocks chat responses, and never logs credentials.

export interface WorkerAiUsageSample {
  provider: string;
  consultantId?: string | null;
  model?: string | null;
  ttftMs: number;
  totalMs: number;
  tpotMs?: number;
  cacheHit?: boolean;
  isError: boolean;
}

export interface AiUsageEnv {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
}

export async function recordWorkerAiUsage(
  env: AiUsageEnv,
  sample: WorkerAiUsageSample,
): Promise<void> {
  const baseUrl = env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!baseUrl || !serviceKey) return;

  try {
    const res = await fetch(`${baseUrl}/rest/v1/AIUsageMetric`, {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({
        provider: sample.provider || "groq",
        consultantId: sample.consultantId ?? null,
        model: sample.model ?? null,
        ttftMs: Math.max(0, Math.round(sample.ttftMs)),
        totalMs: Math.max(0, Math.round(sample.totalMs)),
        tpotMs: Math.max(0, Math.round(sample.tpotMs ?? 0)),
        cacheHit: Boolean(sample.cacheHit),
        isError: Boolean(sample.isError),
      }),
    });
    if (!res.ok) {
      console.warn(`[ai-usage] insert failed: HTTP ${res.status}`);
    }
  } catch (err) {
    console.warn("[ai-usage] insert error:", err instanceof Error ? err.message : "unknown");
  }
}
