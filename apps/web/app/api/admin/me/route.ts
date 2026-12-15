import {NextResponse} from "next/server";
import {createAdminClient, createServerClientFromCookies, isStaffRole, resolveProfileRole} from "@zeal/database/server";

export const dynamic = "force-dynamic";

// Returns the caller's staff role, or null for regular users. The profile
// menu polls this so a role granted or revoked in the admin panel shows up
// within seconds instead of waiting for the JWT to refresh.
export async function GET() {
  const session = await createServerClientFromCookies();
  const { data: { user }, error: authError } = await session.auth.getUser();
  if ((authError?.status ?? 0) >= 500) {
    return NextResponse.json({ error: "Could not verify workspace access" }, { status: 503 });
  }
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { data, error } = await createAdminClient()
    .from("User").select("role").eq("id", user.id).maybeSingle();
  if (error) return NextResponse.json({ error: "Could not verify workspace access" }, { status: 503 });
  const verifiedRole = resolveProfileRole(data?.role, user.app_metadata?.role);
  const role = verifiedRole === "CLIENT_ADMIN" || isStaffRole(verifiedRole) ? verifiedRole : null;
  return NextResponse.json({ role }, { headers: { "Cache-Control": "private, no-store" } });
}
