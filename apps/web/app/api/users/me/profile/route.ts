// apps/web/app/api/users/me/profile/route.ts
// GET  → self profile + wallet
// GET  ?action=check-username&q=... → username availability
import { NextResponse } from "next/server";
import { createServerClientFromCookies } from "@zeal/database/server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const t0 = performance.now();
  const supabase = await createServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  const authMs = Math.round(performance.now() - t0);
  if (!user) {
    if (process.env.NODE_ENV !== "production") {
      console.info("[auth-diag] me/profile", { status: 401, authMs, totalMs: Math.round(performance.now() - t0) });
    }
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(req.url);
  const action = url.searchParams.get("action");
  const readEditableProfile = () => supabase
    .from("User")
    .select("id, name, username, bio, website, location, avatar")
    .eq("id", user.id)
    .maybeSingle();

  if (action === "edit") {
    const { data, error } = await readEditableProfile();
    const headers = { "Cache-Control": "no-store" };
    if (error) {
      console.error("[profile edit read]", error.code, error.message);
      return NextResponse.json(
        { code: error.code, error: error.message },
        { status: error.code === "42501" ? 403 : 500, headers },
      );
    }
    if (!data || data.id !== user.id) {
      return NextResponse.json(
        { code: "PROFILE_NOT_FOUND", error: "Your profile could not be found." },
        { status: 404, headers },
      );
    }
    return NextResponse.json({ user: data }, { headers });
  }

  // ─── Username availability check ─────────────────────────────────────────
  if (action === "check-username") {
    const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();
    if (!q) {
      return NextResponse.json({ available: false, reserved: false, reason: "empty" });
    }
    if (q.length < 3 || q.length > 30) {
      return NextResponse.json({
        available: false,
        reserved: false,
        reason: "length",
        message: "Username must be 3–30 characters",
      });
    }
    if (!/^[a-z0-9_]+$/.test(q)) {
      return NextResponse.json({
        available: false,
        reserved: false,
        reason: "format",
        message: "Only letters, numbers, and underscores",
      });
    }

    const { data, error } = await supabase.rpc("check_username_available", {
      p_username: q,
    });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    const result = data as { available?: boolean; reserved?: boolean } | null;
    return NextResponse.json({
      available: result?.available ?? false,
      reserved: result?.reserved ?? false,
    }, { headers: { "Cache-Control": "no-store" } });
  }

  // ─── Self profile ────────────────────────────────────────────────────────
  const [profileRes, walletRes, canPostRes] = await Promise.all([
    supabase
      .from("User")
      .select(
        "id, email, username, name, avatar, bio, website, location, role, sparks, is_online, isVerified, post_count, createdAt",
      )
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("Wallet")
      .select("id, balance, escrow, pendingIn, pendingOut, blocked")
      .eq("userId", user.id)
      .maybeSingle(),
    supabase.rpc("can_create_post"),
  ]);

  // The summary can include editable fields even if a legacy schema or
  // column grants prevent reading the wider profile projection.
  const editableFallback = profileRes.error ? (await readEditableProfile()).data : null;
  const me = (profileRes.data ?? editableFallback) as
    | { id: string; email?: string | null; role?: string | null; post_count?: number | null }
    | null;
  const fallbackLimit = me?.role === "CLIENT_ADMIN" ? 6 : 3;
  const fallbackCurrent = me?.post_count ?? 0;
  const canPostFallback = {
    canPost: fallbackCurrent < fallbackLimit,
    limit: fallbackLimit,
    current: fallbackCurrent,
    remaining: Math.max(0, fallbackLimit - fallbackCurrent),
  };

  return NextResponse.json({
    user: me ?? { id: user.id, email: user.email },
    wallet: walletRes.data ?? { balance: 0, escrow: 0, pendingIn: 0, pendingOut: 0, blocked: 0 },
    canPost: canPostRes.data ?? canPostFallback,
  }, { headers: { "Cache-Control": "no-store" } });
}
