import { NextResponse } from "next/server";
import { createServerClientFromCookies } from "@zeal/database/server";
import { withErrorHandler, AppError, ErrorCode, HTTP_STATUS } from "@/lib/errors";
import { NotificationService } from "@/lib/notifications/service";
import { resolveEffectiveUser, isReadOnlyMutationBlocked } from "@/lib/auth/impersonation-server";

export const POST = withErrorHandler(async (
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) => {
  const supabase = await createServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new AppError("Unauthorized", HTTP_STATUS.UNAUTHORIZED, ErrorCode.AUTH_UNAUTHORIZED);
  const callerRole = (user.app_metadata as { role?: string } | undefined)?.role ?? null;
  const identity = await resolveEffectiveUser(user.id, callerRole);
  if (identity.status === "unavailable") {
    return NextResponse.json({ error: "Impersonation service unavailable" }, { status: 503 });
  }
  if (isReadOnlyMutationBlocked(identity, "POST")) {
    return NextResponse.json(
      { error: "Read-only impersonation cannot modify data", code: "IMPERSONATION_READ_ONLY" },
      { status: 403 },
    );
  }
  const { id } = await params;

  await NotificationService.markAsRead(id, identity.effectiveUserId);
  return NextResponse.json({ success: true });
});
