// apps/admin/app/api/consultant/earnings/route.ts
import {NextResponse} from "next/server";
import {createAdminClient, createServerClientFromCookies} from "@zeal/database/server";
import {getPlatformSettings} from "@/lib/config/platform-settings";
import { resolveEffectiveUser } from "@/lib/auth/impersonation-server";

export const dynamic = "force-dynamic";

interface WalletRow { id: string; balance: number; escrow: number; pendingOut: number }
interface TxRow {
  id: string; type: string; amount: number; balance: number;
  description: string; createdAt: string;
}

export async function GET() {
  const supabase = await createServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const callerRole = (user.app_metadata as { role?: string } | undefined)?.role ?? null;
  const identity = await resolveEffectiveUser(user.id, callerRole);
  if (identity.status === "unavailable") {
    return NextResponse.json({ error: "Impersonation service unavailable" }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
  }
  const effectiveUserId = identity.effectiveUserId;

  // The payout form enforces this floor, so it has to come from the same place
  // the API checks it — a client-side constant drifts the moment an operator
  // raises the minimum in Admin Settings.
  const [{ data: walletRaw, error: walletError }, settings] = await Promise.all([
    supabase.from("Wallet").select("id, balance, escrow, pendingOut").eq("userId", effectiveUserId).maybeSingle(),
    getPlatformSettings(createAdminClient()),
  ]);
  if (walletError) return NextResponse.json({ error: "Could not load earnings" }, { status: 503 });

  const wallet = walletRaw as WalletRow | null;
  if (!wallet) {
    return NextResponse.json({
      userId: effectiveUserId,
      balance: 0,
      escrow: 0,
      pendingOut: 0,
      minimumWithdrawal: settings.minimumWithdrawalRupees,
      platformFeePercent: settings.platformFeePercent,
      transactions: [],
    });
  }

  const { data: txRaw, error: transactionError } = await supabase
    .from("Transaction")
    .select("id, type, amount, balance, description, createdAt")
    .eq("walletId", wallet.id)
    .order("createdAt", { ascending: false })
    .limit(50);
  if (transactionError) return NextResponse.json({ error: "Could not load transactions" }, { status: 503 });

  return NextResponse.json({
    userId: user.id,
    balance: wallet.balance,
    escrow: wallet.escrow,
    pendingOut: wallet.pendingOut,
    minimumWithdrawal: settings.minimumWithdrawalRupees,
    platformFeePercent: settings.platformFeePercent,
    transactions: (txRaw ?? []) as TxRow[],
  });
}
