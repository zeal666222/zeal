"use client";

import { useEffect, useState } from "react";
import { Loader2, Save, SlidersHorizontal } from "lucide-react";

interface PersonalInstructionsData {
  preferred_language: string | null;
  response_style: string | null;
  explanation_depth: string | null;
  response_length: string | null;
  experience_level: string | null;
  custom_instructions: string | null;
  enabled: number;
  updated_at?: string;
}

export function PersonalInstructionsPanel() {
  const [preferredLanguage, setPreferredLanguage] = useState("");
  const [responseStyle, setResponseStyle] = useState("");
  const [explanationDepth, setExplanationDepth] = useState("");
  const [responseLength, setResponseLength] = useState("");
  const [experienceLevel, setExperienceLevel] = useState("");
  const [customInstructions, setCustomInstructions] = useState("");
  const [enabled, setEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/personal-instructions", { cache: "no-store" });
        if (!res.ok) throw new Error("Could not load personal instructions");
        const data = (await res.json()) as { instructions?: PersonalInstructionsData | null };
        const row = data.instructions;
        if (active && row) {
          setPreferredLanguage(row.preferred_language ?? "");
          setResponseStyle(row.response_style ?? "");
          setExplanationDepth(row.explanation_depth ?? "");
          setResponseLength(row.response_length ?? "");
          setExperienceLevel(row.experience_level ?? "");
          setCustomInstructions(row.custom_instructions ?? "");
          setEnabled(row.enabled !== 0);
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Could not load settings");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, []);

  const handleToggleEnabled = async () => {
    const next = !enabled;
    setEnabled(next);
    setError(null);
    const res = await fetch("/api/personal-instructions/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: next }),
    }).catch(() => null);
    if (!res?.ok) {
      setEnabled(!next);
      setError("Could not update personal instructions setting.");
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch("/api/personal-instructions", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          preferredLanguage,
          responseStyle,
          explanationDepth,
          responseLength,
          experienceLevel,
          customInstructions,
        }),
      });
      if (!res.ok) throw new Error("Could not save personal instructions");
      setMessage("Personal instructions saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save personal instructions");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-border bg-surface p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="w-5 h-5 text-[var(--color-primary)]" />
          <div>
            <h2 className="text-sm font-bold text-foreground">Personal Instructions</h2>
            <p className="text-xs text-muted-foreground">
              {enabled
                ? "Enabled — guides tone and depth without overriding safety policies."
                : "Disabled — saved preferences are preserved but not added to AI prompts."}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleToggleEnabled()}
          className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
            enabled
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
              : "border-border bg-surface-raised text-muted-foreground"
          }`}
        >
          {enabled ? "Enabled" : "Disabled"}
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-6 text-xs text-muted-foreground gap-2">
          <Loader2 size={14} className="animate-spin" /> Loading preferences…
        </div>
      ) : (
        <form onSubmit={handleSave} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              value={preferredLanguage}
              onChange={(e) => setPreferredLanguage(e.target.value)}
              maxLength={80}
              placeholder="Preferred language (e.g., English, Roman Hinglish)"
              className="rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-[var(--color-primary)]"
            />
            <input
              value={responseStyle}
              onChange={(e) => setResponseStyle(e.target.value)}
              maxLength={80}
              placeholder="Response style (e.g., Warm, Direct)"
              className="rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-[var(--color-primary)]"
            />
            <input
              value={explanationDepth}
              onChange={(e) => setExplanationDepth(e.target.value)}
              maxLength={80}
              placeholder="Explanation depth (e.g., Simple, Detailed)"
              className="rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-[var(--color-primary)]"
            />
            <input
              value={responseLength}
              onChange={(e) => setResponseLength(e.target.value)}
              maxLength={80}
              placeholder="Response length (e.g., Short, Balanced)"
              className="rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-[var(--color-primary)]"
            />
            <input
              value={experienceLevel}
              onChange={(e) => setExperienceLevel(e.target.value)}
              maxLength={80}
              placeholder="Experience level (e.g., Beginner, Advanced)"
              className="sm:col-span-2 rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-[var(--color-primary)]"
            />
          </div>

          <textarea
            value={customInstructions}
            onChange={(e) => setCustomInstructions(e.target.value)}
            maxLength={800}
            rows={3}
            placeholder="Custom preferences (up to 800 characters)…"
            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-[var(--color-primary)]"
          />

          {error && <p className="text-xs text-rose-400">{error}</p>}
          {message && <p className="text-xs text-emerald-400">{message}</p>}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-[var(--color-primary)] text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              Save Preferences
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
