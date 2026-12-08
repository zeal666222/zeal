import {NextResponse} from "next/server";
import {requireAdminAPI, logAdminAction} from "@/lib/auth/api-guard";
import {sendEmail} from "@/lib/emails";

export const dynamic = "force-dynamic";

export async function POST(_req: Request, {params}: {params: Promise<{id: string}>}) {
  const guard = await requireAdminAPI("SUPPORT");
  if (!guard.ok) return guard.response;
  const {admin, userId: adminId} = guard;
  const {id} = await params;

  const {data: session, error: lookupError} = await admin
    .from("CallSession")
    .select(`id, recordingUrl,
      booking:Booking!bookingId(
        userId,
        user:User!userId(email),
        consultant:Consultant!consultantId(userId, user:User!userId(email))
      )`)
    .eq("id", id)
    .maybeSingle();

  if (lookupError) return NextResponse.json({error: "Could not load the recording"}, {status: 503});
  if (!session) return NextResponse.json({error: "Session not found"}, {status: 404});
  if (!session.recordingUrl) return NextResponse.json({error: "No recording available"}, {status: 400});

  const booking = (session as unknown as {booking?: {user?: {email?: string}; consultant?: {user?: {email?: string}}}}).booking;
  const recipients = [...new Set([booking?.user?.email?.trim(), booking?.consultant?.user?.email?.trim()]
    .filter((email): email is string => Boolean(email)))];

  let sent = 0;
  for (const to of recipients) {
    try {
      const accepted = await sendEmail({
        to,
        subject: "Your Zeal session recording",
        html: `<p>Your session recording is available:</p><p><a href="${session.recordingUrl}">${session.recordingUrl}</a></p>`,
      });
      if (accepted) sent++;
    } catch {
      console.warn("[Recordings] Unexpected email error", { sessionId: id });
    }
  }

  await logAdminAction(admin, {
    adminId,
    action: "recording.send",
    targetType: "recording",
    targetId: id,
    success: sent > 0 && sent === recipients.length,
    metadata: {sent, attempted: recipients.length},
  });

  if (recipients.length === 0) {
    return NextResponse.json({error: "No recipient email is on file.", sent}, {status: 422});
  }
  if (sent === 0) {
    return NextResponse.json({error: "The mail provider didn't accept any recording emails.", sent}, {status: 502});
  }

  return NextResponse.json({success: sent === recipients.length, sent, attempted: recipients.length});
}
