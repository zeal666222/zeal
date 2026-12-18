import { NextResponse } from "next/server";
import { z } from "zod";
import { withErrorHandler } from "@/lib/errors";
import { withAuth } from "@/lib/infra/guards";
import { readBoundedJson } from "@/lib/infra/request-json";

export const dynamic = "force-dynamic";

const ErrorLog = z.object({
  message: z.string().max(2048),
  stack: z.string().max(8192).optional(),
  componentStack: z.string().max(4096).nullish(),
  url: z.string().max(2048).transform((url) => url.split(/[?#]/, 1)[0]),
  timestamp: z.iso.datetime(),
});

export const POST = withErrorHandler(async (req: Request) => {
  await withAuth();
  const entry = ErrorLog.parse(await readBoundedJson(req, 32768));
  console.error("[client-error]", JSON.stringify(entry));
  return NextResponse.json({ ok: true });
});
