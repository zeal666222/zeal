"use client";

import { useState } from "react";
import { Check, Globe, Loader2 } from "lucide-react";

const TIMEZONES = [
  "Asia/Kolkata",
  "UTC",
  "America/New_York",
  "America/Los_Angeles",
  "Europe/London",
  "Asia/Dubai",
  "Asia/Singapore",
  "Australia/Sydney",
];

export function TimezoneSelector({ initialTimezone = "Asia/Kolkata" }: { initialTimezone?: string }) {
  const [timezone, setTimezone] = useState(initialTimezone);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const handleSave = async (next: string) => {
    setTimezone(next);
    setSaving(true);
    setSaved(false);
    try {
      const res = await fetch("/api/consultant-portal/timezone", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ timezone: next }),
      });
      if (res.ok) setSaved(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-2xl border border-border bg-surface p-4 space-y-2">
      <div className="flex items-center justify-between">
        <label className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-muted-foreground">
          <Globe className="w-4 h-4 text-indigo-400" /> Timezone
        </label>
        {saving && <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />}
        {saved && !saving && (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400">
            <Check className="w-3.5 h-3.5" /> Saved
          </span>
        )}
      </div>
      <select
        value={timezone}
        onChange={(e) => void handleSave(e.target.value)}
        className="w-full px-3.5 py-2.5 rounded-xl bg-surface-raised border border-border text-sm text-foreground outline-none focus:border-indigo-500"
      >
        {TIMEZONES.map((tz) => (
          <option key={tz} value={tz}>{tz}</option>
        ))}
      </select>
    </div>
  );
}
