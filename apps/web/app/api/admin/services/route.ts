import { NextResponse } from "next/server";
import { requireAdminAPI } from "@/lib/auth/api-guard";
import { withErrorHandler } from "@/lib/errors";

export const dynamic = "force-dynamic";

export const GET = withErrorHandler(async () => {
  const guard = await requireAdminAPI("ADMIN");
  if (!guard.ok) return guard.response;
  const { admin } = guard;

  const [aiRes, humanRes] = await Promise.all([
    admin.from("AIConsultant").select("category, isActive"),
    admin.from("Consultant").select("category, status, isActive"),
  ]);

  if (aiRes.error && humanRes.error) {
    return NextResponse.json(
      { categories: [], totalAi: 0, totalHuman: 0, error: aiRes.error.message },
      { status: 500 },
    );
  }

  const map = new Map<string, { name: string; aiCount: number; humanCount: number; activeCount: number }>();
  const ensure = (raw: string | null | undefined) => {
    const name = (raw || "Uncategorized").trim() || "Uncategorized";
    let row = map.get(name);
    if (!row) {
      row = { name, aiCount: 0, humanCount: 0, activeCount: 0 };
      map.set(name, row);
    }
    return row;
  };

  for (const r of (aiRes.data ?? []) as Array<{ category?: string | null; isActive?: boolean | null }>) {
    const row = ensure(r.category);
    row.aiCount += 1;
    if (r.isActive) row.activeCount += 1;
  }
  for (const r of (humanRes.data ?? []) as Array<{ category?: string | null; status?: string | null; isActive?: boolean | null }>) {
    const row = ensure(r.category);
    row.humanCount += 1;
    if (r.isActive && r.status === "VERIFIED") row.activeCount += 1;
  }

  const categories = [...map.values()].sort((a, b) => (b.aiCount + b.humanCount) - (a.aiCount + a.humanCount));

  return NextResponse.json({
    categories,
    totalAi: (aiRes.data ?? []).length,
    totalHuman: (humanRes.data ?? []).length,
  });
});
