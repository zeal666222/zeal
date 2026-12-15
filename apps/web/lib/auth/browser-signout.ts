"use client";

import { toast } from "@/components/ui/toaster";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { purgeLegacyChatCache } from "@/lib/chat/transcript-privacy";

export async function signOutAndRedirect(destination: "/login" | "/admin/login") {
  try {
    const supabase = getBrowserSupabase();
    if (!supabase) throw new Error("Auth service unavailable");
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) throw error;
    purgeLegacyChatCache();
    window.location.replace(destination);
  } catch {
    toast({ title: "Sign-out could not be confirmed. Please try again.", variant: "destructive" });
  }
}
