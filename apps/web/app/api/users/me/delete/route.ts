import { NextResponse } from "next/server";
import {createAdminClient} from "@zeal/database/server";
import {getSession} from "@/lib/auth/dal";
import {withErrorHandler, AppError, ErrorCode} from "@/lib/errors";
import {audit, requestMeta} from "@/lib/audit";

export const dynamic = "force-dynamic";

export const POST = withErrorHandler(async (req: Request) => {
  const session = await getSession();
  if (session.kind === "anonymous") throw new AppError("Unauthorized", 401, ErrorCode.AUTH_UNAUTHORIZED);
  if (session.mfaRequired && session.aal !== "aal2") {
    throw new AppError("Two-factor verification required before deleting your account.", 403, ErrorCode.AUTH_FORBIDDEN);
  }
  const userId = session.user.id;

  if (req.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") {
    throw new AppError("Expected a JSON request.", 415, ErrorCode.VALIDATION_INPUT);
  }

  const body = await req.json().catch(() => ({}));
  const confirmation = (body as { confirmation?: string } | null)?.confirmation;
  if (confirmation !== "DELETE") {
    throw new AppError("Type DELETE to confirm", 400, ErrorCode.VALIDATION_INPUT);
  }

  const admin = createAdminClient();
  const { data, error } = await admin.rpc("delete_own_account", { p_user_id: userId });

  if (!error && data?.error === "wallet_unsettled") {
    return NextResponse.json({ success: false, error: "Settle your wallet before deleting your account." }, { status: 409 });
  }
  if (error || data?.success !== true) {
    throw new AppError("Could not delete account data.", 500, ErrorCode.INTERNAL_DATABASE);
  }

  const meta = requestMeta(req);
  await audit({
    userId,
    action: "user.self_delete",
    targetType: "user",
    targetId: userId,
    ip: meta.ip,
    userAgent: meta.userAgent,
    success: true,
  });

  return NextResponse.json({ success: true });
});
