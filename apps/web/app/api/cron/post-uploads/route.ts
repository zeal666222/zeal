import { NextResponse } from "next/server";
import { AppError, ErrorCode, withErrorHandler } from "@/lib/errors";
import { cleanAbandonedPostUploads } from "@/lib/storage/post-drafts";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const GET = withErrorHandler(async (request: Request) => {
  const secret = process.env.CRON_SECRET;
  if (!secret?.trim() || request.headers.get("authorization") !== `Bearer ${secret}`) {
    throw new AppError("Unauthorized", 401, ErrorCode.AUTH_UNAUTHORIZED);
  }
  const result = await cleanAbandonedPostUploads();
  return NextResponse.json(result, { status: result.failed ? 503 : 200 });
});
