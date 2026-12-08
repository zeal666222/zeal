import Link from "next/link";
import { Clock } from "lucide-react";
import { redirect } from "next/navigation";
import { createAdminClient, createServerClientFromCookies } from "@zeal/database/server";

// The consultant status can change when an admin approves the application.
// Never serve a cached pending screen after that transition.
export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function PendingPage() {
 const supabase = await createServerClientFromCookies();
 const { data: { user } } = await supabase.auth.getUser();
 if (!user) redirect("/login?next=/consultant/onboarding");
 const { data, error } = await createAdminClient().from("Consultant")
  .select("status").eq("userId", user.id).maybeSingle();
 if (error) throw new Error("Consultant application is temporarily unavailable.");
 if (data?.status === "VERIFIED") redirect("/consultant/dashboard");
 if (data?.status === "SUSPENDED") redirect("/consultant/suspended");
 if (data?.status === "REJECTED") redirect("/contact");
 if (data?.status !== "PENDING") redirect("/consultant/onboarding");

 return (
 <div className="max-w-md mx-auto py-12 text-center px-4">
 <div className="w-16 h-16 rounded-full bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center mx-auto mb-4">
 <Clock className="w-8 h-8 text-amber-600 dark:text-amber-400" />
 </div>
 <h1 className="text-2xl font-bold text-muted-foreground mb-2">Application Received</h1>
 <p className="text-[var(--color-subtle-foreground)] dark:text-gray-400 mb-6">
 Your application is pending review. You can return to this page to check its status.
 </p>
 <Link href="/explore" className="inline-block px-6 py-3 rounded-2xl bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-primary-hover)] text-white font-medium">
 Back to Explore
 </Link>
 </div>
 );
}

