import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createServerClientFromCookies } from "@zeal/database/server";
import { isHumanConversationId } from "@/lib/chat/conversation-id";

export const dynamic = "force-dynamic";

function meetingUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export default async function BookingCallPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isHumanConversationId(id)) notFound();

  const supabase = await createServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/login?redirect=${encodeURIComponent(`/call/${id}`)}`);

  const [bookingResult, consultantResult] = await Promise.all([
    supabase.from("Booking").select("userId, consultantId, serviceType, status, meetingLink").eq("id", id).maybeSingle(),
    supabase.from("Consultant").select("id").eq("userId", user.id).maybeSingle(),
  ]);
  const booking = bookingResult.data;
  const isClient = booking?.userId === user.id;
  if (!booking || (!isClient && (!consultantResult.data || consultantResult.data.id !== booking.consultantId))) {
    notFound();
  }

  const canJoin = booking.status === "CONFIRMED" || booking.status === "IN_PROGRESS";
  const url = canJoin ? meetingUrl(booking.meetingLink) : null;
  const chat = canJoin && booking.serviceType === "chat";
  const chatPath = isClient && booking.consultantId
    ? `/chat?consultantId=${encodeURIComponent(booking.consultantId)}` : "/chat";

  return (
    <main className="mx-auto max-w-xl px-6 py-16">
      <h1 className="text-2xl font-bold">Join consultation</h1>
      <div className="mt-4">
        {chat ? <Link href={chatPath} className="underline">Open chat</Link>
          : url ? <a href={url} rel="noreferrer" target="_blank" className="underline">Open meeting link</a>
          : <p>{canJoin ? "The meeting link is pending. Check back before your consultation." : "This booking is unavailable to join."}</p>}
      </div>
      <Link href={isClient ? "/bookings" : "/consultant/bookings"} className="mt-5 inline-block underline">
        Back to bookings
      </Link>
    </main>
  );
}
