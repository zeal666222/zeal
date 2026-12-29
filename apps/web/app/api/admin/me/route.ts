import {NextResponse} from "next/server";
import {createAdminClient, createServerClientFromCookies, isStaffRole, resolveProfileRole} from "@zeal/database/server";
import { requestTiming } from "@/lib/api/request-timing";

export const dynamic = "force-dynamic";

// Returns the caller's staff role, or null for regular users. The profile
// menu polls this so a role granted or revoked in the admin panel shows up
// within seconds instead of waiting for the JWT to refresh.
export async function GET() {
  const timing = requestTiming();
  const { data: { user }, error: authError } = await timing.measure("auth", async () => {
    const session = await createServerClientFromCookies();
    return session.auth.getUser();
  });
  if ((authError?.status ?? 0) >= 500) {
    return timing.response(NextResponse.json({ error: "Could not verify workspace access" }, { status: 503 }));
  }
  if (!user) return timing.response(NextResponse.json({ error: "Unauthorized" }, { status: 401 }));
  const { data, error } = await timing.measure("db_role", () => createAdminClient()
    .from("User").select("role").eq("id", user.id).maybeSingle());
  if (error) return timing.response(NextResponse.json({ error: "Could not verify workspace access" }, { status: 503 }));
  const verifiedRole = resolveProfileRole(data?.role, user.app_metadata?.role);
  const role = verifiedRole === "CLIENT_ADMIN" || isStaffRole(verifiedRole) ? verifiedRole : null;
  return timing.response(NextResponse.json({ role }, { headers: { "Cache-Control": "private, no-store" } }));
}
