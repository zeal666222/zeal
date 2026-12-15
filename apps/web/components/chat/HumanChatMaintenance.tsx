import { HUMAN_CHAT_MAINTENANCE_MESSAGE } from "@/lib/chat/maintenance";

export function HumanChatMaintenance() {
  return <p role="status" className="mx-auto my-4 max-w-xl rounded-xl border border-border bg-surface-raised px-4 py-3 text-sm text-foreground">
    {HUMAN_CHAT_MAINTENANCE_MESSAGE}
  </p>;
}
