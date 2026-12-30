"use client";
// ═══════════════════════════════════════════════════════════════════════════════
// ImpersonationBanner — visible red banner when super-admin acts as another user
// ═══════════════════════════════════════════════════════════════════════════════
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { ShieldAlert, X } from "lucide-react";

interface ImpersonationState {
  targetUserId: string;
  targetName: string;
  targetType?: "user" | "consultant" | "ai";
  mode?: "readonly" | "full";
  expiresAt: string;
}

export function ImpersonationBanner() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [state, setState] = useState<ImpersonationState | null>(null);

  useEffect(() => {
    const read = () => {
      try {
        const raw = localStorage.getItem("zeal-impersonate");
        if (!raw) { setState(null); return; }
        const parsed = JSON.parse(raw) as ImpersonationState;
        if (new Date(parsed.expiresAt).getTime() < Date.now()) {
          localStorage.removeItem("zeal-impersonate");
          void queryClient.cancelQueries();
          queryClient.clear();
          setState(null);
          return;
        }
        setState(parsed);
      } catch { setState(null); }
    };
    
    // Initial read
    read();

    // AUDIT-17: Verify active impersonation against the server on mount so
    // stale localStorage cannot keep the banner alive after revocation/expiry.
    void fetch("/api/admin/impersonate", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && data.active === false) {
          localStorage.removeItem("zeal-impersonate");
          void queryClient.cancelQueries();
          queryClient.clear();
          setState(null);
        }
      })
      .catch(() => {});
    
    // Listen for storage changes (cross-tab sync - works with localStorage)
    const handleStorage = (e: StorageEvent) => {
      if (e.key === "zeal-impersonate") {
        // SA-13: cancel in-flight requests and clear cached data on cross-tab identity change.
        void queryClient.cancelQueries();
        queryClient.clear();
        read();
      }
    };
    
    window.addEventListener("storage", handleStorage);
    
    // Check expiry every 30 seconds
    const interval = setInterval(read, 30000);
    
    return () => {
      clearInterval(interval);
      window.removeEventListener("storage", handleStorage);
    };
  }, [queryClient]);

  if (!state) return null;

  const stop = async () => {
    const targetId = state.targetUserId;
    const targetType = state.targetType ?? "user";
    try {
      await fetch("/api/admin/impersonate", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetId, targetType }),
      });
    } catch {
      // Non-fatal: always clear client state so the admin can exit impersonation.
    } finally {
      localStorage.removeItem("zeal-impersonate");
      void queryClient.cancelQueries();
      queryClient.clear();
      setState(null);
      router.push("/admin/impersonate");
    }
  };

  return (
    <div className="relative z-[90] bg-gradient-to-r from-rose-600 to-red-700 text-white shadow-lg">
      <div className="max-w-7xl mx-auto px-4 py-2 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-bold">
          <ShieldAlert size={16} className="animate-pulse" />
          <span>Acting as: {state.targetName}</span>
          <span className="px-1.5 py-0.5 rounded bg-white/20 text-[10px] font-black uppercase tracking-wider">
            {state.mode === "full" ? "Full" : "Read-Only"}
          </span>
          <span className="text-white/60 text-xs font-mono hidden md:inline">
            (expires {new Date(state.expiresAt).toLocaleTimeString()})
          </span>
        </div>
        <button onClick={stop}
          className="flex items-center gap-1 text-xs font-bold text-foreground bg-surface-raised hover:bg-surface-overlay px-3 py-1.5 rounded-lg transition-all">
          <X size={13} /> Stop Impersonation
        </button>
      </div>
    </div>
  );
}
