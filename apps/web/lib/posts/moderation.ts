import type { createAdminClient } from "@zeal/database/server";

type AdminClient = ReturnType<typeof createAdminClient>;

interface PendingReport {
  contentId: string;
  reason: string;
  name: string | null;
  username: string | null;
}

export async function readPendingPostReports(admin: AdminClient) {
  const { data, error } = await admin.from("pending_post_reports")
    .select("contentId,reason,name,username")
    .order("createdAt", { ascending: false })
    .order("contentId", { ascending: false })
    .limit(200);
  const reports = new Map((data as PendingReport[] | null ?? []).map((report) => [report.contentId, report]));
  return { reports, error };
}
