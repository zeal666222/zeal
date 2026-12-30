import { NextResponse } from "next/server";
import { requireAdminAPI, logAdminAction } from "@/lib/auth/api-guard";
import { withErrorHandler, AppError, ErrorCode } from "@/lib/errors";
import { safeQuery } from "@/lib/infra/guards";
import { isVapidConfigured } from "@/lib/notifications/web-push";
import { sendPushToUser } from "@/lib/notifications/web-push-provider";

export const dynamic = "force-dynamic";

export const GET = withErrorHandler(async (req: Request) => {
  const guard = await requireAdminAPI("SUPER_ADMIN");
  if (!guard.ok) return guard.response;
  const { admin } = guard;

  const url = new URL(req.url);
  const segment = url.searchParams.get("segment") || "all";

  const [allRes, usersRes, consultantsRes] = await Promise.all([
    admin.from("User").select("id", { count: "exact", head: true }),
    admin.from("User").select("id", { count: "exact", head: true }).eq("role", "USER"),
    admin.from("Consultant").select("userId", { count: "exact", head: true }).eq("status", "VERIFIED"),
  ]);

  let recipients: Array<{ id: string; name: string; role: string }> = [];
  if (segment === "consultants") {
    const { data: cons } = await admin
      .from("Consultant")
      .select("userId")
      .eq("status", "VERIFIED")
      .limit(50);
    const ids = [...new Set((cons ?? []).map((c: { userId: string }) => c.userId).filter(Boolean))];
    if (ids.length > 0) {
      const { data: users } = await admin
        .from("User")
        .select("id, name, username, email, role")
        .in("id", ids)
        .limit(50);
      recipients = (users ?? []).map((u: { id: string; name?: string | null; username?: string | null; email?: string | null; role?: string | null }) => ({
        id: u.id,
        name: u.name || u.username || u.email || "Unnamed",
        role: u.role || "CONSULTANT",
      }));
    }
  } else if (segment === "users") {
    const { data: users } = await admin
      .from("User")
      .select("id, name, username, email, role")
      .eq("role", "USER")
      .limit(50);
    recipients = (users ?? []).map((u: { id: string; name?: string | null; username?: string | null; email?: string | null; role?: string | null }) => ({
      id: u.id,
      name: u.name || u.username || u.email || "Unnamed",
      role: u.role || "USER",
    }));
  } else {
    const { data: users } = await admin
      .from("User")
      .select("id, name, username, email, role")
      .limit(50);
    recipients = (users ?? []).map((u: { id: string; name?: string | null; username?: string | null; email?: string | null; role?: string | null }) => ({
      id: u.id,
      name: u.name || u.username || u.email || "Unnamed",
      role: u.role || "USER",
    }));
  }

  return NextResponse.json(
    {
      counts: {
        all: allRes.count ?? 0,
        users: usersRes.count ?? 0,
        consultants: consultantsRes.count ?? 0,
      },
      recipients,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
});

export const POST = withErrorHandler(async (req: Request) => {
  const guard = await requireAdminAPI("SUPER_ADMIN");
  if (!guard.ok) return guard.response;
  const { admin, userId: adminId } = guard;

  let body: { message?: string; segment?: string };
  try { body = await req.json(); } catch {
    throw new AppError("Invalid JSON", 400, ErrorCode.VALIDATION_INPUT);
  }

  const message = (body.message || "").trim();
  const segment = body.segment || "all";

  if (!message || message.length > 500) {
    throw new AppError("Message required (max 500 chars)", 400, ErrorCode.VALIDATION_INPUT);
  }
  if (!["all", "users", "consultants"].includes(segment)) {
    throw new AppError("Invalid segment", 400, ErrorCode.VALIDATION_INPUT);
  }

  let userIds: string[] = [];

  if (segment === "consultants") {
    const data = await safeQuery<Array<{ userId: string }>>(
      admin.from("Consultant").select("userId").eq("status", "VERIFIED").limit(5000),
      "broadcast.consultants",
    );
    userIds = (data ?? []).map((c) => c.userId);
  } else if (segment === "users") {
    const data = await safeQuery<Array<{ id: string }>>(
      admin.from("User").select("id").eq("role", "USER").limit(5000),
      "broadcast.users",
    );
    userIds = (data ?? []).map((u) => u.id);
  } else {
    const data = await safeQuery<Array<{ id: string }>>(
      admin.from("User").select("id").limit(5000),
      "broadcast.all",
    );
    userIds = (data ?? []).map((u) => u.id);
  }

  // Deduplicate and filter empty IDs so no recipient receives duplicate rows.
  userIds = [...new Set(userIds.filter((id): id is string => typeof id === "string" && id.length > 0))];

  if (userIds.length === 0) return NextResponse.json({ sent: 0, segment, pushConfigured: isVapidConfigured(), pushDispatched: false });

  const rows = userIds.map((userId) => ({ userId, type: "system", message, actorId: adminId, read: false }));

  // Verify the Notification insert actually succeeded — never report success on DB failure.
  const { error: insertError } = await admin.from("Notification").insert(rows);
  if (insertError) {
    throw new AppError("Failed to persist broadcast notifications", 500);
  }

  const pushConfigured = isVapidConfigured();
  if (pushConfigured) {
    const pushPayload = { title: "Zeal Announcement", body: message, url: "/notifications", tag: "zeal-broadcast" };
    const BATCH_SIZE = 25;
    void (async () => {
      for (let i = 0; i < userIds.length; i += BATCH_SIZE) {
        await Promise.allSettled(
          userIds.slice(i, i + BATCH_SIZE).map((userId) => sendPushToUser(admin, userId, pushPayload)),
        );
      }
    })().catch(() => {});
  }

  await logAdminAction(admin, {
    adminId, action: "BROADCAST", targetType: "segment", targetId: segment,
    metadata: { message: message.slice(0, 100), sent: userIds.length },
  });

  return NextResponse.json({ sent: userIds.length, segment, pushConfigured, pushDispatched: pushConfigured });
});
