"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ConsultantApplicationFields } from "@/components/auth/ConsultantApplicationFields";
import {
  formatConsultantApplicationError,
  readConsultantApplication,
  type ConsultantApplication,
} from "@/lib/auth/consultant-application";
import { AvatarUpload } from "@/components/shared/AvatarUpload";
import { updateProfileAction } from "@/actions/profile";

export default function OnboardingForm({ email, fullName, initial, draftUnavailable }: { email: string; fullName: string; initial?: ConsultantApplication; draftUnavailable?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [avatar, setAvatar] = useState("");
  const [saved, setSaved] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const application = readConsultantApplication(new FormData(event.currentTarget));
    if (!saved && !application.success) {
      setError(formatConsultantApplicationError(application.error));
      return;
    }

    setBusy(true);
    setError("");
    try {
      if (!saved && application.success) {
        const response = await fetch("/api/consultant/onboarding", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(application.data),
        });
        if (!response.ok) {
          const result = await response.json().catch(() => ({}));
          throw new Error(typeof result.error === "string" ? result.error : result.error?.message ?? "Could not submit the application.");
        }
        setSaved(true);
      }

      if (avatar) {
        const photo = new FormData();
        photo.set("avatar", avatar);
        const result = await updateProfileAction(null, photo);
        if (!result.ok) throw new Error("Your application was saved. Retry saving your photo or continue without it.");
      }
      router.push("/consultant/pending");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not submit the application.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mx-auto max-w-2xl space-y-8 px-4 py-8">
      <h1 className="text-2xl font-bold">Consultant application</h1>
      {initial && <p className="text-sm text-muted-foreground">Review your signup details and submit your application for staff review. You can add a photo or continue without one.</p>}
      {draftUnavailable && !initial && <p role="status" className="text-sm text-muted-foreground">Your signup details could not be saved. Enter them below to submit your application.</p>}
      <ConsultantApplicationFields disabled={saved || busy} email={email} fullName={fullName} initial={initial} />

      <section aria-label="Optional profile photo" className="space-y-3">
        <h2 className="text-lg font-semibold">Profile photo (optional)</h2>
        <AvatarUpload onUploaded={setAvatar} />
      </section>
      {error && <p role="alert" className="text-sm text-rose-400">{error}</p>}
      <button type="submit" disabled={busy} className="w-full rounded-2xl bg-indigo-600 p-4 font-bold text-white disabled:opacity-50">
        {busy ? "Saving…" : saved ? "Retry saving photo" : "Submit application"}
      </button>
      {saved && <button type="button" onClick={() => router.push("/consultant/pending")} className="text-sm text-purple-400 underline">Continue without photo</button>}
    </form>
  );
}
