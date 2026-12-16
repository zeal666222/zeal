import { NextResponse } from "next/server";
import { createAdminClient } from "@zeal/database/server";
import {withErrorHandler, AppError, ErrorCode} from "@/lib/errors";
import { safeQuery, safeQueryOne } from "@/lib/infra/guards";
import {generateSlots} from "@/lib/scheduling";
import {z} from "zod";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const QuerySchema = z.object({
  consultantId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  durationMinutes: z.coerce.number().int().min(5).max(240).default(30),
});

interface BookingRow {
  scheduledAt: string;
  durationMinutes: number;
}

interface ConsultantAvailability {
  availability: unknown;
  bufferMinutes: number | null;
}

export const GET = withErrorHandler(async (req: Request) => {
  const url = new URL(req.url);
  const params = QuerySchema.parse({
    consultantId: url.searchParams.get("consultantId"),
    date: url.searchParams.get("date"),
    durationMinutes: url.searchParams.get("durationMinutes") || "30",
  });

  // These tables are private. Return derived slots after checking consultant eligibility.
  const admin = createAdminClient();

  const consultant = await safeQueryOne<ConsultantAvailability>(
    admin
      .from("Consultant")
      .select("availability, bufferMinutes")
      .eq("id", params.consultantId)
      .eq("isActive", true)
      .eq("status", "VERIFIED")
      .maybeSingle(),
    "bookings.availability.consultant",
  );

  if (!consultant) {
    throw new AppError("Consultant not available", 404, ErrorCode.NOT_FOUND);
  }

  const targetDate = new Date(params.date + "T00:00:00");
  const dayEnd = new Date(targetDate);
  dayEnd.setDate(dayEnd.getDate() + 1);

  const rows = await safeQuery<BookingRow[]>(
    admin
      .from("Booking")
      .select("scheduledAt, durationMinutes")
      .eq("consultantId", params.consultantId)
      .in("status", ["PENDING", "PENDING_PAYMENT", "CONFIRMED", "IN_PROGRESS"])
      .gte("scheduledAt", targetDate.toISOString())
      .lt("scheduledAt", dayEnd.toISOString()),
    "bookings.availability.bookings",
  );
  const existingBookings = rows.map((b) => ({
    scheduledAt: new Date(b.scheduledAt),
    durationMinutes: b.durationMinutes,
  }));

  const result = generateSlots({
    availability: consultant.availability,
    date: targetDate,
    durationMinutes: params.durationMinutes,
    bufferMinutes: consultant.bufferMinutes ?? 10,
    existingBookings,
  });

  return NextResponse.json({
    date: params.date,
    slots: result.slots.map((s) => ({
      start: s.start.toISOString(),
      end: s.end.toISOString(),
      available: s.available,
    })),
    hasAvailability: result.hasAvailability,
  });
});
