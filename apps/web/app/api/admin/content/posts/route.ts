import {NextResponse} from "next/server";
import {requireAdminAPI, logAdminAction} from "@/lib/auth/api-guard";
import {postIdSchema} from "@/lib/posts/engagement";
import {searchPattern} from "@/lib/admin/search-pattern";

export const dynamic = "force-dynamic";

const POST_SELECT = 'id, content, "mediaUrls", "isFlagged", "isArchived", "cheerCount", "commentCount", "createdAt", "updatedAt", author:User!authorId(id, name, username, avatar)';

export async function GET(req: Request) {
  const guard = await requireAdminAPI("SUPPORT");
  if (!guard.ok) return guard.response;

  const url = new URL(req.url);
  const q = (url.searchParams.get("q") || "").trim().slice(0, 80);
  const filter = url.searchParams.get("filter") || "all"; // all | flagged | archived
  const page = Math.max(1, parseInt(url.searchParams.get("page") || "1", 10) || 1);
  const pageSize = Math.min(50, Math.max(5, parseInt(url.searchParams.get("pageSize") || "20", 10) || 20));

  let query = guard.admin
    .from("Post")
    .select(q ? `${POST_SELECT}, authorMatch:User!authorId()` : POST_SELECT, {count: "exact"});

  if (filter === "flagged") query = query.eq("isFlagged", true);
  else if (filter === "archived") query = query.eq("isArchived", true);
  else query = query.eq("isArchived", false);

  if (q) {
    const pattern = searchPattern(q);
    // Filter through an empty embed so content-only matches retain their author details.
    query = query
      .or(`name.ilike.${pattern},username.ilike.${pattern}`, {referencedTable: "authorMatch"})
      .or(`content.ilike.${pattern},authorMatch.not.is.null`);
  }

  const from = (page - 1) * pageSize;
  const {data, error, count} = await query
    .order("createdAt", {ascending: false})
    .order("id", {ascending: false})
    .range(from, from + pageSize - 1)
    .abortSignal(req.signal);

  if (error) {
    if (!req.signal.aborted) console.error("[admin/content/posts] list query failed", error.code, error.message);
    return NextResponse.json({error: "Could not load posts"}, {status: 500});
  }
  const total = count ?? 0;
  return NextResponse.json({
    items: data ?? [],
    total,
    page,
    pageSize,
    pages: Math.max(1, Math.ceil(total / pageSize)),
  });
}

export async function PATCH(req: Request) {
  const guard = await requireAdminAPI("SUPPORT");
  if (!guard.ok) return guard.response;
  const {admin, userId: adminId} = guard;

  let body: {postId?: string; content?: string};
  try { body = await req.json(); } catch {
    return NextResponse.json({error: "Invalid JSON"}, {status: 400});
  }
  const {postId, content} = body;
  if (!postId || typeof content !== "string" || !content.trim() || content.length > 5000) {
    return NextResponse.json({error: "postId and content (1-5000 chars) required"}, {status: 400});
  }

  const {error} = await admin.from("Post")
    .update({content: content.trim(), updatedAt: new Date().toISOString()})
    .eq("id", postId);
  if (error) return NextResponse.json({error: error.message}, {status: 500});

  await logAdminAction(admin, {
    adminId,
    action: "content.edit_post",
    targetType: "post",
    targetId: postId,
  });
  return NextResponse.json({success: true});
}

export async function POST(req: Request) {
  const guard = await requireAdminAPI("SUPPORT");
  if (!guard.ok) return guard.response;
  const {admin, userId: adminId} = guard;

  let body: {postId?: string; action?: "dismiss" | "archive" | "restore"};
  try { body = await req.json(); } catch {
    return NextResponse.json({error: "Invalid JSON"}, {status: 400});
  }
  const {postId, action} = body;
  if (!postIdSchema.safeParse(postId).success || !action || !["dismiss", "archive", "restore"].includes(action)) {
    return NextResponse.json({error: "Invalid postId or action"}, {status: 400});
  }

  const {error} = await admin.rpc("moderate_reported_posts", {
    p_post_ids: [postId], p_reviewer_id: adminId, p_action: action,
  });
  if (error) return NextResponse.json({error: error.message}, {status: 500});

  await logAdminAction(admin, {
    adminId,
    action: `content.${action}_post`,
    targetType: "post",
    targetId: postId,
  });
  return NextResponse.json({success: true, action});
}

export async function DELETE(req: Request) {
  const guard = await requireAdminAPI("SUPPORT");
  if (!guard.ok) return guard.response;
  const {admin, userId: adminId} = guard;

  let body: {postId?: string};
  try { body = await req.json(); } catch {
    return NextResponse.json({error: "Invalid JSON"}, {status: 400});
  }
  const {postId} = body;
  if (!postIdSchema.safeParse(postId).success) return NextResponse.json({error: "Valid postId required"}, {status: 400});

  const {error} = await admin.rpc("moderate_reported_posts", {
    p_post_ids: [postId], p_reviewer_id: adminId, p_action: "delete",
  });
  if (error) return NextResponse.json({error: error.message}, {status: 500});

  await logAdminAction(admin, {
    adminId,
    action: "content.delete_post",
    targetType: "post",
    targetId: postId,
  });
  return NextResponse.json({success: true});
}
