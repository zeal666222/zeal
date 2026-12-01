// apps/web/app/api/wallet/topup/route.ts
// POST (no action)    → create Razorpay order (idempotent by Idempotency-Key)
// POST ?action=verify → verify signature + credit wallet
import { NextResponse } from "next/server";
import { createAdminClient, createServerClientFromCookies } from "@zeal/database/server";
import {
  createRazorpayOrder,
  getPublicKeyId,
  verifyPaymentSignature,
} from "@/lib/wallet/instamojo";
import { publishWalletBalance } from "@/lib/realtime/wallet";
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
  const idemKey = req.headers.get("idempotency-key")?.trim() ?? "";
  const admin = createAdminClient();

  if (idemKey) {
    const { data: existing } = await admin
      .from("RazorpayPayment")
      .select('"orderId", amount, currency')
      .eq("userId", user.id)
      .eq("purpose", "wallet_topup")
      .contains("metadata", { idempotencyKey: idemKey } as never)
      .maybeSingle();
    const e = existing as { orderId: string; amount: number; currency: string } | null;
    if (e) {
      return NextResponse.json({
        orderId: e.orderId, amount: e.amount, currency: e.currency,
        keyId: getPublicKeyId(), reused: true,
      });
    }
  }

  let order;
  try {
    order = await createRazorpayOrder({
      amount,
      receipt: `wallet_${user.id}_${Date.now()}`,
      notes: { userId: user.id, purpose: "wallet_topup", idempotencyKey: idemKey },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Payment service unavailable";
    if (msg.includes("missing")) {
      return NextResponse.json({ error: "Payment service is not configured yet. Please try again later." }, { status: 503 });
    }
    return NextResponse.json({ error: "Could not create payment order. Please try again." }, { status: 502 });
  }

  await admin.from("RazorpayPayment").insert({
    orderId: order.id, amount: order.amount, currency: order.currency,
    status: "created", userId: user.id, purpose: "wallet_topup",
    metadata: { idempotencyKey: idemKey || null },
  } as never);

  return NextResponse.json({
    orderId: order.id, amount: order.amount, currency: order.currency,
    keyId: getPublicKeyId(),
  });
}
