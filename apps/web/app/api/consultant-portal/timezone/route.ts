import { NextResponse } from "next/server";
import { requireUserAPI } from "@/lib/auth/api-guard";
import { createAdminClient } from "@zeal/database/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

const BodySchema = z.object({
  timezone: z.string().min(1).max(64),
});

export async function PATCH(req: Request) {
  const guard = await requireUserAPI();
  if (!guard.ok) return guard.response;

  let body: unknown;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid timezone" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { error } = await admin
    .from("Consultant")
    .update({ timezone: parsed.data.timezone })
    .eq("userId", guard.userId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true, timezone: parsed.data.timezone });
}
