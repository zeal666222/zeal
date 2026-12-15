import { NextResponse } from "next/server";
import { requireAdminAPI, logAdminAction } from "@/lib/auth/api-guard";
import { withErrorHandler, AppError, ErrorCode } from "@/lib/errors";

export const dynamic = "force-dynamic";

const ALLOWED_ACTIONS = ["SUSPEND", "REACTIVATE", "FEATURE", "UNFEATURE", "SET_RATE"] as const;

export const GET = withErrorHandler(async (req: Request) => {
  const guard = await requireAdminAPI("ADMIN");
  if (!guard.ok) return guard.response;
  const { admin } = guard;

  const url = new URL(req.url);
  const status = url.searchParams.get("status");
  const page = Math.max(parseInt(url.searchParams.get("page") || "1"), 1);
  const limit = Math.min(parseInt(url.searchParams.get("limit") || "50"), 200);
  const from = (page - 1) * limit;

  let q = admin
    .from("Consultant")
    .select(`id, category, specialties, languages, perMinuteRate, rating, sparkScore,
      status, isActive, isVerified, subdomain, subdomainActive, createdAt,
      user:User!userId(id, name, email, username, avatar, is_online)`, { count: "exact" })
    .order("createdAt", { ascending: false })
    .range(from, from + limit - 1);

  if (status) q = q.eq("status", status);

  const { data, error, count } = await q;
  if (error) throw new AppError(error.message, 500, ErrorCode.INTERNAL_DATABASE, { context: "admin.consultants.list" });

  return NextResponse.json({
    consultants: data ?? [],
    pagination: { page, limit, total: count ?? 0, pages: Math.ceil((count ?? 0) / limit) },
  });
});

export const POST = withErrorHandler(async (req: Request) => {
  const guard = await requireAdminAPI("ADMIN");
  if (!guard.ok) return guard.response;
  const { admin, userId: adminId } = guard;

  let body: { consultantId?: string; action?: string; value?: unknown };
  try { body = await req.json(); } catch {
    throw new AppError("Invalid JSON", 400, ErrorCode.VALIDATION_INPUT);
  }

  const { consultantId, action, value } = body;
  if (!consultantId || !action || !ALLOWED_ACTIONS.includes(action as typeof ALLOWED_ACTIONS[number])) {
    throw new AppError("Invalid consultantId or action", 400, ErrorCode.VALIDATION_INPUT);
  }

  let update: Record<string, unknown> = {};
  switch (action) {
    case "SUSPEND": update = { isActive: false, status: "SUSPENDED" }; break;
    case "REACTIVATE": update = { isActive: true, status: "VERIFIED" }; break;
    case "FEATURE": update = { isVerified: true }; break;
    case "UNFEATURE": update = { isVerified: false }; break;
    case "SET_RATE": update = { perMinuteRate: Number(value) }; break;
  }

  let query = admin.from("Consultant").update(update).eq("id", consultantId);
  // Applications must go through the verification RPC, which also provisions
  // the consultant's portal role and records the review.
  if (action === "SUSPEND") query = query.eq("status", "VERIFIED");
  if (action === "REACTIVATE") query = query.eq("status", "SUSPENDED");
  const { data: result, error } = await query.select("id, status, isActive, perMinuteRate").maybeSingle();
  if (error) throw new AppError("Consultant status could not be updated.", 500, ErrorCode.INTERNAL_DATABASE);
  if (!result) throw new AppError("Consultant not found or status has changed.", 409, ErrorCode.VALIDATION_INPUT);

  await logAdminAction(admin, { adminId, action, targetType: "consultant", targetId: consultantId, metadata: { value } });

  return NextResponse.json({ consultant: result, action });
});
