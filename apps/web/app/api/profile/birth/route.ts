import { NextResponse } from "next/server";
import { resolveWorkerAuth } from "@/lib/auth/access-token";
import { appBirthPatch, appBirthProfile } from "@/lib/chat/seeker-sync";
import { getIntake, putIntake, WorkerError } from "@/lib/chat/worker";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };

async function profileRequest(req?: Request) {
  const auth = await resolveWorkerAuth();
  if (!auth.accessToken) {
    return NextResponse.json({ error: auth.userId ? "Session is warming up" : "Unauthorized" },
      { status: auth.userId ? 503 : 401, headers });
  }
  try {
    let intake;
    if (req) {
      const body = await req.json().catch(() => null);
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return NextResponse.json({ error: "Invalid JSON" }, { status: 400, headers });
      }
      intake = await putIntake(auth.accessToken, appBirthPatch(body));
    } else {
      intake = await getIntake(auth.accessToken);
    }
    return NextResponse.json({ success: true, profile: appBirthProfile(intake), revision: intake.revision }, { headers });
  } catch (error) {
    const status = error instanceof WorkerError && [400, 401, 409, 428, 503].includes(error.status) ? error.status : 502;
    return NextResponse.json({ error: error instanceof WorkerError && [400, 409, 428].includes(status)
      ? error.message : "Birth profile is temporarily unavailable" }, { status, headers });
  }
}

export function GET() { return profileRequest(); }
export function PUT(req: Request) { return profileRequest(req); }
