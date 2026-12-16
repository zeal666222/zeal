import { NextResponse } from "next/server";
import { createAdminClient } from "@zeal/database/server";
import { verifyWebhookSignature } from "@/lib/wallet/instamojo";
import { publishWalletBalance } from "@/lib/realtime/wallet";
import { isPaymentMaintenance, paymentMaintenanceResponse } from "@/lib/config/payment-maintenance";
import { z } from "zod";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const EventId = z.string().trim().min(1).max(200);
const EventBody = z.object({
  id: EventId.optional(),
  event: z.string().min(1).max(100),
  payload: z.record(z.string(), z.unknown()),
});

export async function POST(req: Request) {
  const rawBody = await req.text();
  const signature = req.headers.get("x-razorpay-signature");
  if (!signature || !verifyWebhookSignature(rawBody, signature)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  let body: unknown;
  try { body = JSON.parse(rawBody); } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = EventBody.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid event" }, { status: 400 });
  const { event, payload } = parsed.data;
  const eventId = EventId.safeParse(req.headers.get("x-razorpay-event-id") ?? parsed.data.id);
  if (!eventId.success) return NextResponse.json({ error: "Invalid event identity" }, { status: 400 });

  const admin = createAdminClient();
  const { error: inboxError } = await admin.from("RazorpayWebhookEvent").upsert({
    id: eventId.data, event, payload, processed: false,
  }, { onConflict: "id", ignoreDuplicates: true });
  if (inboxError) return NextResponse.json({ error: "Webhook receipt could not be recorded" }, { status: 503 });

  if (isPaymentMaintenance()) return paymentMaintenanceResponse();

  const { data, error } = await admin.rpc("apply_razorpay_event", {
    p_event_id: eventId.data, p_event: event, p_payload: payload,
  });
  if (data?.error === "event_mismatch") {
    return NextResponse.json({ error: "Event identity conflicts with existing receipt" }, { status: 409 });
  }
  if (error || data?.success !== true) {
    return NextResponse.json({ error: "Webhook effects are incomplete" }, { status: 503 });
  }

  if (typeof data.walletUserId === "string") void publishWalletBalance(data.walletUserId);
  return NextResponse.json({ ok: true, event, ...(data.skipped ? { skipped: true } : {}) });
}
