import { NextResponse } from "next/server";
import { createAdminClient } from "@zeal/database/server";
import { isPaymentMaintenance, paymentMaintenanceResponse } from "@/lib/config/payment-maintenance";

export async function decideBooking(
  admin: ReturnType<typeof createAdminClient>,
  args: { id: string; actorId: string; action: "CONFIRM" | "CANCEL";
    payment?: { id: string; orderId: string; amount: number } },
) {
  if (isPaymentMaintenance()) return paymentMaintenanceResponse();
  const { data, error } = await admin.rpc("booking_decision", {
    p_booking_id: args.id, p_actor_id: args.actorId, p_action: args.action,
    p_payment_id: args.payment?.id ?? null,
    p_verified_order_id: args.payment?.orderId ?? null,
    p_verified_amount: args.payment?.amount ?? null,
  });
  if (error || (!data?.error && data?.success !== true)) {
    console.error("[booking] decision failed", error?.code);
    return NextResponse.json({ error: "Booking could not be updated. Please try again." }, { status: 503 });
  }
  switch (data.error) {
    case "not_found":
      return NextResponse.json({ error: "Booking not found" }, { status: 404 });
    case "forbidden":
      return NextResponse.json({ error: "Only the assigned astrologer can accept this request" }, { status: 403 });
    case "payment_required":
      return NextResponse.json({ error: "This booking is awaiting verified payment" }, { status: 409 });
    case "cancellation_requires_review":
      return NextResponse.json({ error: "This booking needs a cancellation review. Please contact support." }, { status: 409 });
    case undefined:
      return NextResponse.json({
        ok: true, booking: data.booking,
        ...(data.alreadyDecided
          ? args.action === "CONFIRM" ? { alreadyConfirmed: true } : { alreadyCancelled: true }
          : {}),
      });
    default:
      return NextResponse.json({ error: "The booking cannot be changed from its current status" }, { status: 409 });
  }
}
