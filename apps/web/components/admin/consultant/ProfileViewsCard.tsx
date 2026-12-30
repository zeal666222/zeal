"use client";

import { useEffect, useState } from "react";
import { Eye } from "lucide-react";

export function ProfileViewsCard() {
  const [views, setViews] = useState<{ views7d: number; views30d: number } | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/consultant-portal/profile-views", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setViews({
          views7d: typeof data.views7d === "number" ? data.views7d : 0,
          views30d: typeof data.views30d === "number" ? data.views30d : 0,
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="rounded-2xl border border-border bg-surface p-4 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-indigo-500/15 flex items-center justify-center">
          <Eye className="w-5 h-5 text-indigo-400" />
        </div>
        <div>
          <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Profile Views</p>
          <p className="text-sm font-bold text-foreground">
            {views ? `${views.views7d} (7d) · ${views.views30d} (30d)` : "Loading…"}
          </p>
        </div>
      </div>
    </div>
  );
}
