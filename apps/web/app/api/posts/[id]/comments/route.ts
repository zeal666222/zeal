import { NextResponse } from "next/server";
import { createAdminClient } from "@zeal/database/server";
import { withErrorHandler } from "@/lib/errors";
import { withAuth } from "@/lib/infra/guards";
import { readBoundedJson } from "@/lib/infra/request-json";
import { postIdSchema, throwEngagementError, visiblePost } from "@/lib/posts/engagement";
import { z } from "zod";

export const dynamic = "force-dynamic";

const CommentSchema = z.object({
  content: z.string().trim().min(1).max(1000),
  parentId: z.union([postIdSchema, z.literal("")]).optional(),
  commentId: postIdSchema.optional(),
});

const CursorSchema = z.object({
  createdAt: z.iso.datetime({ offset: true }),
  id: postIdSchema,
});

const PAGE_SIZE = 200;

export const GET = withErrorHandler(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const postId = postIdSchema.parse((await params).id);
  const search = new URL(req.url).searchParams;
  const cursor = search.has("before") || search.has("beforeId")
    ? CursorSchema.parse({ createdAt: search.get("before"), id: search.get("beforeId") })
    : undefined;
  const admin = createAdminClient();

  let query = visiblePost(admin.from("Post").select(`
    commentCount,
    comments:Comment!postId(
      id, content, parentId, createdAt,
      author:User!authorId(id, username, name, avatar)
    )
  `).eq("id", postId))
    .order("createdAt", { ascending: false, referencedTable: "comments" })
    .order("id", { ascending: false, referencedTable: "comments" })
    .limit(PAGE_SIZE + 1, { referencedTable: "comments" });
  if (cursor) {
    query = query.or(`createdAt.lt.${cursor.createdAt},and(createdAt.eq.${cursor.createdAt},id.lt.${cursor.id})`, {
      referencedTable: "comments",
    });
  }

  const { data: post, error } = await query.maybeSingle();
  if (error) {
    console.error("[posts.comments.list]", error.code);
    throwEngagementError(undefined, "Could not load comments");
  }
  if (!post) throwEngagementError("post_not_found", "Could not load comments");

  const comments = post.comments.slice(0, PAGE_SIZE);
  const last = comments.at(-1);
  const nextCursor = post.comments.length > PAGE_SIZE && last
    ? { createdAt: last.createdAt, id: last.id }
    : null;
  return NextResponse.json({ comments, nextCursor, commentCount: post.commentCount });
});

export const POST = withErrorHandler(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const postId = postIdSchema.parse((await params).id);
  const { supabase } = await withAuth();

  const { content, parentId, commentId } = CommentSchema.parse(await readBoundedJson(req, 8192));
  const { data, error } = await supabase.rpc("create_post_comment", {
    p_post_id: postId,
    p_content: content,
    p_parent_id: parentId || null,
    p_comment_id: commentId ?? null,
  });

  if (error) console.error("[posts.comments.create]", error.code);
  if (!data?.comment) throwEngagementError(data?.error, "Could not save comment");

  return NextResponse.json({ comment: data.comment, commentCount: data.commentCount });
});
