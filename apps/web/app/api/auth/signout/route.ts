// apps/web/app/api/auth/signout/route.ts
// Signs the current user out and clears session cookies
import { NextResponse } from "next/server";
import {createServerClientFromCookies} from "@zeal/database/server";

export const dynamic = "force-dynamic";

export async function POST() {
  const supabase = await createServerClientFromCookies();
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) {
    return NextResponse.json({ success: false }, { status: 503 });
  }
  return NextResponse.json({ success: true });
}
