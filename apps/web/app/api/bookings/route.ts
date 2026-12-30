// apps/web/app/api/bookings/route.ts
// GET ?pendingPayment=true → abandoned checkouts
import { NextResponse } from "next/server";
import { createServerClientFromCookies } from "@zeal/database/server";
import { resolveEffectiveUser } from "@/lib/auth/impersonation-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  const supabase = await createServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const callerRole = (user.app_metadata as { role?: string } | undefined)?.role ?? null;
  const identity = await resolveEffectiveUser(user.id, callerRole);
  if (identity.status === "unavailable") {
    return NextResponse.json({ error: "Impersonation service unavailable" }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
  }

  const url = new URL(req.url);
  const pendingOnly = url.searchParams.get("pendingPayment") === "true";

  let q = supabase
    .from("Booking")
    .select(`
      id, "scheduledAt", "durationMinutes", status, amount, "serviceType",
      "razorpayOrderId", "razorpayPaymentId", "paymentStatus",
      consultant:Consultant!consultantId(
        id, category,
        user:User!userId(name, username, avatar)
      )
    `)
    .eq("userId", identity.effectiveUserId)
    .order("scheduledAt", { ascending: false })
    .limit(50);

  if (pendingOnly) q = q.eq("status", "PENDING_PAYMENT");

  const { data, error } = await q;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ bookings: data ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST() {
  return NextResponse.json(
    { error: "Use /api/billing/instamojo to create a booking" },
    { status: 410 },
  );
}
