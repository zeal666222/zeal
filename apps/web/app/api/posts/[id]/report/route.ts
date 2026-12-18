import { NextResponse } from "next/server";
import {createAdminClient} from "@zeal/database/server";
import {withErrorHandler, AppError, ErrorCode} from "@/lib/errors";
import {withAuth} from "@/lib/infra/guards";
import {readBoundedJson} from "@/lib/infra/request-json";
import {postIdSchema} from "@/lib/posts/engagement";
import {z} from "zod";

export const dynamic = "force-dynamic";

const ReportSchema = z.object({
  reason: z.enum(["spam", "harassment", "misinformation", "inappropriate", "other"]),
  note: z.string().max(500).optional(),
});

export const POST = withErrorHandler(
  async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
    const { user } = await withAuth();
    const postId = postIdSchema.parse((await params).id);
    const body = await readBoundedJson(req, 4096);
    const { reason, note } = ReportSchema.parse(body);

    const { data, error } = await createAdminClient().rpc("record_post_report", {
      p_post_id: postId, p_reporter_id: user.id, p_reason: reason, p_note: note?.trim() || null,
    });
    if (data?.error === "post_not_found") {
      throw new AppError("Post not found", 404, ErrorCode.NOT_FOUND);
    }
    if (error || typeof data?.id !== "string") {
      console.error("[posts.report]", error?.code);
      throw new AppError("Could not save your report", 500, ErrorCode.INTERNAL_SERVER);
    }
    return NextResponse.json({ success: true, reportId: data.id, duplicate: data.duplicate });
  },
);
