import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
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
    const { data: account, error: accountError } = await supabase.from("User").select("role").eq("id", user.id).maybeSingle();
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
    if (account?.role === "USER") {
      const { data: profile, error: profileError } = await supabase.from("BirthProfile")
        .select("fullName,dateOfBirth,placeOfBirth,currentLocation,hometown").eq("userId", user.id).maybeSingle();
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
      if (!profile?.fullName || !profile.dateOfBirth || !profile.placeOfBirth || !profile.currentLocation || !profile.hometown) {
        return NextResponse.redirect(`${origin}/register/complete`);
      }
    }
  }

  const safeNext = next.startsWith("/") ? next : "/explore";
  return NextResponse.redirect(`${origin}${safeNext}`);
}
