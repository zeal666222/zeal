// apps/admin/app/api/consultant/clients/route.ts
import {NextResponse} from "next/server";
import {createServerClientFromCookies} from "@zeal/database/server";

export const dynamic = "force-dynamic";

interface BookingRow { userId: string | null; scheduledAt: string }
interface UserRow { id: string; name: string | null; username: string | null; email: string | null }

export async function GET() {
  const supabase = await createServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data: consultant, error: consultantError } = await supabase
    .from("Consultant").select("id").eq("userId", user.id).maybeSingle();
  if (consultantError) return NextResponse.json({ error: "Could not load clients" }, { status: 503 });
  if (!consultant) return NextResponse.json({ clients: [] });

  const { data: bookingsRaw, error: bookingsError } = await supabase
    .from("Booking")
    .select("userId, scheduledAt")
    .eq("consultantId", consultant.id)
    .not("userId", "is", null)
    .order("scheduledAt", { ascending: false });
  if (bookingsError) return NextResponse.json({ error: "Could not load clients" }, { status: 503 });

  const bookings = (bookingsRaw ?? []) as BookingRow[];
  const stats = new Map<string, { sessions: number; lastSessionAt: string }>();
  for (const b of bookings) {
    if (!b.userId) continue;
    const existing = stats.get(b.userId);
    if (existing) {
      existing.sessions += 1;
      if (b.scheduledAt > existing.lastSessionAt) existing.lastSessionAt = b.scheduledAt;
    } else {
      stats.set(b.userId, { sessions: 1, lastSessionAt: b.scheduledAt });
    }
  }

  const ids = Array.from(stats.keys());
  if (ids.length === 0) return NextResponse.json({ clients: [] });

  const { data: usersRaw, error: usersError } = await supabase
    .from("User").select("id, name, username, email").in("id", ids);
  if (usersError) return NextResponse.json({ error: "Could not load client details" }, { status: 503 });

  const users = new Map(((usersRaw ?? []) as UserRow[]).map((user) => [user.id, user]));
  return NextResponse.json({
    clients: [...stats].map(([id, stat]) => {
      const user = users.get(id);
      return {
        id, name: user?.name || user?.username || null, email: user?.email ?? null,
        lastSessionAt: stat.lastSessionAt, sessions: stat.sessions,
      };
    }),
  });
}
