import { redirect } from "next/navigation";
import { getSession } from "@zeal/database/session";
import { isStaffRole } from "@zeal/database/server";

export default async function AdminLandingPage() {
  const { user, role } = await getSession();
  if (!user) redirect("/admin/login");
  if (role === "CLIENT_ADMIN") redirect("/admin/consultant/dashboard");
  if (isStaffRole(role)) redirect("/admin/dashboard");
  redirect("/admin/login?error=wrong_portal");
}
