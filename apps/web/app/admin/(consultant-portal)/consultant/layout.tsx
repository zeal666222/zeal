// apps/admin/app/consultant/layout.tsx
// SERVER guard. Reads role from DB. No middleware.

import { redirect } from "next/navigation";
import { getSession } from "@zeal/database/session";
import { AppShell } from "@/components/admin/consultant/AppShell";

export const dynamic = "force-dynamic";

interface ProfileRow {
  name: string | null;
  email: string | null;
  avatar: string | null;
  is_online: boolean | null;
}
interface ConsultantRow {
  id: string;
  status: string;
  subdomain: string | null;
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

export default async function ConsultantLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, role, supabase } = await getSession();
  if (!user) redirect("/admin/login?redirectedFrom=/admin/consultant/dashboard");
  if (role !== "CLIENT_ADMIN") redirect("/admin/login?error=wrong_portal");

  const userId = user.id;
  const readConsultant = () => supabase
    .from("Consultant")
    .select(
      "id, status, subdomain, bio, perMinuteRate, specialties, languages, availability, category",
    )
    .eq("userId", userId)
    .maybeSingle();

  async function loadConsultantAndPending() {
    const { data } = await readConsultant();
    let consultant = data as ConsultantRow | null;
    if (!consultant) {
      await supabase.rpc("self_heal_user");
      const retry = await readConsultant();
      consultant = retry.data as ConsultantRow | null;
    }
    if (!consultant) return null;

    const pending = await supabase
      .from("Booking")
      .select("*", { count: "exact", head: true })
      .eq("consultantId", consultant.id)
      .eq("status", "PENDING");
    return { consultant, pendingBookings: pending.count ?? 0 };
  }

  const [profileRes, consultantData] = await Promise.all([
    supabase
      .from("User")
      .select("name, email, avatar, is_online")
      .eq("id", userId)
      .maybeSingle(),
    loadConsultantAndPending(),
  ]);

  if (!consultantData) redirect("/admin/login");

  const profile = profileRes.data as ProfileRow | null;
  const { consultant, pendingBookings } = consultantData;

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
      isLive={score >= 60 && consultant.status === "VERIFIED"}
      pendingBookings={pendingBookings}
      online={Boolean(profile?.is_online)}
    >
      {children}
    </AppShell>
  );
}
