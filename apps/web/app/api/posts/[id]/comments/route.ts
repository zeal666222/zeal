import { NextResponse } from "next/server";
import { createAdminClient, createServerClientFromCookies } from "@zeal/database/server";
import {getUserId} from "@/lib/auth";
import {withErrorHandler, AppError, ErrorCode} from "@/lib/errors";
import {serverPublish} from "@/lib/realtime/server";
import {z} from "zod";

export const dynamic = "force-dynamic";

const CommentSchema = z.object({
  content: z.string().min(1).max(1000),
  parentId: z.string().optional(),
});

export const GET = withErrorHandler(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id: postId } = await params;
  const admin = createAdminClient();

  const { data: post, error: postError } = await admin
    .from("Post")
    .select("id")
    .eq("id", postId)
    .or("isFlagged.is.null,isFlagged.eq.false")
    .eq("isArchived", false)
    .maybeSingle();

  if (postError) throw new AppError(postError.message, 500, ErrorCode.INTERNAL_SERVER);
  if (!post) throw new AppError("Post not found", 404, ErrorCode.NOT_FOUND);

  const { data: comments, error } = await admin
    .from("Comment")
    .select(`
      id, content, parentId, createdAt,
      author:User!authorId(id, username, name, avatar)
    `)
    .eq("postId", postId)
    .order("createdAt", { ascending: false })
    .limit(200);

  if (error) throw new AppError(error.message, 500, ErrorCode.INTERNAL_SERVER);
  return NextResponse.json({ comments });
});

export const POST = withErrorHandler(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const userId = await getUserId();
  if (!userId) throw new AppError("Unauthorized", 401, ErrorCode.AUTH_UNAUTHORIZED);
  const { id: postId } = await params;

  const body = await req.json();
  const { content, parentId } = CommentSchema.parse(body);

  const supabase = await createServerClientFromCookies();

  const { data: post, error: postError } = await supabase
    .from("Post").select("id").eq("id", postId).maybeSingle();
  if (postError) throw new AppError(postError.message, 500, ErrorCode.INTERNAL_SERVER);
  if (!post) throw new AppError("Post not found", 404, ErrorCode.NOT_FOUND);

  const { data: comment, error } = await supabase
    .from("Comment")
    .insert({ content, postId, authorId: userId, parentId: parentId || null })
    .select(`
      id, content, parentId, createdAt,
      author:User!authorId(id, username, name, avatar)
    `)
    .single();

  if (error) throw new AppError(error.message, 500, ErrorCode.INTERNAL_SERVER);

  const { data: newCount, error: countError } = await supabase.rpc(
    "increment_comment_count",
    { p_post_id: postId },
  );
  if (countError) {
    throw new AppError(`Comment was saved but its count could not be updated: ${countError.message}`, 500, ErrorCode.INTERNAL_SERVER);
  }

  const { data: postAfterCount, error: countReadError } = await supabase
    .from("Post")
    .select("commentCount")
    .eq("id", postId)
    .maybeSingle();
  if (countReadError) throw new AppError(countReadError.message, 500, ErrorCode.INTERNAL_SERVER);
  if (!postAfterCount) throw new AppError("Post not found after saving comment", 404, ErrorCode.NOT_FOUND);
  const commentCount = typeof newCount === "number" ? newCount : postAfterCount.commentCount;
  if (typeof commentCount !== "number") {
    throw new AppError("Comment count was not returned by the database", 500, ErrorCode.INTERNAL_SERVER);
  }

  void serverPublish("feed:posts", "UPDATE", {
    type: "UPDATE",
    record: { id: postId, commentCount },
  });

  return NextResponse.json({ comment, commentCount });
});
