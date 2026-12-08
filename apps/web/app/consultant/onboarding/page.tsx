import { redirect } from "next/navigation";
import { createAdminClient, createServerClientFromCookies } from "@zeal/database/server";
import OnboardingForm from "./OnboardingForm";
import { consultantApplicationSchema } from "@/lib/auth/consultant-application";

export const dynamic = "force-dynamic";

export default async function ConsultantOnboardingPage({ searchParams }: { searchParams: Promise<{ draft?: string }> }) {
  const supabase = await createServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/consultant/onboarding");

  const admin = createAdminClient();
  const { data: consultant, error } = await admin
    .from("Consultant")
    .select("status")
    .eq("userId", user.id)
    .maybeSingle();
  if (error) throw new Error("Consultant profile is temporarily unavailable.");
  if (consultant?.status === "SUSPENDED") redirect("/consultant/suspended");
  if (consultant?.status === "VERIFIED") redirect("/consultant/settings");
  if (consultant?.status === "REJECTED") redirect("/contact");
  const { data: application, error: applicationError } = await admin
    .from("ConsultantApplicationDetails").select("details").eq("userId", user.id).maybeSingle();
  if (applicationError) throw new Error("Consultant application is temporarily unavailable.");
  const registrationDraft = application?.details?.registrationDraft;
  if (consultant?.status === "PENDING" && application && !registrationDraft) redirect("/consultant/pending");
  const initial = consultantApplicationSchema.safeParse(registrationDraft);

  const fullName = user.user_metadata?.consultant_full_name;
  return <OnboardingForm
    email={user.email ?? ""} fullName={typeof fullName === "string" ? fullName : ""}
    initial={initial.success ? initial.data : undefined}
    draftUnavailable={(await searchParams).draft === "unavailable"}
  />;
}
