// apps/web/app/api/wallet/topup/route.ts
// POST (no action)    → create Razorpay order (idempotent by Idempotency-Key)
// POST ?action=verify → verify signature + credit wallet
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient, createServerClientFromCookies } from "@zeal/database/server";
import {
  createRazorpayOrder,
  fetchPayment,
  getPublicKeyId,
  verifyPaymentSignature,
} from "@/lib/wallet/instamojo";
import { publishWalletBalance } from "@/lib/realtime/wallet";
import { isPaymentMaintenance, paymentMaintenanceResponse } from "@/lib/config/payment-maintenance";
import { z } from "zod";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const CreateBody = z.object({ amount: z.number().int().min(10).max(100_000) });
const VerifyBody = z.object({
  razorpay_order_id: z.string().min(1),
  razorpay_payment_id: z.string().min(1),
  razorpay_signature: z.string().min(1),
});

export async function POST(req: Request) {
  if (isPaymentMaintenance()) return paymentMaintenanceResponse();
  const supabase = await createServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const action = new URL(req.url).searchParams.get("action");

  if (action === "verify") {
    let raw: unknown;
    try { raw = await req.json(); } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }
    const parsed = VerifyBody.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid payload" }, { status: 422 });
    }

    const ok = verifyPaymentSignature({
      orderId: parsed.data.razorpay_order_id,
      paymentId: parsed.data.razorpay_payment_id,
      signature: parsed.data.razorpay_signature,
    });
    if (!ok) return NextResponse.json({ error: "Bad signature" }, { status: 400 });

    const admin = createAdminClient();
    const { data: orderRow, error: orderError } = await admin
      .from("RazorpayPayment")
      .select('"orderId", amount, "userId"')
      .eq("orderId", parsed.data.razorpay_order_id)
      .eq("purpose", "wallet_topup")
      .maybeSingle();
    if (orderError) {
      return NextResponse.json({ error: "Could not load the payment order. Please retry." }, { status: 503 });
    }
    const row = orderRow as { orderId: string; amount: number; userId: string } | null;
    if (!row || row.userId !== user.id) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    let payment;
    try {
      payment = await fetchPayment(parsed.data.razorpay_payment_id);
    } catch {
      return NextResponse.json({ error: "Could not confirm payment with the provider. Please retry." }, { status: 503 });
    }
    if (payment.id !== parsed.data.razorpay_payment_id || payment.order_id !== row.orderId
        || Number(payment.amount) !== Number(row.amount) || payment.currency !== "INR") {
      return NextResponse.json({ error: "Payment does not match the wallet order." }, { status: 409 });
    }
    if (payment.status !== "captured") {
      return NextResponse.json({ error: "Payment capture is pending." }, { status: 409 });
    }

    const { data: creditResult, error: creditErr } = await admin.rpc("credit_funds_safe", {
      p_user_id: user.id,
      p_amount: row.amount / 100,
      p_description: `Wallet top-up ${parsed.data.razorpay_payment_id}`,
      p_reference_id: parsed.data.razorpay_payment_id,
    });
    const credit = creditResult as { success?: boolean } | null;
    if (creditErr || credit?.success !== true) {
      console.error("[wallet/topup] credit_funds_safe failed:", creditErr?.code);
      return NextResponse.json({ error: "Payment verified but wallet credit failed — contact support" }, { status: 500 });
    }
    void publishWalletBalance(user.id);
    const { error: updateError } = await admin
      .from("RazorpayPayment")
      .update({
        paymentId: parsed.data.razorpay_payment_id,
        signature: parsed.data.razorpay_signature,
        status: "captured",
        updatedAt: new Date().toISOString(),
      } as never)
      .eq("orderId", parsed.data.razorpay_order_id)
      .eq("userId", user.id)
      .eq("purpose", "wallet_topup");
    if (updateError) {
      return NextResponse.json({ error: "Could not confirm the payment record. Please retry verification." }, { status: 503 });
    }

    return NextResponse.json({ ok: true });
  }

  let raw: unknown;
  try { raw = await req.json(); } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = CreateBody.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid amount" },
      { status: 422 },
    );
  }
  const { amount } = parsed.data;
  const idemKey = req.headers.get("idempotency-key")?.trim() || randomUUID();
  if (idemKey.length > 128) {
    return NextResponse.json({ error: "Invalid idempotency key." }, { status: 400 });
  }

  const admin = createAdminClient();
  const lease = randomUUID();
  const reservation = { p_user_id: user.id, p_key: idemKey, p_lease: lease };
  const { data: reserved, error: reserveError } = await admin.rpc("reserve_wallet_checkout", reservation);
  if (reserveError) {
    return NextResponse.json({ error: "Could not reserve checkout. Please retry." }, { status: 503 });
  }
  if (reserved !== true) {
    return NextResponse.json({ error: "A checkout request is already in progress. Please retry." }, { status: 409 });
  }

  try {
    const { data: existing, error: lookupError } = await admin
      .from("RazorpayPayment")
      .select('"orderId", amount, currency')
      .eq("userId", user.id)
      .eq("purpose", "wallet_topup")
      .contains("metadata", { idempotencyKey: idemKey } as never)
      .maybeSingle();

    if (lookupError) {
      return NextResponse.json({ error: "Could not check for an existing order. Please retry." }, { status: 503 });
    }

    const expectedAmount = amount * 100;
    const keyId = getPublicKeyId();
    if (existing) {
      if (Number(existing.amount) !== expectedAmount || existing.currency !== "INR") {
        return NextResponse.json({ error: "This checkout key was used for a different order." }, { status: 409 });
      }
      return NextResponse.json({
        orderId: existing.orderId, amount: expectedAmount, currency: existing.currency,
        keyId, reused: true,
      });
    }

    let order;
    try {
      order = await createRazorpayOrder({
        amount,
        receipt: `w_${lease.replaceAll("-", "")}`,
        notes: { userId: user.id, purpose: "wallet_topup", idempotencyKey: idemKey },
      });
    } catch (error) {
      if (error instanceof Error && error.message.includes("missing")) {
        return NextResponse.json({ error: "Payment service is not configured yet. Please try again later." }, { status: 503 });
      }
      return NextResponse.json({ error: "Could not create payment order. Please try again." }, { status: 502 });
    }

    if (!order.id || order.amount !== expectedAmount || order.currency !== "INR") {
      return NextResponse.json({ error: "Payment provider returned an invalid order." }, { status: 502 });
    }

    const { data: stored, error: storeError } = await admin.rpc("store_wallet_checkout", {
      ...reservation, p_order_id: order.id, p_amount: expectedAmount,
    });
    if (storeError || stored !== true) {
      return NextResponse.json({ error: "Could not save checkout. Please retry." }, { status: 503 });
    }

    return NextResponse.json({ orderId: order.id, amount: expectedAmount, currency: "INR", keyId });
  } finally {
    try {
      const { error } = await admin.from("wallet_checkout_reservation")
        .delete().eq("user_id", user.id).eq("request_key", idemKey).eq("lease_id", lease);
      if (error) console.warn("[wallet/topup] Checkout lease cleanup failed", error.code);
    } catch {
      console.warn("[wallet/topup] Checkout lease cleanup unavailable");
    }
  }
}
