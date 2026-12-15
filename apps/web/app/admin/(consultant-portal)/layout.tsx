// apps/web/app/admin/(consultant-portal)/layout.tsx
// SERVER gate for the CLIENT_ADMIN studio. Reads role from DB. No middleware.

import { redirect } from "next/navigation";
import { getSession } from "@zeal/database/session";
import { AppShell } from "@/components/admin/consultant/AppShell";
import { PresenceHeartbeat } from "@/components/consultant/PresenceHeartbeat";

export const dynamic = "force-dynamic";

interface ProfileRow {
  id: string;
  name: string | null;
  email: string | null;
  avatar: string | null;
  role: string;
  is_online: boolean | null;
}
interface ConsultantRow {
  id: string;
  status: string;
  subdomain: string | null;
  isActive: boolean;
  bio: string | null;
  perMinuteRate: number | null;
  specialties: string[] | null;
  languages: string[] | null;
  availability: unknown;
  category: string | null;
}

function evaluateCompleteness(c: ConsultantRow): number {
  let s = 0;
  if ((c.bio ?? "").trim().length >= 20) s += 30;
  if ((c.perMinuteRate ?? 0) >= 10) s += 15;
  if ((c.specialties ?? []).length >= 1) s += 15;
  if ((c.languages ?? []).length >= 1) s += 10;
  if (c.category) s += 5;
  const av = c.availability;
  if (av && typeof av === "object" && Object.values(av).some(
    (b: unknown) => Array.isArray(b) && b.length > 0,
  )) s += 25;
  return s;
}

export default async function ConsultantPortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, role, supabase } = await getSession();
  if (!user) redirect("/admin/login?redirectedFrom=/admin/consultant/dashboard");
  if (role !== "CLIENT_ADMIN") redirect("/admin/login?error=wrong_portal");

  const [profileRes, consultantRes] = await Promise.all([
    supabase
      .from("User")
      .select("id, name, email, avatar, role, is_online")
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("Consultant")
      .select(
        "id, status, subdomain, isActive, bio, perMinuteRate, specialties, languages, availability, category",
      )
      .eq("userId", user.id)
      .maybeSingle(),
  ]);

  const profile = profileRes.data as ProfileRow | null;
  if (consultantRes.error) return renderUnavailable(consultantRes.error.code);
  let consultant = consultantRes.data as ConsultantRow | null;

  if (!consultant) {
    await supabase.rpc("self_heal_user");
    const retry = await supabase
      .from("Consultant")
      .select(
        "id, status, subdomain, isActive, bio, perMinuteRate, specialties, languages, availability, category",
      )
      .eq("userId", user.id)
      .maybeSingle();
    if (retry.error) return renderUnavailable(retry.error.code);
    consultant = retry.data as ConsultantRow | null;
  }

  if (!consultant) redirect("/consultant/onboarding");
  if (consultant.status === "SUSPENDED") redirect("/consultant/suspended");

  const pending = await supabase
    .from("Booking")
    .select("*", { count: "exact", head: true })
    .eq("consultantId", consultant.id)
    .eq("status", "PENDING");

  const score = evaluateCompleteness(consultant);

  return (
    <AppShell
      user={{
        name: profile?.name ?? null,
        email: profile?.email ?? user.email ?? "",
        avatar: profile?.avatar ?? null,
      }}
      role="CLIENT_ADMIN"
      subdomain={consultant.subdomain}
      completeness={score}
      isLive={consultant.status === "VERIFIED" && consultant.isActive}
      pendingBookings={pending.count ?? 0}
      online={Boolean(profile?.is_online)}
    >
      {consultant.status === "VERIFIED" && consultant.isActive && <PresenceHeartbeat />}
      {children}
    </AppShell>
  );
}

function renderUnavailable(code: string) {
  console.error("[consultant-portal] Consultant profile read failed", { code });
  return (
    <main className="mx-auto max-w-lg p-8">
      <h1 className="text-xl font-bold">Consultant workspace temporarily unavailable</h1>
      <p className="mt-2 text-muted-foreground">Your profile could not be loaded. Please try again.</p>
      <a className="mt-4 inline-block underline" href="/admin/consultant/dashboard">Reload workspace</a>
    </main>
  );
}
