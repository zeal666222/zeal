import { NextResponse } from "next/server";
import { AppError, ErrorCode, withErrorHandler } from "@/lib/errors";
import { cleanAbandonedPostUploads } from "@/lib/storage/post-drafts";
import { cleanAbandonedChatUploads } from "@/lib/chat/attachment-storage";
import { isHumanChatMaintenanceEnabled } from "@/lib/chat/maintenance";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const GET = withErrorHandler(async (request: Request) => {
  const secret = process.env.CRON_SECRET;
  if (!secret?.trim() || request.headers.get("authorization") !== `Bearer ${secret}`) {
    throw new AppError("Unauthorized", 401, ErrorCode.AUTH_UNAUTHORIZED);
  }
  const chatCleanup = isHumanChatMaintenanceEnabled()
    ? Promise.resolve({ paused: true, removed: 0, failed: 0 })
    : cleanAbandonedChatUploads();
  const [posts, uploads] = await Promise.allSettled([cleanAbandonedPostUploads(), chatCleanup]);
  if (posts.status === "rejected") throw posts.reason;
  const chat = uploads.status === "fulfilled" ? uploads.value : { removed: 0, failed: 1 };
  return NextResponse.json({ ...posts.value, chat }, { status: posts.value.failed || chat.failed ? 503 : 200 });
});
