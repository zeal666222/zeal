import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUserAPI } from "@/lib/auth/api-guard";
import { resolveEffectiveUser } from "@/lib/auth/impersonation-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const SubscriptionSchema = z.object({
  endpoint: z
    .string()
    .trim()
    .url()
    .max(2048)
    .refine((value) => value.startsWith("https://"), "Push endpoint must use HTTPS"),
  expirationTime: z.number().finite().nullable().optional(),
  keys: z.object({
    p256dh: z.string().trim().min(16).max(256),
    auth: z.string().trim().min(8).max(128),
  }),
});

const DeleteSchema = z.object({
  endpoint: z.string().trim().url().max(2048),
});

function isVapidConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() &&
    process.env.VAPID_PRIVATE_KEY?.trim() &&
    process.env.VAPID_SUBJECT?.trim(),
  );
}

export async function GET() {
  const guard = await requireUserAPI();
  if (!guard.ok) return guard.response;
  const { userId, admin } = guard;

  const { data, error } = await admin
    .from("PushSubscription")
    .select("endpoint, updatedAt")
    .eq("userId", userId);

  if (error) {
    return NextResponse.json({ error: "Push subscriptions unavailable" }, { status: 503 });
  }

  return NextResponse.json(
    {
      configured: isVapidConfigured(),
      count: data?.length ?? 0,
      subscriptions: ((data ?? []) as Array<{ endpoint: string; updatedAt: string | null }>).map((row) => ({
        endpoint: row.endpoint,
        updatedAt: row.updatedAt,
      })),
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function POST(req: Request) {
  const guard = await requireUserAPI();
  if (!guard.ok) return guard.response;
  const { userId, admin } = guard;
  const identity = await resolveEffectiveUser(userId, guard.role);
  if (identity.status === "unavailable") {
    return NextResponse.json({ error: "Impersonation service unavailable" }, { status: 503 });
  }
  if (identity.impersonating) {
    return NextResponse.json(
      { error: "Push subscriptions cannot be modified during impersonation", code: "IMPERSONATION_SENSITIVE_ACTION_BLOCKED" },
      { status: 403 },
    );
  }

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = SubscriptionSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid subscription payload" },
      { status: 422 },
    );
  }

  const { endpoint, keys, expirationTime } = parsed.data;
  const { data: existing, error: lookupError } = await admin
    .from("PushSubscription")
    .select("id, userId")
    .eq("endpoint", endpoint)
    .maybeSingle();

  if (lookupError) {
    return NextResponse.json({ error: "Could not save subscription" }, { status: 503 });
  }
  if (existing && existing.userId !== userId) {
    return NextResponse.json({ error: "Subscription belongs to another account" }, { status: 409 });
  }

  const now = new Date().toISOString();
  const expirationIso =
    typeof expirationTime === "number" ? new Date(expirationTime).toISOString() : null;
  const userAgent = req.headers.get("user-agent")?.slice(0, 255) ?? null;

  const { error } = await admin.from("PushSubscription").upsert(
    {
      userId,
      endpoint,
      p256dh: keys.p256dh,
      auth: keys.auth,
      expirationTime: expirationIso,
      userAgent,
      updatedAt: now,
    },
    { onConflict: "endpoint" },
  );

  if (error) {
    return NextResponse.json({ error: "Could not save subscription" }, { status: 503 });
  }

  return NextResponse.json({ ok: true, configured: isVapidConfigured() });
}

export async function DELETE(req: Request) {
  const guard = await requireUserAPI();
  if (!guard.ok) return guard.response;
  const { userId, admin } = guard;
  const identity = await resolveEffectiveUser(userId, guard.role);
  if (identity.status === "unavailable") {
    return NextResponse.json({ error: "Impersonation service unavailable" }, { status: 503 });
  }
  if (identity.impersonating) {
    return NextResponse.json(
      { error: "Push subscriptions cannot be modified during impersonation", code: "IMPERSONATION_SENSITIVE_ACTION_BLOCKED" },
      { status: 403 },
    );
  }

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = DeleteSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid endpoint" },
      { status: 422 },
    );
  }

  const { error } = await admin
    .from("PushSubscription")
    .delete()
    .eq("endpoint", parsed.data.endpoint)
    .eq("userId", userId);

  if (error) {
    return NextResponse.json({ error: "Could not remove subscription" }, { status: 503 });
  }

  return NextResponse.json({ ok: true });
}
