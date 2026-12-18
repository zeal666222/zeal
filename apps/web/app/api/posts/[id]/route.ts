import { NextResponse } from "next/server";
import {createAdminClient, createServerClientFromCookies} from "@zeal/database/server";
import {withErrorHandler, AppError, ErrorCode} from "@/lib/errors";
import { normalizeMediaUrl } from "@/lib/storage";
import { postIdSchema, visiblePost } from "@/lib/posts/engagement";

export const dynamic = "force-dynamic";

export const GET = withErrorHandler(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const id = postIdSchema.parse((await params).id);
  const admin = createAdminClient();
  const getCheer = async () => {
    const supabase = await createServerClientFromCookies();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return false;
    const { data, error } = await admin.from("Cheer").select("id")
      .eq("postId", id).eq("userId", user.id).maybeSingle();
    if (error) throw new AppError("Could not load cheer state", 500, ErrorCode.INTERNAL_SERVER);
    return Boolean(data);
  };

  const [{ data: post, error }, cheered] = await Promise.all([
    visiblePost(admin
      .from("Post")
      .select(`
        id, content, mediaUrls, cheerCount, commentCount, shareCount, createdAt,
        author:User!authorId(id, username, name, avatar)
      `)
      .eq("id", id)).maybeSingle(),
    getCheer(),
  ]);

  if (error) throw new AppError("Could not load post", 500, ErrorCode.INTERNAL_SERVER);
  if (!post) throw new AppError("Post not found", 404, ErrorCode.NOT_FOUND);

  const mediaUrls = Array.isArray(post.mediaUrls)
    ? post.mediaUrls.map((url: string) => normalizeMediaUrl(url))
    : [];
  return NextResponse.json({
    post: {
      ...post,
      imageUrl: mediaUrls[0] ?? null,
      mediaUrls,
      cheered,
    },
  }, { headers: { "Cache-Control": "private, no-store" } });
});
