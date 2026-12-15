import Link from "next/link";
import { notFound } from "next/navigation";
import { createAdminClient } from "@zeal/database/server";
import { requireAdminPortal } from "@zeal/database/session";
import type { ConsultantApplication } from "@/lib/auth/consultant-application";
import { ConsultantActions } from "./ConsultantActions";

export const dynamic = "force-dynamic";

function secureUrl(value: unknown) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export default async function ConsultantDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { role } = await requireAdminPortal({
    loginPath: "/admin/login",
    passwordChangePath: "/admin/change-temporary-password",
  });
  if (role !== "ADMIN" && role !== "SUPER_ADMIN") notFound();

  const { id } = await params;
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) notFound();
  const admin = createAdminClient();
  const { data: consultant, error } = await admin.from("Consultant")
    .select("id,userId,category,bio,specialties,languages,yearsOfExperience,areasOfExpertise,introVideoUrl,perMinuteRate,status,isActive,isVerified,createdAt,verificationDocs,user:User!userId(name,email,username,is_online)")
    .eq("id", id).maybeSingle();
  if (error) throw new Error("Consultant profile is temporarily unavailable.");
  if (!consultant) notFound();

  const { data: applicationRow, error: applicationError } = await admin.from("ConsultantApplicationDetails")
    .select("details").eq("userId", consultant.userId).maybeSingle();
  const application = applicationRow?.details as Partial<ConsultantApplication["application"]> | undefined;
  const profile = Array.isArray(consultant.user) ? consultant.user[0] : consultant.user;
  const documents = (Array.isArray(consultant.verificationDocs) ? consultant.verificationDocs : [])
    .map((entry: unknown) => secureUrl(entry && typeof entry === "object" && "url" in entry ? entry.url : entry))
    .filter((url: string | null): url is string => url !== null);
  const intro = secureUrl(consultant.introVideoUrl);
  const fields = [
    ["Email", profile?.email],
    ["Category", consultant.category],
    ["Specialties", consultant.specialties?.join(", ")],
    ["Languages", consultant.languages?.join(", ")],
    ["Experience", consultant.yearsOfExperience == null ? null : consultant.yearsOfExperience + " years"],
    ["Areas of expertise", consultant.areasOfExpertise?.join(", ")],
    ["Rate per minute", consultant.perMinuteRate == null ? null : "₹" + consultant.perMinuteRate],
    ["Listing", consultant.isActive ? "Active" : "Inactive"],
    ["Presence", profile?.is_online ? "Online" : "Offline"],
    ["Verified", consultant.isVerified ? "Yes" : "No"],
  ];

  return (
    <div className="max-w-4xl space-y-6">
      <Link href="/admin/consultants" className="text-sm underline">Back to consultants</Link>
      <header>
        <h1 className="text-2xl font-bold">{profile?.name || application?.displayName || profile?.email || "Consultant"}</h1>
        <p className="text-sm text-muted-foreground">{consultant.status}</p>
      </header>
      <section className="space-y-3 rounded-xl border border-border p-5">
        <h2 className="font-semibold">Profile</h2>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          {fields.map(([label, value]) => <div key={label}><dt className="text-muted-foreground">{label}</dt><dd>{value || "—"}</dd></div>)}
        </dl>
        {consultant.bio && <p className="whitespace-pre-wrap text-sm">{consultant.bio}</p>}
      </section>
      <section className="space-y-3 rounded-xl border border-border p-5 text-sm">
        <h2 className="font-semibold">Application details</h2>
        {applicationError ? <p role="alert">Application details are temporarily unavailable.</p> : application ? <>
          <p>{[application.fullName, application.phone].filter(Boolean).join(" · ")}</p>
          <p>{[application.dateOfBirth, application.gender].filter(Boolean).join(" · ")}</p>
          <p>{[application.city, application.state, application.country].filter(Boolean).join(", ")}</p>
          {Array.isArray(application.qualifications) && application.qualifications.map((item, index) =>
            item && <p key={index}>{item.course}, {item.institute} ({item.year})</p>)}
          {Array.isArray(application.previousPlatforms) && application.previousPlatforms.map((item, index) => {
            const url = secureUrl(item?.url);
            return url && <p key={index}><a href={url} target="_blank" rel="noopener noreferrer" className="underline">{item.name}</a></p>;
          })}
        </> : <p>No application details are on file.</p>}
        {intro && <a href={intro} target="_blank" rel="noopener noreferrer" className="underline">Watch introduction</a>}
        <h3 className="font-semibold">Submitted documents</h3>
        {documents.length ? <ul className="space-y-1">{documents.map((url: string, index: number) =>
          <li key={index}><a href={url} target="_blank" rel="noopener noreferrer" className="underline">Document {index + 1}</a></li>)}</ul>
          : <p>No supported document links are on file.</p>}
      </section>
      <ConsultantActions key={consultant.status} id={consultant.id} status={consultant.status} reviewUnavailable={Boolean(applicationError)} />
    </div>
  );
}
