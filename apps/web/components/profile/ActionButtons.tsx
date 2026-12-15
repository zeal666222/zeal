"use client";
// ═══════════════════════════════════════════════════════════════════════════════
// ActionButtons — Book / Chat / Call
// ═══════════════════════════════════════════════════════════════════════════════
import { useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, Loader2, MessageCircle, Phone } from "lucide-react";
import { BookingModal } from "./BookingModal";
import { toast } from "@/components/ui/toaster";

interface ActionButtonsProps {
  healerId: string;
  healerName: string;
  perMinuteRate: number;
  isAvailable: boolean;
}

export function ActionButtons({
  healerId,
  healerName,
  perMinuteRate,
  isAvailable,
}: ActionButtonsProps) {
  const router = useRouter();
  const [showBooking, setShowBooking] = useState(false);
  const [busy, setBusy] = useState<"chat" | "call" | null>(null);

  const startChat = async () => {
    setBusy("chat");
    try {
      const res = await fetch("/api/chat/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ partnerId: healerId }),
      });
      const data = (await res.json()) as { conversationId?: string; code?: string; error?: string };
      if (data.code === "HUMAN_CHAT_MAINTENANCE" && data.error) {
        toast({ title: data.error, variant: "destructive" });
        return;
      }
      if (!res.ok) throw new Error("chat");
      if (data.conversationId) router.push(`/chat/${data.conversationId}`);
    } catch {
      router.push(`/login?redirectedFrom=/consultant/${healerId}`);
    } finally {
      setBusy(null);
    }
  };

  const startCall = () => {
    if (!isAvailable) return;
    router.push(`/booking?consultantId=${healerId}&intent=call`);
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 mt-4 w-full max-w-lg">
        <button
          type="button"
          onClick={() => setShowBooking(true)}
          className="flex-1 min-w-[120px] flex items-center justify-center gap-2 px-4 py-2.5 bg-[var(--color-primary)] text-white rounded-xl hover:bg-[var(--color-primary-hover)] transition-all"
        >
          <BookOpen className="w-4 h-4" />
          Book {perMinuteRate > 0 && `(₹${perMinuteRate}/min)`}
        </button>

        <button
          type="button"
          onClick={startChat}
          disabled={busy === "chat"}
          className="flex-1 min-w-[120px] flex items-center justify-center gap-2 px-4 py-2.5 bg-[var(--color-surface-sunken)] text-[var(--color-muted-foreground)] rounded-xl hover:bg-[var(--color-primary-muted)] transition-all disabled:opacity-50"
        >
          {busy === "chat" ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <MessageCircle className="w-4 h-4" />
          )}
          Chat
        </button>

        <button
          type="button"
          onClick={startCall}
          disabled={!isAvailable}
          className="flex-1 min-w-[120px] flex items-center justify-center gap-2 px-4 py-2.5 bg-[var(--color-surface-sunken)] text-[var(--color-muted-foreground)] rounded-xl hover:bg-[var(--color-primary-muted)] transition-all disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Phone className="w-4 h-4" />
          Call
        </button>
      </div>

      {showBooking && (
        <BookingModal
          healerId={healerId}
          healerName={healerName}
          perMinuteRate={perMinuteRate}
          onClose={() => setShowBooking(false)}
        />
      )}
    </>
  );
}
