import { NextResponse } from "next/server";
import { withErrorHandler } from "@/lib/errors";
import { withAuth } from "@/lib/infra/guards";
import { readBoundedJson } from "@/lib/infra/request-json";
import { postIdSchema, throwEngagementError } from "@/lib/posts/engagement";
import { z } from "zod";

export const dynamic = "force-dynamic";

const CheerSchema = z.object({ cheered: z.boolean().optional() }).nullish();

export const POST = withErrorHandler(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const postId = postIdSchema.parse((await params).id);
  const { supabase } = await withAuth();
  const input = CheerSchema.parse(await readBoundedJson(req, 1024));

  const { data, error } = input?.cheered !== undefined
    ? await supabase.rpc("set_post_cheer", { p_post_id: postId, p_cheered: input.cheered })
    : await supabase.rpc("toggle_cheer", { p_post_id: postId });

  if (error) console.error("[posts.cheer]", error.code, error.code === "42883" ? error.message : undefined);
  if (!data?.success || typeof data.cheers !== "number") {
    throwEngagementError(data?.error, "Could not update cheer");
  }

  return NextResponse.json({ success: true, cheered: data.cheered, cheers: data.cheers });
});
