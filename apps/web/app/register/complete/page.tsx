"use client";

import { useState } from "react";
import Link from "next/link";
import { AuthShell } from "@/components/auth/AuthShell";
import { Field } from "@/components/auth/Field";
import { CustomerRegistrationDetails } from "@/components/auth/CustomerRegistrationDetails";
import { completeGoogleCustomerProfile } from "@/actions/auth";

export default function CompleteCustomerRegistration() {
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const result = await completeGoogleCustomerProfile(new FormData(event.currentTarget));
      if (result.ok) window.location.replace(result.destination);
      else setError(result.error);
    } catch {
      setError("Could not save your profile. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <AuthShell mode="recovery" title="Complete your customer profile" subtitle="Enter your details to finish signing up with Google">
      <form className="space-y-4" onSubmit={submit}>
        <Field label="Full name" name="fullName" autoComplete="name" required minLength={2} maxLength={160} />
        <CustomerRegistrationDetails />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="terms" required />
          <span>I agree to the <Link href="/terms" className="underline">Terms</Link> and <Link href="/privacy" className="underline">Privacy Policy</Link>.</span>
        </label>
        {error && <p role="alert" className="text-sm text-rose-400">{error}</p>}
        <button type="submit" disabled={saving} className="w-full rounded-2xl bg-indigo-600 p-4 font-bold text-white disabled:opacity-50">
          {saving ? "Saving…" : "Save and continue"}
        </button>
      </form>
    </AuthShell>
  );
}
