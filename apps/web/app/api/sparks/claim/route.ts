import { NextResponse } from "next/server";
import { getUserId } from "@/lib/auth";
import { AppError, ErrorCode, withErrorHandler } from "@/lib/errors";

export const dynamic = "force-dynamic";

export const POST = withErrorHandler(async () => {
  if (!(await getUserId())) {
    throw new AppError("Unauthorized", 401, ErrorCode.AUTH_UNAUTHORIZED);
  }

  // Quest payouts require a server-owned reward catalog and eligibility rules.
  return NextResponse.json({ error: "Quest rewards are currently unavailable." }, { status: 503 });
});
