"use client";

import { useEffect, useState } from "react";
import {motion} from "framer-motion";
import { Check, Loader2, Megaphone } from "lucide-react";

const SEGMENTS = [
  { value: "all", label: "Everyone" },
  { value: "users", label: "Users only" },
  { value: "consultants", label: "Consultants only" },
];

export default function AdminBroadcastPage() {
  const [message, setMessage] = useState("");
  const [segment, setSegment] = useState("all");
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [counts, setCounts] = useState<{ all: number; users: number; consultants: number } | null>(null);
  const [recipients, setRecipients] = useState<Array<{ id: string; name: string; role: string }>>([]);
  const [loadingAudience, setLoadingAudience] = useState(true);
  const [audienceError, setAudienceError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoadingAudience(true);
    setAudienceError(null);
    fetch(`/api/admin/broadcast?segment=${encodeURIComponent(segment)}`, { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(typeof data?.error === "string" ? data.error : `Failed to load recipients (HTTP ${res.status})`);
        }
        return data;
      })
      .then((data) => {
        if (!active || !data) return;
        if (data.counts) setCounts(data.counts);
        if (Array.isArray(data.recipients)) setRecipients(data.recipients);
      })
      .catch((err) => {
        if (!active) return;
        setAudienceError(err instanceof Error ? err.message : "Failed to load recipients");
      })
      .finally(() => {
        if (active) setLoadingAudience(false);
      });
    return () => {
      active = false;
    };
  }, [segment]);

  const handleSend = async () => {
    const trimmed = message.trim();
    if (!trimmed || sending) return;
    if (segment === "all" && !window.confirm("Send this broadcast to ALL users on the platform?")) {
      return;
    }
    setSending(true);
    setResult(null);

    try {
      const res = await fetch("/api/admin/broadcast", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: trimmed, segment }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof data.error === "string" ? data.error : `Broadcast failed (HTTP ${res.status})`);
      }

      if (data.sent === 0) {
        setResult("No eligible recipients found for this audience.");
      } else {
        setResult(
          `Sent to ${data.sent} recipient${data.sent !== 1 ? "s" : ""}${data.pushDispatched ? " (push dispatch started)" : ""}`,
        );
      }
      setMessage("");
    } catch (err) {
      setResult(err instanceof Error ? err.message : "Failed to send broadcast");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
        <Megaphone className="w-6 h-6 text-[var(--color-primary)]" /> Broadcast
      </h1>

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="glass-card-3d p-5 space-y-4"
      >
        <div>
          <label className="block text-sm font-medium text-foreground mb-1">
            Message
          </label>
          <textarea
            value={message}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setMessage(e.target.value)}
            rows={4}
            maxLength={500}
            placeholder="Type your announcement..."
            className="w-full px-4 py-3 rounded-xl bg-surface border border-border text-foreground resize-none"
          />
          <p className="text-xs text-muted-foreground mt-1">
            {message.length}/500 characters
          </p>
        </div>

        <div>
          <label className="block text-sm font-medium text-foreground mb-2">
            Send to
          </label>
          <div className="grid grid-cols-3 gap-2">
            {SEGMENTS.map((s) => (
              <button
                key={s.value}
                onClick={() => setSegment(s.value)}
                className={`py-2.5 rounded-xl text-sm font-medium transition-all ${
                  segment === s.value
                    ? "bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-primary-hover)] text-white shadow-lg"
                    : "bg-surface border border-border text-foreground"
                }`}
              >
                {s.label}
                {counts && (
                  <span className="ml-1.5 text-xs opacity-75">
                    ({counts[s.value as keyof typeof counts]})
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl bg-surface border border-border p-3">
          <p className="text-xs font-medium text-muted-foreground mb-2">
            {loadingAudience
              ? "Loading recipients…"
              : `Recipients (${recipients.length}${counts && counts[segment as keyof typeof counts] > recipients.length ? ` of ${counts[segment as keyof typeof counts]}` : ""})`}
          </p>
          {audienceError ? (
            <p className="text-xs text-rose-500">{audienceError}</p>
          ) : loadingAudience ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground/70">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Fetching audience…
            </div>
          ) : recipients.length === 0 ? (
            <p className="text-xs text-muted-foreground/70">No recipients found for this audience.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
              {recipients.map((r) => (
                <span
                  key={r.id}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface-raised border border-border text-[11px] text-foreground"
                >
                  {r.name}
                </span>
              ))}
            </div>
          )}
        </div>

        <motion.button
          whileTap={{ scale: 0.97 }}
          onClick={handleSend}
          disabled={sending || !message.trim()}
          className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-primary-hover)] text-white font-medium shadow-lg disabled:opacity-50 flex items-center justify-center gap-2"
        >
          {sending ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" /> Sending...
            </>
          ) : (
            <>
              <Megaphone className="w-4 h-4" /> Send Broadcast
            </>
          )}
        </motion.button>

        {result && (
          <p className={`text-sm text-center ${result.includes("Sent") ? "text-green-600" : "text-red-500"}`}>
            {result}
          </p>
        )}
      </motion.div>
    </div>
  );
}

// BATCH_F3_APPLIED
