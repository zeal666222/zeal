import { NextResponse } from "next/server";
import { createServerClientFromCookies } from "@zeal/database/server";
import { getSession } from "@/lib/auth/dal";
import { withErrorHandler, AppError, ErrorCode } from "@/lib/errors";

export const dynamic = "force-dynamic";

type ExportRow = { id: string };
type QueryResult<T> = { data: T | null; error: unknown };

function readExportResult<T>({ data, error }: QueryResult<T>): T | null {
  if (error) {
    throw new AppError("Could not export account data. Please try again.", 503, ErrorCode.INTERNAL_DATABASE);
  }
  return data;
}

async function readAllRows(
  fetchPage: (after: string | undefined) => PromiseLike<QueryResult<ExportRow[]>>,
): Promise<ExportRow[]> {
  const rows: ExportRow[] = [];
  let after: string | undefined;
  for (;;) {
    const page = readExportResult(await fetchPage(after));
    const last = page?.at(-1);
    if (!page || !last) return rows;
    rows.push(...page);
    after = last.id;
  }
}

export const GET = withErrorHandler(async () => {
  const session = await getSession();
  if (session.kind === "anonymous") throw new AppError("Unauthorized", 401, ErrorCode.AUTH_UNAUTHORIZED);
  if (session.mfaRequired && session.aal !== "aal2") {
    throw new AppError("Two-factor verification required before exporting your account data.", 403, ErrorCode.AUTH_FORBIDDEN);
  }
  const userId = session.user.id;

  const supabase = await createServerClientFromCookies();
  const wallet = readExportResult<{ id: string }>(
    await supabase.from("Wallet").select("*").eq("userId", userId).maybeSingle(),
  );
  const readRows = (table: string, ownerColumn: string, ownerId: string) =>
    readAllRows((after) => {
      const query = supabase.from(table).select("*").eq(ownerColumn, ownerId).order("id").limit(500);
      return after ? query.gt("id", after) : query;
    });

  const [user, transactions, bookings, posts, notifications, consultant] = await Promise.all([
    supabase.from("User").select("*").eq("id", userId).maybeSingle(),
    wallet ? readRows("Transaction", "walletId", wallet.id) : [],
    readRows("Booking", "userId", userId),
    readRows("Post", "authorId", userId),
    readRows("Notification", "userId", userId),
    supabase.from("Consultant")
      .select(`id, userId, category, specialties, languages, bio, faith, status,
        perMinuteRate, chatRate, audioRate, videoRate, physicalRate, rating,
        isActive, isVerified, totalConsultations, earnings, availability, bufferMinutes,
        verificationDocs, rejectionReason, approvedAt, subdomain, subdomainActive,
        whiteLabelEnabled, theme, sparkScore, createdAt, updatedAt`)
      .eq("userId", userId).maybeSingle(),
  ]);

  return NextResponse.json({
    exportedAt: new Date().toISOString(),
    user: readExportResult(user),
    wallet,
    transactions,
    bookings,
    posts,
    notifications,
    consultant: readExportResult(consultant),
  }, {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Disposition": "attachment; filename=\"zeal-data-export.json\"",
    },
  });
});
