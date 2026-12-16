// ═══════════════════════════════════════════════════════════════════════════════
// POST /api/consultant/withdraw — Request a payout
// ═══════════════════════════════════════════════════════════════════════════════
import { NextResponse } from "next/server";
import {
  createAdminClient,
  createServerClientFromCookies,
} from "@zeal/database/server";
import { getPlatformSettings } from "@/lib/config/platform-settings";
import { serverPublish } from "@/lib/realtime/server";
import { sendAdminBus } from "@/lib/realtime/admin-bus";
import { isPaymentMaintenance, paymentMaintenanceResponse } from "@/lib/config/payment-maintenance";
import { z } from "zod";

export const dynamic = "force-dynamic";

const BodySchema = z.object({
  amount: z.number().positive().max(100_000),
  upiId: z.string().trim().regex(/^[A-Za-z0-9._-]{2,64}@[A-Za-z0-9.-]{2,32}$/),
  referenceId: z.string().uuid(),
});

export async function POST(req: Request) {
  if (isPaymentMaintenance()) return paymentMaintenanceResponse();
  const supabase = await createServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: unknown;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 422 });
  }

  // The floor is an operator setting (Admin Settings), so raising it takes
  // effect without a deploy. Read with the service client: the table has no
  // policy for the consultant's own role.
  const settings = await getPlatformSettings(createAdminClient());
  if (parsed.data.amount < settings.minimumWithdrawalRupees) {
    return NextResponse.json(
      { error: `Minimum withdrawal is ₹${settings.minimumWithdrawalRupees}` },
      { status: 422 },
    );
  }

  const { data, error } = await createAdminClient().rpc("request_withdrawal", {
    p_actor: user.id, p_amount: parsed.data.amount, p_upi: parsed.data.upiId, p_key: parsed.data.referenceId,
  });
  if (error || data?.success !== true) {
    return NextResponse.json({ error: "Withdrawal could not be recorded.", code: data?.error },
      { status: error || !data ? 503 : data.error === "forbidden" ? 403 : 409 });
  }
  if (!data.idempotent) void sendAdminBus({ kind: "withdrawal_requested", label: "Withdrawal requested", actor: user.id });
  if (!data.idempotent) void serverPublish("admin:withdrawals", "INSERT", { record: { id: data.transactionId } });
  return NextResponse.json(data);
}
