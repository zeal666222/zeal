// apps/web/app/api/billing/instamojo/route.ts
// REPURPOSED: creates a Razorpay order for a booking.
import { NextResponse } from "next/server";
import { createAdminClient, createServerClientFromCookies } from "@zeal/database/server";
import { createRazorpayOrder, getPublicKeyId, hasRazorpayCredentials } from "@/lib/wallet/instamojo";
import { feeRate, getPlatformSettings } from "@/lib/config/platform-settings";
import { isPaymentMaintenance, paymentMaintenanceResponse } from "@/lib/config/payment-maintenance";
import { isVapidConfigured } from "@/lib/notifications/web-push";
import { sendPushToUser } from "@/lib/notifications/web-push-provider";
import { z } from "zod";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const BodySchema = z.object({
  consultantId: z.string().uuid(),
  scheduledAt: z.string().datetime(),
  durationMinutes: z.number().int().min(15).max(240),
  serviceType: z.enum(["chat", "audio", "video", "physical"]).default("chat"),
});

export async function POST(req: Request) {
  if (isPaymentMaintenance()) return paymentMaintenanceResponse();
  const supabase = await createServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let raw: unknown;
  try { raw = await req.json(); } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = BodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 422 });
  }
  const { consultantId, scheduledAt, durationMinutes, serviceType } = parsed.data;

  const admin = createAdminClient();

  const { data: consultantRaw, error: lookupError } = await admin
    .from("Consultant")
    .select('id, "userId", "perMinuteRate", "chatRate", "audioRate", "videoRate", "physicalRate", "isActive", status')
    .eq("id", consultantId)
    .maybeSingle();

  if (lookupError) return NextResponse.json({ error: "Consultant lookup is unavailable" }, { status: 503 });
  if (!consultantRaw) {
    return NextResponse.json({ error: "Consultant not found" }, { status: 404 });
  }
  const c = consultantRaw as {
    id: string;
    userId: string | null;
    perMinuteRate: number;
    chatRate: number | null;
    audioRate: number | null;
    videoRate: number | null;
    physicalRate: number | null;
    isActive: boolean;
    status: string;
  };
  if (!c.isActive || c.status !== "VERIFIED") {
    return NextResponse.json({ error: "Consultant unavailable" }, { status: 404 });
  }

  const rateMap: Record<string, number> = {
    chat: Number(c.chatRate ?? c.perMinuteRate ?? 50),
    audio: Number(c.audioRate ?? c.perMinuteRate ?? 75),
    video: Number(c.videoRate ?? c.perMinuteRate ?? 100),
    physical: Number(c.physicalRate ?? c.perMinuteRate ?? 150),
  };
  const rate = rateMap[serviceType] ?? Number(c.perMinuteRate ?? 50);
  const amount =
    serviceType === "physical"
      ? rate
      : Math.round((rate * durationMinutes) * 100) / 100;

  const amountPaise = Math.round(amount * 100);
  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
    return NextResponse.json({ error: "This booking does not have a valid checkout price" }, { status: 422 });
  }
  if (!hasRazorpayCredentials()) {
    return NextResponse.json({ error: "Payment service is unavailable" }, { status: 503 });
  }

  const settings = await getPlatformSettings(admin);
  const { data: reservation, error: reservationError } = await admin.rpc("reserve_booking_checkout", {
    p_user_id: user.id, p_consultant_id: consultantId, p_start: scheduledAt,
    p_duration: durationMinutes, p_service: serviceType, p_amount: amountPaise, p_fee_rate: feeRate(settings),
  });
  if (reservationError || !reservation) {
    return NextResponse.json({ error: "Could not reserve the booking. Please retry." }, { status: 503 });
  }
  if (reservation.state === "ready") {
    const { bookingId, orderId, amount, currency } = reservation;
    return NextResponse.json({ bookingId, orderId, amount, currency, keyId: getPublicKeyId() });
  }
  if (reservation.state !== "reserved") {
    switch (reservation.error) {
      case "slot_conflict":
        return NextResponse.json({ error: "Slot not available" }, { status: 409 });
      case "checkout_pending":
        return NextResponse.json({ error: "A checkout already exists for this request. Check your bookings or contact support before paying again." }, { status: 409 });
      case "consultant_unavailable":
        return NextResponse.json({ error: "Consultant unavailable" }, { status: 404 });
      case "invalid_slot":
        return NextResponse.json({ error: "Invalid booking slot" }, { status: 422 });
      default:
        return NextResponse.json({ error: "Could not reserve the booking" }, { status: 503 });
    }
  }

  const bookingId = reservation.bookingId as string;
  const incomplete = () => NextResponse.json({
    error: "Checkout could not be confirmed. Check your bookings or contact support before paying again.",
  }, { status: 503 });
  let order;
  try {
    order = await createRazorpayOrder({
      amount,
      receipt: `booking_${bookingId.replaceAll("-", "")}`,
      notes: { userId: user.id, purpose: "booking_payment", bookingId, consultantId },
    });
  } catch {
    return incomplete();
  }

  if (!order.id || order.amount !== amountPaise || order.currency !== "INR") return incomplete();

  const { data: stored, error: storeError } = await admin.rpc("record_booking_checkout", {
    p_booking_id: bookingId, p_user_id: user.id, p_order_id: order.id, p_amount: order.amount, p_currency: order.currency,
  });
  if (storeError || stored?.success !== true) return incomplete();

  // Notify the consultant (in-app + Web Push when offline) without blocking checkout.
  if (c.userId) {
    const slotLabel = new Date(scheduledAt).toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      dateStyle: "medium",
      timeStyle: "short",
    });
    const message = `New ${serviceType} booking (${durationMinutes} min) requested for ${slotLabel}.`;
    void (async () => {
      await admin.from("Notification").insert({
        userId: c.userId,
        type: "booking",
        message,
        actorId: user.id,
        read: false,
      });
      if (isVapidConfigured()) {
        await sendPushToUser(admin, c.userId as string, {
          title: "New Booking Request",
          body: message,
          url: "/admin/consultant/bookings",
          tag: `booking-${bookingId}`,
        });
      }
    })().catch((err) => {
      console.warn("[instamojo] consultant booking notification failed:", err);
    });
  }

  return NextResponse.json({
    bookingId, orderId: order.id, amount: order.amount, currency: order.currency, keyId: getPublicKeyId(),
  });
}
