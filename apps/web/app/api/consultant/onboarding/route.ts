import { NextResponse } from "next/server";
import {
  consultantApplicationSchema,
  formatConsultantApplicationError,
} from "@/lib/auth/consultant-application";
import { createAdminClient, createServerClientFromCookies } from "@zeal/database/server";
import { AppError, ErrorCode, withErrorHandler } from "@/lib/errors";

export const dynamic = "force-dynamic";

export const POST = withErrorHandler(async (req: Request) => {
  const supabase = await createServerClientFromCookies();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    throw new AppError("Unauthorized", 401, ErrorCode.AUTH_UNAUTHORIZED);
  }

  const parsed = consultantApplicationSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    throw new AppError(
      formatConsultantApplicationError(parsed.error),
      400,
      ErrorCode.VALIDATION_INPUT,
    );
  }

  const admin = createAdminClient();
  if (!user.email) throw new AppError("An email address is required.", 400, ErrorCode.VALIDATION_INPUT);

  const { application, ...professional } = parsed.data;
  const { data, error } = await admin.rpc("submit_consultant_application", {
    p_user_id: user.id,
    p_profile: professional,
    p_details: { ...application, email: user.email },
  });
  if (error) {
    throw new AppError("We couldn't save your application. Please retry.", 500, ErrorCode.INTERNAL_DATABASE);
  }
  if (!data) {
    return NextResponse.json({ error: "This application is no longer open for edits." }, { status: 409 });
  }
  return NextResponse.json({ success: true, consultant: data });
});
