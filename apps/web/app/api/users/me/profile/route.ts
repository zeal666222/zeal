// apps/web/app/api/users/me/profile/route.ts
// GET  → self profile + wallet
// GET  ?action=check-username&q=... → username availability
import { NextResponse } from "next/server";
import { createServerClientFromCookies } from "@zeal/database/server";
import { requestTiming } from "@/lib/api/request-timing";
import { resolveEffectiveUser } from "@/lib/auth/impersonation-server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const timing = requestTiming();
  const { supabase, user } = await timing.measure("auth", async () => {
    const supabase = await createServerClientFromCookies();
    const { data: { user } } = await supabase.auth.getUser();
    return { supabase, user };
  });
  if (!user) {
    return timing.response(NextResponse.json({ error: "Unauthorized" }, { status: 401 }));
  }
  const callerRole = (user.app_metadata as { role?: string } | undefined)?.role ?? null;
  const identity = await resolveEffectiveUser(user.id, callerRole);
  if (identity.status === "unavailable") {
    return timing.response(NextResponse.json({ error: "Impersonation service unavailable" }, { status: 503 }));
  }
  const effectiveUserId = identity.effectiveUserId;

  const url = new URL(req.url);
  const action = url.searchParams.get("action");
  const readEditableProfile = () => supabase
    .from("User")
    .select("id, name, username, bio, website, location, avatar")
    .eq("id", effectiveUserId)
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
    if (!data || data.id !== effectiveUserId) {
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
  const [me, walletRes, canPostRes] = await Promise.all([
    timing.measure("db_profile", async () => {
      const profile = await supabase
        .from("User")
        .select(
          "id, email, username, name, avatar, bio, website, location, role, sparks, is_online, isVerified, post_count, createdAt",
        )
        .eq("id", user.id)
        .maybeSingle();
      // Start the legacy-schema fallback as soon as the profile read fails.
      return profile.data ?? (profile.error ? (await readEditableProfile()).data : null);
    }),
    timing.measure("db_wallet", () => supabase
      .from("Wallet")
      .select("id, balance, escrow, pendingIn, pendingOut, blocked")
      .eq("userId", user.id)
      .maybeSingle()),
    timing.measure("db_post_quota", () => supabase.rpc("can_create_post")),
  ]);

  const profile = me as
    | { id: string; email?: string | null; role?: string | null; post_count?: number | null }
    | null;
  const fallbackLimit = profile?.role === "CLIENT_ADMIN" ? 6 : 3;
  const fallbackCurrent = profile?.post_count ?? 0;
  const canPostFallback = {
    canPost: fallbackCurrent < fallbackLimit,
    limit: fallbackLimit,
    current: fallbackCurrent,
    remaining: Math.max(0, fallbackLimit - fallbackCurrent),
  };

  return timing.response(NextResponse.json({
    user: me ?? { id: user.id, email: user.email },
    wallet: walletRes.data ?? { balance: 0, escrow: 0, pendingIn: 0, pendingOut: 0, blocked: 0 },
    canPost: canPostRes.data ?? canPostFallback,
  }, { headers: { "Cache-Control": "no-store" } }));
}
