import "server-only";
import type { createAdminClient } from "@zeal/database/server";
import { consultantPresenceCutoff } from "./consultant-presence";

type Admin = ReturnType<typeof createAdminClient>;

export const HUMAN_CONSULTANT_ROLE = "CLIENT_ADMIN";

export function isEligibleHumanConsultant(status: unknown, active: unknown, role: unknown) {
  return status === "VERIFIED" && active === true && role === HUMAN_CONSULTANT_ROLE;
}

export function hasFreshConsultantPresence(
  profile: { is_online: boolean | null; lastSeenAt: string | null },
  cutoff = consultantPresenceCutoff(),
) {
  return profile.is_online === true && Date.parse(profile.lastSeenAt ?? "") >= Date.parse(cutoff);
}

export async function hasConsultantAuthAccount(admin: Admin, userId: string) {
  try {
    const { data, error } = await admin.auth.admin.getUserById(userId);
    if (error && error.status !== 404 && error.code !== "user_not_found") {
      console.error("[human-directory] Auth lookup failed", { code: error.code, status: error.status });
    }
    return !error && data?.user?.id === userId;
  } catch {
    console.error("[human-directory] Auth lookup failed");
    return false;
  }
}

export interface EligibilityRow {
  id: string;
  userId: string;
  isAI: boolean | null;
  is_online: boolean | null;
  status?: string | null;
  isActive: boolean | null;
}

export async function filterDirectoryRows<Row extends EligibilityRow>(
  admin: Admin, rows: Row[], online: boolean, service?: string,
) {
  const humans = rows.filter((row) => row.isAI !== true &&
    row.status === "VERIFIED" && row.isActive === true && row.userId);
  const ids = [...new Set(humans.map((row) => row.userId))];
  if (!ids.length) return rows.filter((row) => row.isAI === true);

  const [{ data, error }, tags] = await Promise.all([
    admin.from("User").select("id, role, is_online, lastSeenAt").in("id", ids).eq("role", HUMAN_CONSULTANT_ROLE),
    service ? admin.from("ConsultantService").select("consultant_id, service:Service!inner(id)")
      .in("consultant_id", [...new Set(humans.map((row) => row.id))])
      .eq("isActive", true).eq("service.is_active", true).eq("service.slug", service) : null,
  ]);
  if (error) {
    console.error("[human-directory] Profile lookup failed", { code: error.code });
    return rows.filter((row) => row.isAI === true);
  }
  if (tags?.error) {
    console.error("[human-directory] Service lookup failed", { code: tags.error.code });
    return rows.filter((row) => row.isAI === true);
  }
  const tagged = tags ? new Set((tags.data ?? []).map((row: { consultant_id: string }) => row.consultant_id)) : null;
  const cutoff = consultantPresenceCutoff();
  const presence = new Map<string, boolean>();
  await Promise.all(((data ?? []) as Array<{
    id: string; role: string; is_online: boolean | null; lastSeenAt: string | null;
  }>).map(async (profile) => {
    if (profile.role !== HUMAN_CONSULTANT_ROLE) return;
    const fresh = hasFreshConsultantPresence(profile, cutoff);
    if ((!online || fresh) && await hasConsultantAuthAccount(admin, profile.id)) presence.set(profile.id, fresh);
  }));
  return rows.flatMap((row) => {
    if (row.isAI === true) return [row];
    const fresh = presence.get(row.userId);
    return fresh === undefined || (tagged && !tagged.has(row.id)) ||
      !isEligibleHumanConsultant(row.status, row.isActive, HUMAN_CONSULTANT_ROLE)
      ? [] : [{ ...row, is_online: fresh }];
  });
}

export async function searchEligibleDirectory<Row extends EligibilityRow>(
  admin: Admin, filters: Record<string, unknown>, limit: number, offset: number,
) {
  return collectDirectoryPage(async (start, size) => {
    const { data, error } = await admin.rpc("search_consultants", {
      p_filters: { ...filters, offset: start, limit: size },
    });
    if (error) throw new Error("Directory temporarily unavailable.");
    return { rows: (data?.consultants ?? []) as Row[], total: data?.total as number | undefined };
  }, (rows) => filterDirectoryRows(admin, rows, filters.online === true,
    typeof filters.service === "string" ? filters.service : undefined), offset, limit);
}

export async function collectDirectoryPage<Row>(
  read: (offset: number, limit: number) => PromiseLike<{ rows: Row[]; total?: number | null }>,
  filter: (rows: Row[]) => Promise<Row[]>,
  offset: number,
  limit: number,
) {
  const consultants: Row[] = [];
  let total = 0;
  let cursor = 0;
  const batchSize = 100;
  for (;;) {
    const page = await read(cursor, batchSize);
    if (!page.rows.length) break;
    const eligible = await filter(page.rows);
    consultants.push(...eligible.slice(Math.max(0, offset - total), Math.max(0, offset + limit - total)));
    total += eligible.length;
    cursor += page.rows.length;
    if (page.rows.length < batchSize || (page.total != null && cursor >= page.total)) break;
  }
  return { consultants, total };
}
