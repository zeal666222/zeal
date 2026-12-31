// PUT/DELETE /api/admin/ai-consultants/[id]
import { NextResponse } from "next/server";
import { requireAdminAPI, logAdminAction } from "@/lib/auth/api-guard";
import { z } from "zod";

export const dynamic = "force-dynamic";

const AvatarSchema = z.string().refine(
  (v) => v.startsWith("/") || /^https?:\/\//i.test(v),
  "Avatar must be a valid URL or relative path",
);

const PatchSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  avatar: AvatarSchema.optional(),
  category: z.string().min(2).max(64).optional(),
  bio: z.string().max(1000).optional(),
  persona: z.string().max(2000).optional().nullable(),
  systemPrompt: z.string().max(4000).optional().nullable(),
  isPaid: z.boolean().optional(),
  perMinuteRate: z.number().int().min(0).max(500).optional(),
  isActive: z.boolean().optional(),
  isFeatured: z.boolean().optional(),
  specialties: z.array(z.string()).max(20).optional(),
  languages: z.array(z.string()).max(20).optional(),
  // AIConsultant has no location/country columns — the city lives on the shadow
  // "User" row (that is what persona-loader reads). Writing it here failed the
  // update, so saving any field of an AI consultant appeared to do nothing.
  location: z.string().max(80).optional().nullable(),
});

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireAdminAPI("ADMIN");
  if (!guard.ok) return guard.response;
  const { admin, userId: adminId } = guard;
  const { id } = await params;

  let body: unknown;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = PatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 422 });
  }

  const { location, ...aiFields } = parsed.data;

  const { data, error } = await admin
    .from("AIConsultant")
    .update({ ...aiFields, updatedAt: new Date().toISOString() })
    .eq("id", id).select("*").single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Shadow "User" row keeps chat partner resolution and the persona's city
  // consistent with whatever the admin just saved.
  const userPatch: Record<string, unknown> = {};
  if (parsed.data.avatar) userPatch.avatar = parsed.data.avatar;
  if (location !== undefined) userPatch.location = location;
  if (Object.keys(userPatch).length > 0) {
    await admin.from("User").update(userPatch).eq("id", id);
  }

  await logAdminAction(admin, {
    adminId, action: "AI_CONSULTANT_UPDATE", targetType: "ai_consultant",
    targetId: id, metadata: { fields: Object.keys(parsed.data) },
  });

  return NextResponse.json({ consultant: data });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireAdminAPI("SUPER_ADMIN");
  if (!guard.ok) return guard.response;
  const { admin, userId: adminId } = guard;
  const { id } = await params;
  const permanent = new URL(req.url).searchParams.get("permanent") === "1";

  if (permanent) {
    const { error: aiErr } = await admin.from("AIConsultant").delete().eq("id", id);
    if (aiErr) return NextResponse.json({ error: aiErr.message }, { status: 500 });
    await admin.from("Wallet").delete().eq("userId", id);
    await admin.from("User").delete().eq("id", id).eq("role", "AI");

    await logAdminAction(admin, {
      adminId, action: "AI_CONSULTANT_DELETE", targetType: "ai_consultant",
      targetId: id, metadata: { permanent: true },
    });

    return NextResponse.json({ success: true, id, permanent: true });
  }

  // Soft delete — preserves conversation history
  const { error } = await admin
    .from("AIConsultant")
    .update({ isActive: false, updatedAt: new Date().toISOString() })
    .eq("id", id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAdminAction(admin, {
    adminId, action: "AI_CONSULTANT_DEACTIVATE", targetType: "ai_consultant",
    targetId: id, metadata: { softDelete: true },
  });

  return NextResponse.json({ success: true, id });
}
