// apps/admin/app/api/consultant/availability/route.ts
import {NextResponse} from "next/server";
import {requireUserAPI} from "@/lib/auth/api-guard";
import {z} from "zod";

export const dynamic = "force-dynamic";

const DAYS = ["monday","tuesday","wednesday","thursday","friday","saturday","sunday"] as const;
const TimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const BlockSchema = z.object({ start: TimeSchema, end: TimeSchema })
  .refine((b) => b.end > b.start, { message: "end must be after start" });
const DateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const AvailabilityMapSchema = z.object({
  monday: z.array(BlockSchema).max(10).optional(),
  tuesday: z.array(BlockSchema).max(10).optional(),
  wednesday: z.array(BlockSchema).max(10).optional(),
  thursday: z.array(BlockSchema).max(10).optional(),
  friday: z.array(BlockSchema).max(10).optional(),
  saturday: z.array(BlockSchema).max(10).optional(),
  sunday: z.array(BlockSchema).max(10).optional(),
  blockedDates: z.array(DateSchema).max(365).optional(),
});
const AvailabilitySchema = z.object({
  availability: AvailabilityMapSchema.optional(),
  bufferMinutes: z.number().int().min(0).max(120).optional(),
}).strict();

function unavailable(code: string) {
  console.error("[consultant-availability] Schedule query failed", { code });
  return NextResponse.json({ error: "Your schedule is temporarily unavailable." }, { status: 503 });
}

function missingBuffer(error: { code: string; message: string } | null) {
  return Boolean(error && ["42703", "PGRST204"].includes(error.code) &&
    error.message.includes("bufferMinutes"));
}

export async function GET() {
  const guard = await requireUserAPI();
  if (!guard.ok) return guard.response;
  const { userId, admin, role, isImpersonatingAI } = guard;
  if (role !== "CLIENT_ADMIN" || isImpersonatingAI) {
    return NextResponse.json({ error: "NOT_CONSULTANT" }, { status: 403 });
  }

  const { data: c, error } = await admin
    .from("Consultant").select("availability, bufferMinutes").eq("userId", userId).maybeSingle();
  if (missingBuffer(error)) {
    const schedule = await admin.from("Consultant").select("availability")
      .eq("userId", userId).maybeSingle();
    if (schedule.error) return unavailable(schedule.error.code);
    if (!schedule.data) return NextResponse.json({ error: "NOT_CONSULTANT" }, { status: 403 });
    return NextResponse.json({ availability: schedule.data.availability ?? {}, bufferMinutes: null });
  }
  if (error) return unavailable(error.code);
  if (!c) return NextResponse.json({ error: "NOT_CONSULTANT" }, { status: 403 });

  return NextResponse.json({
    availability: c.availability ?? {},
    bufferMinutes: c.bufferMinutes ?? 10,
  });
}

export async function PUT(req: Request) {
  const guard = await requireUserAPI();
  if (!guard.ok) return guard.response;
  const { userId, admin, role, isImpersonatingAI } = guard;
  if (role !== "CLIENT_ADMIN" || isImpersonatingAI) {
    return NextResponse.json({ error: "NOT_CONSULTANT" }, { status: 403 });
  }

  let body: unknown;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }

  const parsed = AvailabilitySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({
      error: parsed.error.issues[0]?.message || "Invalid",
      path: parsed.error.issues[0]?.path,
    }, { status: 400 });
  }

  const { data: consultant, error: consultantError } = await admin
    .from("Consultant").select("id").eq("userId", userId).maybeSingle();
  if (consultantError) return unavailable(consultantError.code);
  if (!consultant) return NextResponse.json({ error: "NOT_CONSULTANT" }, { status: 403 });

  const patch: Record<string, unknown> = {};
  if (parsed.data.availability !== undefined) patch.availability = parsed.data.availability;
  if (parsed.data.bufferMinutes !== undefined) patch.bufferMinutes = parsed.data.bufferMinutes;

  const { data: updated, error } = await admin
    .from("Consultant").update(patch).eq("id", consultant.id).eq("userId", userId)
    .select(parsed.data.bufferMinutes === undefined ? "availability" : "availability, bufferMinutes").single();

  if (missingBuffer(error)) {
    return NextResponse.json({ error: "Session buffers are unavailable. Reload before saving your schedule." }, { status: 409 });
  }
  if (error) return unavailable(error.code);
  return NextResponse.json(updated);
}
