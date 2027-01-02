import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@zeal/database/server";
import { getUserId } from "@/lib/auth";
import { AppError, ErrorCode, withErrorHandler } from "@/lib/errors";

export const dynamic = "force-dynamic";

// Server-owned quest reward catalog (clients can never dictate reward amounts).
const QUEST_CATALOG: Readonly<Record<string, number>> = {
  daily_checkin: 10,
  complete_profile: 25,
  first_ai_chat: 15,
  first_post: 20,
};

const ClaimSchema = z.object({
  questId: z.string().min(1).max(64),
});

export const POST = withErrorHandler(async (req: Request) => {
  const userId = await getUserId();
  if (!userId) {
    throw new AppError("Unauthorized", 401, ErrorCode.AUTH_UNAUTHORIZED);
  }

  let body: unknown;
  try { body = await req.json(); } catch {
    throw new AppError("Invalid JSON", 400, ErrorCode.VALIDATION_INPUT);
  }

  const parsed = ClaimSchema.safeParse(body);
  if (!parsed.success) {
    throw new AppError("Invalid quest ID", 400, ErrorCode.VALIDATION_INPUT);
  }

  const { questId } = parsed.data;
  const amount = Object.hasOwn(QUEST_CATALOG, questId) ? QUEST_CATALOG[questId] : undefined;
  if (!amount) {
    throw new AppError("Unknown quest ID", 400, ErrorCode.VALIDATION_INPUT);
  }

  const admin = createAdminClient();
  const { data: awarded, error } = await admin.rpc("award_sparks_idempotent", {
    p_source_type: "QUEST",
    p_source_id: questId,
    p_recipient_user_id: userId,
    p_amount: amount,
  });

  if (error) {
    if (error.code === "42883" || error.code === "PGRST202") {
      return NextResponse.json({ error: "Quest rewards are currently unavailable." }, { status: 503 });
    }
    throw new AppError("Failed to claim quest reward", 500, ErrorCode.INTERNAL_DATABASE);
  }

  if (!awarded) {
    return NextResponse.json({ error: "Quest reward already claimed." }, { status: 409 });
  }

  return NextResponse.json({ ok: true, questId, awarded: amount });
});
