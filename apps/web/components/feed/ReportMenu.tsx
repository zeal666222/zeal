"use client";

import { useRef, useState } from "react";
import { Flag } from "lucide-react";
import { useAuthGuard } from "@/hooks/useAuthGuard";

const reasons = ["spam", "harassment", "misinformation", "inappropriate", "other"];

export function ReportMenu({ postId }: { postId: string }) {
  const { guard } = useAuthGuard();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<"idle" | "sending" | "saved" | "failed">("idle");
  const pending = useRef(false);

  const submit = (reason: string) => guard(async () => {
    if (pending.current) return;
    pending.current = true;
    setStatus("sending");
    try {
      const response = await fetch(`/api/posts/${postId}/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      if (!response.ok) {
        setStatus("failed");
        return;
      }
      setStatus("saved");
      setOpen(false);
    } catch {
      setStatus("failed");
    } finally {
      pending.current = false;
    }
  });

  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-label="Report post"
        aria-expanded={open} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <Flag className="w-5 h-5" />
      </button>
      {open && (
        <div className="absolute bottom-full right-0 mb-2 w-44 rounded-xl bg-surface border border-border shadow-xl overflow-hidden z-10">
          {reasons.map((reason) => (
            <button type="button" key={reason} disabled={status === "sending"} onClick={() => submit(reason)}
              className="block w-full text-left px-3 py-2 text-sm hover:bg-surface-raised capitalize">
              {reason}
            </button>
          ))}
        </div>
      )}
      {status === "failed" && <p role="alert" className="text-xs text-red-500">Report could not be saved.</p>}
      {status === "saved" && <p role="status" className="text-xs text-green-600">Reported</p>}
    </div>
  );
}
