import {redirect} from "next/navigation";
import {getSession} from "@zeal/database/session";
import {ChatShell} from "@/components/admin/chat/ChatShell";
import { HumanChatMaintenance } from "@/components/chat/HumanChatMaintenance";
import { isHumanChatMaintenanceEnabled } from "@/lib/chat/maintenance";

export const dynamic = "force-dynamic";

export default async function ConsultantChatLayout({ children }: { children: React.ReactNode }) {
  const { user, role } = await getSession();
  if (!user) redirect("/admin/login?redirectedFrom=/admin/consultant/chat");
  if (role !== "CLIENT_ADMIN") redirect("/admin/login?error=wrong_portal");
  if (isHumanChatMaintenanceEnabled()) return <HumanChatMaintenance />;
  return <ChatShell currentUserId={user.id} initialConversations={[]}>{children}</ChatShell>;
}
