import {getSession} from "@zeal/database/session";
import {isStaffRole} from "@zeal/database/server";
import {redirect} from "next/navigation";

export const dynamic = "force-dynamic";

export default async function AuthSortingHat() {
  const { user, role } = await getSession();
  if (!user) redirect("/login");
  if (isStaffRole(role)) {
    redirect("/admin/dashboard");
  }
  if (role === "CLIENT_ADMIN") {
    redirect("/admin/consultant/dashboard");
  }
  redirect("/");
}
