"use client";

import { toast } from "@/components/ui/toaster";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { purgeLegacyChatCache } from "@/lib/chat/transcript-privacy";

export async function signOutAndRedirect(destination: "/login" | "/admin/login") {
  const t0 = performance.now();
  try {
    const supabase = getBrowserSupabase();
    if (!supabase) throw new Error("Auth service unavailable");
    const tSignOut = performance.now();
    const { error } = await supabase.auth.signOut({ scope: "local" });
    const signOutMs = Math.round(performance.now() - tSignOut);
    if (error) throw error;
    const tPurge = performance.now();
    purgeLegacyChatCache();
    const cachePurgeMs = Math.round(performance.now() - tPurge);
    if (process.env.NODE_ENV !== "production") {
      console.info("[auth-diag] signOut", { signOutMs, cachePurgeMs, totalMs: Math.round(performance.now() - t0) });
    }
    window.location.replace(destination);
  } catch {
    toast({ title: "Sign-out could not be confirmed. Please try again.", variant: "destructive" });
  }
}
