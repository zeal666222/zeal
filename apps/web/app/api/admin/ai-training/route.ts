import { NextResponse } from "next/server";
import { requireAdminAPI } from "@/lib/auth/api-guard";
import { TRAINING_CONTRACT } from "../../../../../chat-worker/src/training/config";
import { TrainingStore, TrainingError } from "@/lib/admin/ai-training/store";

import { PERSISTENT_TRAINING_MODE, SupabaseTrainingRepository } from "@/lib/admin/ai-training/repository";

export const dynamic = "force-dynamic";
const json = (value: unknown, status = 200) => NextResponse.json(value, {
  status, headers: { "Cache-Control": "private, no-store" },
});

async function authorize(request: Request) {
  if (process.env.NODE_ENV !== "development")
    throw new TrainingError(404, "Local training workspace is disabled");
  if (process.env.AI_TRAINING_MODE !== PERSISTENT_TRAINING_MODE)
    throw new TrainingError(503, "Set AI_TRAINING_MODE=9l-supabase-v1 for a development database and restart Next.js.");
  if (request.headers.has("x-act-as-user-id") || request.headers.has("x-act-as-ai-id"))
    throw new TrainingError(403, "Impersonation is unavailable here");
  if (/^Bearer\s+zeal_ak_/iu.test(request.headers.get("authorization") ?? ""))
    throw new TrainingError(403, "Training requires a named administrator session");
  const guard = await requireAdminAPI("SUPER_ADMIN");
  if (!guard.ok) throw new TrainingError(guard.response.status, "Admin authorization required");
  if (guard.isImpersonating || guard.isImpersonatingAI || guard.apiKeyScopes != null || guard.role !== "SUPER_ADMIN") throw new TrainingError(403, "Super admin required");
  const { data, error } = await guard.admin.from("User").select("role").eq("id", guard.userId).maybeSingle();
  if (error || data?.role !== "SUPER_ADMIN") throw new TrainingError(403, "Canonical admin role required");
  // The server-only client is the RPC trust boundary. Request JSON never supplies the actor.
  const rpc = guard.admin.rpc.bind(guard.admin) as unknown as ConstructorParameters<typeof SupabaseTrainingRepository>[0];
  return { actor: { id: guard.userId, role: "SUPER_ADMIN" as const }, store: new TrainingStore(new SupabaseTrainingRepository(rpc)) };
}

async function boundedJson(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    throw new TrainingError(415, "JSON is required");
  const origin = request.headers.get("origin");
  if (request.headers.get("sec-fetch-site") === "cross-site" || (origin && origin !== new URL(request.url).origin))
    throw new TrainingError(403, "Request origin rejected");
  const reader = request.body?.getReader();
  if (!reader) throw new TrainingError(422, "Request body required");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let body = "";
  let bytes = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 64_000) throw new TrainingError(413, "Request is too large");
      body += decoder.decode(value, { stream: true });
    }
    return JSON.parse(body + decoder.decode()) as unknown;
  } catch (error) {
    if (error instanceof TrainingError) throw error;
    throw new TrainingError(422, "Invalid JSON body");
  } finally {
    await reader.cancel().catch(() => {});
  }
}

function safeError(error: unknown) {
  return error instanceof TrainingError ? json({ error: error.message }, error.status)
    : json({ error: "Local training operation failed" }, 500);
}

export async function GET(request: Request) {
  try {
    const { actor, store } = await authorize(request);
    const result = await store.dashboard(actor, new URL(request.url).searchParams.get("consultant") ?? undefined);
    return json({ ...result, persistence: "database", localPublicationEnabled: process.env.AI_TRAINING_LOCAL_PUBLICATION === TRAINING_CONTRACT });
  } catch (error) { return safeError(error); }
}

export async function POST(request: Request) {
  try {
    const { actor, store } = await authorize(request);
    const body = await boundedJson(request);
    return json(await store.mutate(actor, body, process.env.AI_TRAINING_LOCAL_PUBLICATION === TRAINING_CONTRACT));
  } catch (error) { return safeError(error); }
}
