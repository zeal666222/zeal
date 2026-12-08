"use server";

import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";
import { createAdminClient } from "@zeal/database/server";
import {
  formatConsultantApplicationError,
  readConsultantApplication,
} from "@/lib/auth/consultant-application";

export type RegisterResult =
  | { ok: true; destination?: string; needsConfirmation?: false; warning?: string }
  | { ok: true; needsConfirmation: true; warning?: string }
  | { ok: false; error: string };

export async function registerConsultantAction(
  formData: FormData,
): Promise<RegisterResult> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const fullName = String(formData.get("fullName") ?? "").trim();

  if (!email || !password || !fullName) {
    return { ok: false, error: "All fields are required." };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: "Please enter a valid email address." };
  }
  if (password.length < 12) {
    return { ok: false, error: "Password must be at least 12 characters." };
  }
  if (formData.get("confirmPassword") !== password || formData.get("terms") !== "on") {
    return { ok: false, error: "Confirm your password and accept the terms to continue." };
  }
  const application = readConsultantApplication(formData);
  if (!application.success) {
    return { ok: false, error: formatConsultantApplicationError(application.error) };
  }

  const cookieStore = await cookies();
  const origin = (await headers()).get("origin") ?? process.env.NEXT_PUBLIC_APP_URL;
  if (!origin) return { ok: false, error: "Registration is temporarily unavailable. Please try again." };
  const callback = new URL("/admin/auth/callback", origin);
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
            /* RSC */
          }
        },
      },
    },
  );

  // Start with a customer-role identity until the application is approved.
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        full_name: "Consultant applicant",
        consultant_full_name: fullName,
        account_type: "consultant",
        consultant_application: true,
      },
      emailRedirectTo: callback.href,
    },
  });

  if (error) {
    if (/already|exist/i.test(error.message)) {
      return { ok: false, error: "An account with this email already exists." };
    }
    return { ok: false, error: error.message };
  }
  if (!data.user) return { ok: false, error: "Signup failed." };

  let warning: string | undefined;
  if (data.session || data.user.identities?.length) {
    try {
      const { error: draftError } = await createAdminClient().from("ConsultantApplicationDetails")
        .upsert({ userId: data.user.id, details: { registrationDraft: application.data } },
          { onConflict: "userId", ignoreDuplicates: true });
      if (draftError) throw draftError;
    } catch {
      warning = "Your account was created, but your application details could not be saved. You can enter them again after signing in.";
    }
  }

  if (!data.session) {
    return { ok: true, needsConfirmation: true, warning };
  }

  return { ok: true, destination: warning ? "/consultant/onboarding?draft=unavailable" : "/consultant/onboarding" };
}
