import { NextResponse } from "next/server";
import {
  createAdminClient, createServerClientFromCookies, readVerifiedProfileRole,
} from "@zeal/database/server";
import { isHumanConversationId } from "@/lib/chat/conversation-id";
import { decideBooking } from "@/lib/booking/decision";
import { fetchPayment } from "@/lib/wallet/instamojo";
import { isPaymentMaintenance, paymentMaintenanceResponse } from "@/lib/config/payment-maintenance";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isHumanConversationId(id)) return NextResponse.json({ error: "Invalid booking ID" }, { status: 400 });

  const text = await req.text();
  let body: unknown;
  try { body = text ? JSON.parse(text) : {}; } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid payment data" }, { status: 400 });
  }
  const paymentId = "razorpayPaymentId" in body ? body.razorpayPaymentId : undefined;
  if (paymentId !== undefined && (typeof paymentId !== "string" || !/^pay_[A-Za-z0-9]{1,64}$/.test(paymentId))) {
    return NextResponse.json({ error: "Invalid payment reference" }, { status: 400 });
  }

  const admin = createAdminClient();
  const decision = { id, actorId: user.id, action: "CONFIRM" as const };
  if (!paymentId) return decideBooking(admin, decision);
  if (isPaymentMaintenance()) return paymentMaintenanceResponse();

  // Only the buyer or staff can perform checkout verification. The database
  // validates the current booking, actor and saved order under its row lock.
  const { data: booking, error } = await admin.from("Booking")
    .select("userId, status, razorpayOrderId").eq("id", id).maybeSingle();
  if (error) return NextResponse.json({ error: "Could not load booking. Please retry." }, { status: 503 });
  if (!booking) return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  if (booking.userId !== user.id) {
    const role = await readVerifiedProfileRole(user);
    if (role !== "ADMIN" && role !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Booking not found" }, { status: 404 });
    }
  }
  if (!["PENDING", "PENDING_PAYMENT"].includes(booking.status) || !booking.razorpayOrderId) {
    return decideBooking(admin, decision);
  }

  let payment;
  try { payment = await fetchPayment(paymentId); } catch {
    return NextResponse.json({ error: "Payment verification is unavailable. Please retry." }, { status: 503 });
  }
  if (payment.id !== paymentId || !payment.order_id || payment.order_id !== booking.razorpayOrderId
    || payment.status !== "captured" || payment.currency !== "INR" || !Number.isSafeInteger(payment.amount)) {
    return NextResponse.json({ error: "This booking is awaiting verified payment" }, { status: 409 });
  }
  return decideBooking(admin, {
    ...decision, payment: { id: payment.id, orderId: payment.order_id, amount: payment.amount },
  });
}
