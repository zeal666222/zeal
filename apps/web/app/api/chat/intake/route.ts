import { NextResponse } from "next/server";
import { resolveWorkerAuth } from "@/lib/auth/access-token";
import { appBirthPatch, appBirthProfile } from "@/lib/chat/seeker-sync";
import { getIntake, getPrivateKundali, putIntake, WorkerError, type WorkerIntakeState } from "@/lib/chat/worker";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };

function result(intake: WorkerIntakeState) {
  return NextResponse.json({ success: true, intake, existingProfile: appBirthProfile(intake) }, { headers });
}

function failure(error: unknown) {
  if (error instanceof WorkerError && [400, 401, 403, 404, 409, 428, 503].includes(error.status)) {
    return NextResponse.json({ error: error.message }, { status: error.status, headers });
  }
  return NextResponse.json({ error: "Birth profile is temporarily unavailable" }, { status: 502, headers });
}

export async function GET(req: Request) {
  const auth = await resolveWorkerAuth();
  if (!auth.accessToken) return failure(new WorkerError(auth.userId ? 503 : 401, auth.userId ? "Session is warming up" : "Unauthorized"));
  try {
    const room = new URL(req.url).searchParams.get("kundaliRoom");
    return room ? NextResponse.json(await getPrivateKundali(auth.accessToken, room), { headers })
      : result(await getIntake(auth.accessToken));
  } catch (error) {
    return failure(error);
  }
}

export async function PUT(req: Request) {
  const auth = await resolveWorkerAuth();
  if (!auth.accessToken) return failure(new WorkerError(auth.userId ? 503 : 401, auth.userId ? "Session is warming up" : "Unauthorized"));
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400, headers });
  }
  try {
    const room = new URL(req.url).searchParams.get("kundaliRoom") || undefined;
    return result(await putIntake(auth.accessToken, appBirthPatch(body), room));
  } catch (error) {
    return failure(error);
  }
}
