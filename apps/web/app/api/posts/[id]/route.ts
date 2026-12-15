import { NextResponse } from "next/server";
import { createAdminClient, createServerClientFromCookies } from "@zeal/database/server";
import {getUserId} from "@/lib/auth";
import {withErrorHandler, AppError, ErrorCode} from "@/lib/errors";
import { normalizeMediaUrl } from "@/lib/storage";

export const dynamic = "force-dynamic";

export const GET = withErrorHandler(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const admin = createAdminClient();

  const { data: post, error } = await admin
    .from("Post")
    .select(`
      id, content, mediaUrls, cheerCount, commentCount, shareCount, createdAt,
      author:User!authorId(id, username, name, avatar)
    `)
    .eq("id", id)
    .or("isFlagged.is.null,isFlagged.eq.false")
    .eq("isArchived", false)
    .maybeSingle();

  if (error) throw new AppError(error.message, 500, ErrorCode.INTERNAL_SERVER);
  if (!post) throw new AppError("Post not found", 404, ErrorCode.NOT_FOUND);

  let isCheered = false;
  const userId = await getUserId();
  if (userId) {
    const supabase = await createServerClientFromCookies();
    const { data: cheer, error: cheerError } = await supabase
      .from("Cheer")
      .select("id")
      .eq("postId", id)
      .eq("userId", userId)
      .maybeSingle();
    if (cheerError) throw new AppError(cheerError.message, 500, ErrorCode.INTERNAL_SERVER);
    isCheered = Boolean(cheer);
  }

  const p = post as any;
  return NextResponse.json({
    post: {
      id: p.id,
      content: p.content,
      imageUrl: Array.isArray(p.mediaUrls) && p.mediaUrls.length ? normalizeMediaUrl(String(p.mediaUrls[0])) : null,
      author: p.author,
      cheerCount: p.cheerCount,
      isCheered,
      commentCount: p.commentCount,
      shareCount: p.shareCount,
      createdAt: p.createdAt,
    },
  });
});
