import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { getIntake } from "@/lib/chat/worker";
import { hasSupabaseEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/explore";

  if (!hasSupabaseEnv()) {
    return NextResponse.redirect(`${origin}/login?error=config`);
  }
  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=missing_code`);
  }

  const cookieStore = await cookies();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(toSet) {
          try {
            toSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            /* RSC context */
          }
        },
      },
    },
  );

  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return NextResponse.redirect(`${origin}/login?error=exchange_failed`);
  }

  const user = data.user;
  if (user?.identities?.some(identity => identity.provider === "google")) {
    // Profile checks happen after a valid Auth session is established. Use the
    // server-only key here so a stale/missing RLS policy cannot turn a
    // successful Google login into the misleading profile_unavailable error.
    const profileClient = process.env.SUPABASE_SERVICE_ROLE_KEY
      ? createClient(
          process.env.NEXT_PUBLIC_SUPABASE_URL!,
          process.env.SUPABASE_SERVICE_ROLE_KEY,
          { auth: { autoRefreshToken: false, persistSession: false } },
        )
      : supabase;

    let { data: account, error: accountError } = await profileClient
      .from("User")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();
    if (accountError) {
      console.error("[auth/callback] User profile lookup failed", {
        userId: user.id,
        code: accountError.code,
        message: accountError.message,
        details: accountError.details,
        hint: accountError.hint,
      });
      return NextResponse.redirect(`${origin}/login?error=profile_unavailable`);
    }
    if (!account) {
      const displayName = user.user_metadata?.full_name ?? user.user_metadata?.name ?? null;
      const { error: createProfileError } = await profileClient.from("User").insert({
        id: user.id,
        email: user.email ?? null,
        name: displayName,
        full_name: displayName,
        avatar: user.user_metadata?.avatar_url ?? null,
        role: "USER",
      });
      if (createProfileError && createProfileError.code !== "23505") {
        console.error("[auth/callback] User profile creation failed", {
          userId: user.id,
          code: createProfileError.code,
          message: createProfileError.message,
          details: createProfileError.details,
          hint: createProfileError.hint,
        });
        return NextResponse.redirect(`${origin}/login?error=profile_unavailable`);
      }
      ({ data: account, error: accountError } = await profileClient
        .from("User")
        .select("role")
        .eq("id", user.id)
        .maybeSingle());
      if (accountError) {
        console.error("[auth/callback] User profile recheck failed", {
          userId: user.id,
          code: accountError.code,
          message: accountError.message,
        });
        return NextResponse.redirect(`${origin}/login?error=profile_unavailable`);
      }
    }
    if (account?.role === "USER") {
      const { data: profile, error: profileError } = await profileClient.from("BirthProfile")
        .select("fullName,dateOfBirth,placeOfBirth,currentLocation,hometown,d1Revision").eq("userId", user.id).maybeSingle();
      if (profileError) {
        console.error("[auth/callback] Birth profile lookup failed", {
          userId: user.id,
          code: profileError.code,
          message: profileError.message,
          details: profileError.details,
          hint: profileError.hint,
        });
        return NextResponse.redirect(`${origin}/login?error=profile_unavailable`);
      }
      if (!profile?.currentLocation || !profile.hometown) {
        return NextResponse.redirect(`${origin}/register/complete`);
      }
      if (profile.d1Revision == null && (!profile.fullName || !profile.dateOfBirth || !profile.placeOfBirth)) {
        // The canonical write can finish before the background Supabase mirror.
        try {
          const intake = data.session?.access_token ? await getIntake(data.session.access_token) : null;
          if (!intake?.profile?.name || !intake.profile.dob || !intake.profile.pob) {
            return NextResponse.redirect(`${origin}/register/complete`);
          }
        } catch {
          return NextResponse.redirect(`${origin}/login?error=profile_unavailable`);
        }
      }
    }
  }

  const safeNext = next.startsWith("/") ? next : "/explore";
  return NextResponse.redirect(`${origin}${safeNext}`);
}
