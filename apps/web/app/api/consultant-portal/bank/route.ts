import { NextResponse } from "next/server";
import { createServerClientFromCookies, createAdminClient } from "@zeal/database/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

const BankSchema = z.object({
  accountNumber: z.string().trim().regex(/^[0-9]{9,30}$/),
  ifsc: z.string().trim().min(8).max(20).regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, "Invalid IFSC format"),
  accountHolder: z.string().trim().min(2).max(100),
});

export async function GET() {
  const supabase = await createServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data, error } = await createAdminClient().rpc("get_consultant_bank", { p_actor: user.id });
  if (error || data?.success !== true) return NextResponse.json({ error: "Bank details unavailable" }, { status: error || !data ? 503 : 403 });
  return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PUT(req: Request) {
  const supabase = await createServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: unknown;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = BankSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid input" },
      { status: 422 },
    );
  }

  const admin = createAdminClient();
  const { data, error } = await admin.rpc("update_consultant_bank", {
    p_actor: user.id,
    p_account_number: parsed.data.accountNumber,
    p_ifsc: parsed.data.ifsc,
    p_account_holder: parsed.data.accountHolder,
  });

  if (error || data?.success !== true) {
    return NextResponse.json({ error: "Failed to save bank details" }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
