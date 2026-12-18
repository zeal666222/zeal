"use client";
// Shared auth guard — returns a function that checks auth before executing an action.
// If not authenticated, shows a toast and redirects to login with the current path as redirect.
import { useCallback } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useAppStoreShallow } from "@/lib/store/appStore";
import { useAuth } from "@/components/providers/SupabaseAuthProvider";
import { toast } from "@/components/ui/toaster";

export function useAuthGuard() {
  const router = useRouter();
  const pathname = usePathname();
  const { user } = useAuth();
  const storeAuthenticated = useAppStoreShallow((s) => s.isAuthenticated);
  const isAuthenticated = Boolean(user) || storeAuthenticated;

  const guard = useCallback(
    (action: () => void | Promise<void>) => {
      if (!isAuthenticated) {
        toast({
          title: "Please log in first",
          description: "You need to be signed in to do that.",
          variant: "default",
        });
        router.push(`/login?redirect=${encodeURIComponent(pathname)}`);
        return;
      }
      const result = action();
      if (result instanceof Promise) {
        result.catch((err) => {
          console.error("[useAuthGuard] Action failed:", err);
          toast({ title: "Something went wrong", description: "Please try again.", variant: "destructive" });
        });
      }
    },
    [isAuthenticated, router, pathname],
  );

  return { isAuthenticated, guard };
}
