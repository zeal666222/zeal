// ═══════════════════════════════════════════════════════════════════════════════
// Super Admin — Content Moderation Queue
// GET  /api/admin/content?severity=  → { posts: [...] } for the moderation page
// POST /api/admin/content            → { action: approve|reject|delete, ids[] }
// ═══════════════════════════════════════════════════════════════════════════════

import { NextResponse } from "next/server";
import { requireAdminAPI, logAdminAction } from "@/lib/auth/api-guard";
import { readPendingPostReports } from "@/lib/posts/moderation";
import { postIdSchema } from "@/lib/posts/engagement";

export const dynamic = "force-dynamic";

type Severity = "low" | "medium" | "high";

function deriveSeverity(p: { isFlagged?: boolean | null; isArchived?: boolean | null }): Severity {
  if (p.isFlagged) return "high";
  if (p.isArchived) return "medium";
  return "low";
}

// ─── GET — flagged / archived posts pending review ───────────────────────────
export async function GET(req: Request) {
  const guard = await requireAdminAPI("SUPPORT");
  if (!guard.ok) return guard.response;
  const { admin } = guard;

  const severity = new URL(req.url).searchParams.get("severity") ?? "all";

  const { reports, error: reportError } = await readPendingPostReports(admin);
  if (reportError) return NextResponse.json({ error: "Could not load post reports" }, { status: 500 });
  const reportedIds = [...reports.keys()].join(",");
  const filters = ["isFlagged.eq.true", "isArchived.eq.true"];
  if (reportedIds) filters.push(`id.in.(${reportedIds})`);
  const { data, error } = await admin
    .from("Post")
    .select('id, content, "mediaUrls", "isFlagged", "isArchived", createdAt, author:User!authorId(id, name, username, avatar)')
    .or(filters.join(","))
    .order("createdAt", { ascending: false })
    .limit(200);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const posts = (data ?? [])
    .map((p: Record<string, unknown>) => {
      const report = reports.get(String(p.id));
      const sev = deriveSeverity({
        isFlagged: p.isFlagged as boolean | null,
        isArchived: p.isArchived as boolean | null,
      });
      const author = p.author as { name?: string; username?: string } | null;
      return {
        id: p.id,
        content: (p.content as string) ?? "",
        createdAt: p.createdAt,
        isFlagged: Boolean(p.isFlagged),
        isArchived: Boolean(p.isArchived),
        severity: sev,
        reason: report?.reason ?? (p.isFlagged
          ? "Reported by users"
          : "Archived"),
        reporter: report ? report.name || report.username || "unknown" : author?.name || author?.username || "unknown",
      };
    })
    .filter((p: { severity: Severity }) => severity === "all" || p.severity === severity);

  return NextResponse.json({ posts });
}

// ─── POST — bulk moderation action ───────────────────────────────────────────
export async function POST(req: Request) {
  const guard = await requireAdminAPI("SUPPORT");
  if (!guard.ok) return guard.response;
  const { admin, userId: adminId } = guard;

  let body: { action?: unknown; ids?: unknown };
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const action = body.action;
  const ids = Array.isArray(body.ids)
    ? body.ids.filter((x): x is string => typeof x === "string").slice(0, 100)
    : [];

  if (!["approve", "reject", "delete"].includes(String(action)) || ids.length === 0 ||
    ids.some((id) => !postIdSchema.safeParse(id).success)) {
    return NextResponse.json({ error: "Invalid action or ids" }, { status: 400 });
  }

  const { error } = await admin.rpc("moderate_reported_posts", {
    p_post_ids: ids, p_reviewer_id: adminId, p_action: action,
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  for (const id of ids) {
    await logAdminAction(admin, {
      adminId,
      action: `content.moderation_${action}`,
      targetType: "post",
      targetId: id,
    });
  }

  return NextResponse.json({ success: true, action, count: ids.length });
}
