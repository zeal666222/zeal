import { useEffect, useState } from "react";

const POLL_INTERVAL_MS = 30_000;

export function useAdminRole(userId: string | null) {
  const [snapshot, setSnapshot] = useState<{ userId: string; role: string | null } | null>(null);
  const [currentUserId, setCurrentUserId] = useState(userId);
  if (currentUserId !== userId) {
    setCurrentUserId(userId);
    setSnapshot(null);
  }

  useEffect(() => {
    if (!userId) return;

    const controller = new AbortController();
    const { signal } = controller;
    let polling: ReturnType<typeof setInterval> | undefined;
    let pending = false;
    const check = async () => {
      if (document.visibilityState !== "visible" || signal.aborted || pending) return;
      pending = true;
      try {
        const res = await fetch("/api/admin/me", { cache: "no-store", signal });
        if (res.status === 401 || res.status === 403) {
          if (!signal.aborted) setSnapshot(null);
          return;
        }
        if (!res.ok) return;
        const { role } = await res.json() as { role?: string | null };
        if (!signal.aborted) setSnapshot({ userId, role: role ?? null });
      } catch { /* Keep the last known role until a successful check. */ }
      finally { pending = false; }
    };
    const syncVisibility = () => {
      if (polling !== undefined) clearInterval(polling);
      polling = undefined;
      if (document.visibilityState === "visible") {
        void check();
        polling = setInterval(check, POLL_INTERVAL_MS);
      }
    };

    syncVisibility();
    document.addEventListener("visibilitychange", syncVisibility);
    window.addEventListener("focus", check);
    return () => {
      controller.abort();
      if (polling !== undefined) clearInterval(polling);
      document.removeEventListener("visibilitychange", syncVisibility);
      window.removeEventListener("focus", check);
    };
  }, [userId]);

  return snapshot?.userId === userId ? snapshot.role : null;
}
