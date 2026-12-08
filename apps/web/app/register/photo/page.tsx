"use client";

import { useState } from "react";
import Link from "next/link";
import { AuthShell } from "@/components/auth/AuthShell";
import { AvatarUpload } from "@/components/shared/AvatarUpload";
import { updateProfileAction } from "@/actions/profile";

export default function RegistrationPhotoPage() {
  const [avatar, setAvatar] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!avatar || saving) return;
    const form = new FormData();
    form.set("avatar", avatar);
    setError("");
    setSaving(true);
    try {
      const result = await updateProfileAction(null, form);
      if (result.ok) window.location.replace("/explore");
      else setError(result.error);
    } catch {
      setError("Could not save your photo. You can retry or continue without it.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <AuthShell mode="recovery" title="Add a profile photo" subtitle="Optional. You can always add or change it in your profile.">
      <form onSubmit={submit} className="space-y-5">
        <div className="flex justify-center">
          <AvatarUpload onUploaded={setAvatar} />
        </div>
        {error && <p role="alert" className="text-sm text-rose-400">{error}</p>}
        <button type="submit" disabled={!avatar || saving} className="w-full rounded-2xl bg-indigo-600 p-4 font-bold text-white disabled:opacity-50">
          {saving ? "Saving…" : "Save photo and continue"}
        </button>
        <Link href="/explore" className="block text-center text-sm font-semibold text-purple-400 underline">Skip for now</Link>
      </form>
    </AuthShell>
  );
}
