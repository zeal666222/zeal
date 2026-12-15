import { NextResponse } from "next/server";
import { createAdminClient, createServerClientFromCookies } from "@zeal/database/server";
import {withErrorHandler} from "@/lib/errors";
import {getUserId} from "@/lib/auth";
import { normalizeMediaUrl } from "@/lib/storage";

export const dynamic = "force-dynamic";

export const GET = withErrorHandler(async (req: Request) => {
  const admin = createAdminClient();
  const url = new URL(req.url);
  const cursor = url.searchParams.get("cursor");
  const limit = parseInt(url.searchParams.get("limit") || "10");

  let q = admin
    .from("Post")
    .select(`
      id, content, mediaUrls, cheerCount, commentCount, shareCount, createdAt,
      author:User!authorId (id, username, name, avatar)
    `)
    .or("isFlagged.is.null,isFlagged.eq.false")
    .eq("isArchived", false)
    .order("createdAt", { ascending: false })
    .limit(limit + 1);

  if (cursor) q = q.lt("createdAt", cursor);

  const { data, error } = await q;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const postsData = data ?? [];
  let nextCursor: string | undefined;
  if (postsData.length > limit) {
    const last = postsData.pop();
    nextCursor = (last as any)?.createdAt;
  }

  const userId = await getUserId();
  const cheeredPostIds = new Set<string>();
  if (userId && postsData.length > 0) {
    const supabase = await createServerClientFromCookies();
    const { data: cheers, error: cheersError } = await supabase
      .from("Cheer")
      .select("postId")
      .eq("userId", userId)
      .in("postId", postsData.map((post: { id: string }) => post.id));
    if (cheersError) {
      return NextResponse.json({ error: cheersError.message }, { status: 500 });
    }
    for (const cheer of cheers ?? []) cheeredPostIds.add(cheer.postId);
  }

  const posts = postsData
    .filter((p: { author?: unknown }) => p.author)
    .map((p: Record<string, unknown>) => ({
    id: p.id,
    content: p.content,
    imageUrl: Array.isArray(p.mediaUrls) && p.mediaUrls.length ? normalizeMediaUrl(String(p.mediaUrls[0])) : null,
    author: p.author,
    cheerCount: p.cheerCount,
    isCheered: cheeredPostIds.has(String(p.id)),
    commentCount: p.commentCount,
    shareCount: p.shareCount,
    createdAt: p.createdAt,
  }));

  return NextResponse.json({ posts, nextCursor });
});
