"use server";

import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { passwordSignInFailure } from "@/lib/auth/password-errors";
import { checkRateLimit, authLimiter } from "@/lib/rate-limit";
import { readCustomerProfile } from "@/lib/auth/customer-profile";
import { createAdminClient } from "@zeal/database/server";
import { appBirthPatch } from "@/lib/chat/seeker-sync";
import { getIntake, putIntake } from "@/lib/chat/worker";

export type RegisterResult =
  | { ok: true; destination: string; needsConfirmation?: false }
  | { ok: true; needsConfirmation: true }
  | { ok: false; error: string; code: string };

export type LoginResult =
  | { ok: true; destination: string }
  | { ok: false; error: string; code: string };

const WEB_URL = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");

async function getSupabase() {
  const cookieStore = await cookies();
  return createServerClient(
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
            /* RSC */
          }
        },
      },
    },
  );
}

async function getClientIp(): Promise<string> {
  try {
    const h = await headers();
    return (
      h.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      h.get("x-real-ip") ||
      "unknown"
    );
  } catch {
    return "unknown";
  }
}

export async function registerAction(formData: FormData): Promise<RegisterResult> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const customer = readCustomerProfile(formData);

  if (!email || !password) {
    return { ok: false, error: "All fields are required.", code: "VALIDATION" };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: "Invalid email.", code: "VALIDATION" };
  }
  if (password.length < 12) {
    return {
      ok: false,
      error: "Password must be at least 12 characters.",
      code: "WEAK_PASSWORD",
    };
  }

  if (password !== formData.get("confirmPassword") || formData.get("terms") !== "on") {
    return { ok: false, error: "Confirm your password and accept the terms to create an account.", code: "VALIDATION" };
  }
  if (!customer.profile) return { ok: false, error: customer.error, code: "VALIDATION" };

  const ip = await getClientIp();
  const rl = await checkRateLimit(authLimiter, `register:${ip}`);
  if (!rl.ok) {
    return {
      ok: false,
      error: "Too many attempts. Wait a minute.",
      code: "RATE_LIMITED",
    };
  }

  const supabase = await getSupabase();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: customer.profile.fullName, account_type: "seeker", customer_profile: customer.profile },
      emailRedirectTo: `${WEB_URL}/auth/callback?next=/register/photo`,
    },
  });

  if (error) {
    if (/already|exist/i.test(error.message)) {
      return { ok: false, error: "Email already registered.", code: "EMAIL_EXISTS" };
    }
    return { ok: false, error: error.message, code: "INTERNAL" };
  }
  if (!data.user) return { ok: false, error: "Signup failed.", code: "INTERNAL" };

  if (!data.session) return { ok: true, needsConfirmation: true };
  return { ok: true, destination: "/register/photo" };
}

export async function loginAction(formData: FormData): Promise<LoginResult> {
  const t0 = performance.now();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) {
    return { ok: false, error: "Email and password required.", code: "VALIDATION" };
  }

  const ip = await getClientIp();
  const tRl = performance.now();
  const rl = await checkRateLimit(authLimiter, `login:${ip}:${email}`);
  const rateLimitMs = Math.round(performance.now() - tRl);
  if (!rl.ok) {
    return {
      ok: false,
      error: "Too many attempts. Please wait a minute.",
      code: "RATE_LIMITED",
    };
  }

  const supabase = await getSupabase();
  const tAuth = performance.now();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  const authMs = Math.round(performance.now() - tAuth);

  if (error || !data.user || !data.session) return passwordSignInFailure(error);

  // Read role from DB (single source of truth)
  const tRole = performance.now();
  const { data: profile, error: profileError } = await supabase
    .from("User")
    .select("role")
    .eq("id", data.user.id)
    .maybeSingle();
  const roleMs = Math.round(performance.now() - tRole);

  if (process.env.NODE_ENV !== "production") {
    console.info("[auth-diag] loginAction", {
      rateLimitMs,
      authMs,
      roleMs,
      totalMs: Math.round(performance.now() - t0),
    });
  }

  if (profileError) {
    await supabase.auth.signOut({ scope: "local" });
    console.error("[auth] Role lookup failed", { code: profileError.code });
    return { ok: false, error: "Account access is temporarily unavailable. Please try again.", code: "AUTH_UNAVAILABLE" };
  }

  const role = String(profile?.role ?? "USER").toUpperCase();

  const isConsultantApplicant =
    data.user.user_metadata?.consultant_application === true ||
    data.user.user_metadata?.account_type === "consultant";

  // Consultant applicants remain USER until approval. Keep them in the
  // consultant workflow instead of sending them to the seeker dashboard.
  if (role === "USER" && isConsultantApplicant) {
    return { ok: true, destination: "/consultant/onboarding" };
  }

  // Approved consultants may still use the shared login form.
  if (role === "CLIENT_ADMIN") {
    return { ok: true, destination: "/admin/consultant/dashboard" };
  }

  // Non-user roles belong to the admin portal — bounce them out.
  if (role !== "USER") {
    await supabase.auth.signOut({ scope: "local" });
    return {
      ok: false,
      error: "This account is for the Zeal Studio. Use the link below.",
      code: "WRONG_PORTAL_CONSULTANT",
    };
  }

  return { ok: true, destination: "/" };
}

export async function completeGoogleCustomerProfile(formData: FormData): Promise<LoginResult> {
  const customer = readCustomerProfile(formData);
  if (!customer.profile) return { ok: false, error: customer.error, code: "VALIDATION" };
  if (formData.get("terms") !== "on") {
    return { ok: false, error: "Accept the terms to complete your account.", code: "VALIDATION" };
  }
  const supabase = await getSupabase();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  const failure = { ok: false as const, error: "Could not save your profile. Please try again.", code: "PROFILE_UNAVAILABLE" };
  if (authError || !user?.identities?.some(identity => identity.provider === "google")) return failure;
  const { data: account, error: roleError } = await supabase.from("User").select("role").eq("id", user.id).single();
  if (roleError || account?.role !== "USER") return failure;

  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token || session.user.id !== user.id) return failure;
  try {
    // These registration fields are separate from the canonical birth data.
    const { currentLocation, hometown, preferredLanguage, phone } = customer.profile;
    const { error: metadataError } = await createAdminClient().from("BirthProfile").upsert({
      userId: user.id, currentLocation, hometown, preferredLanguage, phone,
    }, { onConflict: "userId" });
    if (metadataError) return failure;
    const canonical = await getIntake(session.access_token);
    await putIntake(session.access_token, {
      ...appBirthPatch(customer.profile), expectedRevision: canonical.revision,
    });
    return { ok: true, destination: "/register/photo" };
  } catch {
    return failure;
  }
}

export async function signOutAction(): Promise<void> {
  const supabase = await getSupabase();
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) throw new Error("Sign-out failed. Please try again.");
  redirect("/login");
}
