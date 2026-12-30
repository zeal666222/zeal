// apps/web/app/api/wallet/balance/route.ts
import { NextResponse } from "next/server";
import { withErrorHandler, AppError, ErrorCode } from "@/lib/errors";
import { safeQuery, withAuth } from "@/lib/infra/guards";
import { resolveEffectiveUser } from "@/lib/auth/impersonation-server";

export const dynamic = "force-dynamic";

interface WalletRow {
  id: string;
  balance: number;
  escrow: number;
  pendingIn: number;
  pendingOut: number;
  blocked: number;
}

export const GET = withErrorHandler(async () => {
  const { user, supabase } = await withAuth();
  const callerRole = (user.app_metadata as { role?: string } | undefined)?.role ?? null;
  const identity = await resolveEffectiveUser(user.id, callerRole);
  if (identity.status === "unavailable") {
    return NextResponse.json(
      { error: "Impersonation service unavailable" },
      { status: 503, headers: { "Cache-Control": "private, no-store" } },
    );
  }
  const effectiveUserId = identity.effectiveUserId;

  const wallet = await safeQuery<WalletRow | null>(
    supabase
      .from("Wallet")
      .select("id, balance, escrow, pendingIn, pendingOut, blocked")
      .eq("userId", effectiveUserId)
      .maybeSingle(),
    "wallet.balance",
  );

  return NextResponse.json(
    {
      wallet: wallet ?? { balance: 0, escrow: 0, pendingIn: 0, pendingOut: 0, blocked: 0 },
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
});
