import { NextResponse } from "next/server";
import {createAdminClient, createServerClientFromCookies} from "@zeal/database/server";
import {AppError, ErrorCode, withErrorHandler} from "@/lib/errors";
import { normalizeMediaUrl } from "@/lib/storage";
import { postIdSchema, visiblePost } from "@/lib/posts/engagement";
import { z } from "zod";
import { requestTiming } from "@/lib/api/request-timing";

export const dynamic = "force-dynamic";

type PostRow = Record<string, unknown> & { id: string; createdAt: string };
type PostRead = { data: PostRow[]; error: unknown };

// First-page rows are public and use the same visibility rules for all callers.
// Share only overlapping reads, keyed by the validated page size (1–50).
const firstPageReads = new Map<number, Promise<PostRead>>();

export const GET = withErrorHandler(async (req: Request) => {
  const timing = requestTiming();
  const url = new URL(req.url);
  const cursor = z.iso.datetime({ offset: true }).nullable().parse(url.searchParams.get("cursor"));
  const cursorId = postIdSchema.nullable().parse(url.searchParams.get("cursorId"));
  const limit = z.coerce.number().int().min(1).max(50).parse(url.searchParams.get("limit") ?? 10);
  const includeViewer = url.searchParams.get("viewer") !== "false";
  const admin = createAdminClient();

  // The author join needs a server-side client. Only project public author
  // fields and keep the same visibility rules as the post and comment reads.
  const readPosts = (): PromiseLike<PostRead> => {
    let query = visiblePost(admin
      .from("Post")
      .select(`
        id, content, mediaUrls, cheerCount, commentCount, shareCount, createdAt,
        author:User!authorId!inner (id, username, name, avatar)
      `))
      .order("createdAt", { ascending: false })
      .order("id", { ascending: false })
      .limit(limit + 1);

    if (cursor && cursorId) {
      // Give the feed index a timestamp bound while retaining the ID tie-breaker.
      query = query
        .lte("createdAt", cursor)
        .or(`createdAt.lt.${cursor},and(createdAt.eq.${cursor},id.lt.${cursorId})`);
    } else if (cursor) {
      query = query.lt("createdAt", cursor);
    }
    return query;
  };

  const existing = !cursor && !cursorId ? firstPageReads.get(limit) : undefined;
  const postsRead = existing
    ? timing.measure("db_posts_shared", () => existing)
    : timing.measure("db_posts", () => {
        if (cursor || cursorId) return readPosts();
        const pending = Promise.resolve(readPosts()).finally(() => firstPageReads.delete(limit));
        firstPageReads.set(limit, pending);
        return pending;
      });

  const viewer = includeViewer
    ? timing.measure("auth", async () => (await createServerClientFromCookies()).auth.getUser())
    : null;
  const [{ data, error }, auth] = await Promise.all([postsRead, viewer]);
  const user = auth?.data.user;
  if (error) throw new AppError("Could not load feed", 500, ErrorCode.INTERNAL_SERVER);
  const rows = data.slice(0, limit);
  const last = data.length > limit ? rows.at(-1) : undefined;
  const cheeredIds = new Set<string>();

  if (user && rows.length) {
    const { data: cheers, error: cheerError } = await timing.measure("db_cheers", () => admin.from("Cheer")
      .select("postId").eq("userId", user.id).in("postId", rows.map((row) => row.id)));
    if (cheerError) throw new AppError("Could not load cheer state", 500, ErrorCode.INTERNAL_SERVER);
    for (const cheer of cheers) cheeredIds.add(cheer.postId);
  }

  const posts = rows.map((p) => {
    const mediaUrls = Array.isArray(p.mediaUrls) ? p.mediaUrls.map((url) => normalizeMediaUrl(String(url))) : [];
    return {
      id: p.id,
      content: p.content,
      imageUrl: mediaUrls[0] ?? null,
      mediaUrls,
      author: p.author,
      cheerCount: p.cheerCount ?? 0,
      cheered: cheeredIds.has(p.id),
      commentCount: p.commentCount ?? 0,
      shareCount: p.shareCount,
      createdAt: p.createdAt,
    };
  });

  return timing.response(NextResponse.json({ posts, nextCursor: last?.createdAt, nextCursorId: last?.id }, {
    headers: { "Cache-Control": "private, no-store" },
  }));
});
