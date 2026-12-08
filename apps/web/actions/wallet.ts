"use server";

// ═══════════════════════════════════════════════════════════════════════════════
// Wallet balance for the signed-in user
// ═══════════════════════════════════════════════════════════════════════════════

import {createServerClientFromCookies} from "@zeal/database/server";

export async function getWalletBalance(): Promise<{ balance: number }> {
  const supabase = await createServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { balance: 0 };

  const { data } = await supabase
    .from("Wallet")
    .select("balance")
    .eq("userId", user.id)
    .maybeSingle();

  const row = data as { balance: number } | null;
  return { balance: row?.balance ?? 0 };
}
