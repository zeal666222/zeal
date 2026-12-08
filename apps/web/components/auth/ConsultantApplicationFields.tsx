"use client";

import { useState } from "react";
import { Field } from "@/components/auth/Field";
import type { ConsultantApplication } from "@/lib/auth/consultant-application";

const categories = [
  "ASTROLOGER", "PSYCHOLOGIST", "TAROT", "NUMEROLOGIST", "PALMIST", "VASTU",
  "REIKI", "LIFE_COACH", "HEALER", "MOTIVATIONAL_SPEAKER", "SPIRITUAL_GUIDE", "YOGA_INSTRUCTOR",
];
const specialties = ["Vedic", "KP", "Lal Kitab", "Numerology", "Tarot", "Vastu", "Palmistry", "Nadi", "Remedies"];
const expertise = ["Marriage", "Career", "Finance", "Health", "Childbirth", "Legal issues", "Foreign travel"];
const control = "w-full rounded-2xl border border-border bg-surface p-3 text-sm text-foreground";

function Choices({ label, name, options, selected }: { label: string; name: string; options: string[]; selected?: string[] }) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-semibold">{label}</legend>
      <div className="flex flex-wrap gap-3">
        {options.map(option => (
          <label key={option} className="flex items-center gap-2 text-sm">
            <input type="checkbox" name={name} value={option} defaultChecked={selected?.includes(option)} /> {option}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function ConsultantApplicationFields({ signup = false, disabled, email, fullName, initial }: {
  signup?: boolean;
  disabled: boolean;
  email?: string;
  fullName?: string;
  initial?: ConsultantApplication;
}) {
  const [qualifications, setQualifications] = useState(Math.max(1, initial?.application.qualifications.length ?? 0));
  const [platforms, setPlatforms] = useState(Math.max(1, initial?.application.previousPlatforms.length ?? 0));
  return (
    <>
      <fieldset disabled={disabled} className="space-y-4">
        <legend className="mb-3 text-lg font-semibold">Account details</legend>
        {!signup && (
          <>
            <Field label="Full name" name="fullName" autoComplete="name" defaultValue={initial?.application.fullName ?? fullName} required minLength={2} maxLength={160} />
            <Field label="Account email" value={email} readOnly type="email" />
          </>
        )}
        <Field label="Public display name" name="displayName" defaultValue={initial?.application.displayName} required minLength={2} maxLength={80} />
        <Field label="Mobile number" name="phone" defaultValue={initial?.application.phone} type="tel" autoComplete="tel" required maxLength={30} />
        <Field label="Date of birth" name="dateOfBirth" defaultValue={initial?.application.dateOfBirth} type="date" autoComplete="bday" required hint="Applicants must be at least 18." />
        <label className="block text-sm">Gender
          <select name="gender" required defaultValue={initial?.application.gender ?? ""} className={control}>
            <option value="" disabled>Choose an option</option>
            <option value="female">Female</option><option value="male">Male</option>
            <option value="non-binary">Non-binary</option><option value="other">Other</option>
            <option value="prefer-not">Prefer not to say</option>
          </select>
        </label>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="City" name="city" defaultValue={initial?.application.city} autoComplete="address-level2" required maxLength={100} />
          <Field label="State or region" name="state" defaultValue={initial?.application.state} autoComplete="address-level1" required maxLength={100} />
          <Field label="Country" name="country" defaultValue={initial?.application.country} autoComplete="country-name" required maxLength={100} />
        </div>
      </fieldset>

      <fieldset disabled={disabled} className="space-y-4">
        <legend className="mb-3 text-lg font-semibold">Professional profile</legend>
        <label className="block text-sm">Category
          <select name="category" defaultValue={initial?.category} className={control}>
            {categories.map(value => <option key={value} value={value}>{value.toLowerCase().replaceAll("_", " ")}</option>)}
          </select>
        </label>
        <label className="block text-sm">Faith
          <select name="faith" className={control} defaultValue={initial?.faith ?? "OTHER"}>
            {["HINDU", "ISLAM", "CHRISTIAN", "BUDDHIST", "JEWISH", "SIKH", "OTHER"].map(value =>
              <option key={value} value={value}>{value.toLowerCase()}</option>)}
          </select>
        </label>
        <label className="block text-sm">Short bio (100–300 characters)
          <textarea name="bio" defaultValue={initial?.bio} required minLength={100} maxLength={300} rows={4} className={control} />
        </label>
        <Field label="Years of experience" name="yearsOfExperience" defaultValue={initial?.yearsOfExperience} type="number" min={0} max={80} step={1} required />
        <Choices label="Specialisations" name="specialties" options={specialties} selected={initial?.specialties} />
        <Field label="Other specialisations" name="otherSpecialties" defaultValue={initial?.specialties.filter(value => !specialties.includes(value)).join(", ")} placeholder="Separate entries with commas" />
        <Choices label="Areas of expertise" name="expertise" options={expertise} selected={initial?.areasOfExpertise} />
        <Field label="Other areas of expertise" name="otherExpertise" defaultValue={initial?.areasOfExpertise.filter(value => !expertise.includes(value)).join(", ")} placeholder="Separate entries with commas" />
        <Field label="Languages spoken" name="languages" defaultValue={initial?.languages.join(", ")} placeholder="Hindi, English, Punjabi" required />
        <Field label="Rate per minute (₹)" name="perMinuteRate" type="number" min={10} max={500} defaultValue={initial?.perMinuteRate ?? 50} required />
        <Field label="Intro video link (optional)" name="introVideoUrl" defaultValue={initial?.introVideoUrl} inputMode="url" maxLength={500} hint="Add an HTTPS link to your introduction, such as a YouTube or Vimeo link." />
        <fieldset className="space-y-3">
          <legend className="mb-2 text-sm font-semibold">Qualifications (optional)</legend>
          {Array.from({ length: qualifications }, (_, index) => (
            <div className="grid gap-3 sm:grid-cols-3" key={index}>
              <Field id={`qualification-${index}-institute`} label="Institute" name={`institute-${index}`} defaultValue={initial?.application.qualifications[index]?.institute} maxLength={120} />
              <Field id={`qualification-${index}-course`} label="Course" name={`course-${index}`} defaultValue={initial?.application.qualifications[index]?.course} maxLength={120} />
              <Field id={`qualification-${index}-year`} label="Year" name={`year-${index}`} defaultValue={initial?.application.qualifications[index]?.year} type="number" min={1900} max={new Date().getUTCFullYear()} />
            </div>
          ))}
          <button type="button" disabled={qualifications >= 10} onClick={() => setQualifications(count => count + 1)} className="text-sm text-purple-400 underline">Add qualification</button>
        </fieldset>
        <fieldset className="space-y-3">
          <legend className="mb-2 text-sm font-semibold">Previous platforms or websites (optional)</legend>
          <p className="text-xs text-muted-foreground">Enter a platform name and its HTTPS profile link, or leave both fields blank. N/A is treated as blank.</p>
          {Array.from({ length: platforms }, (_, index) => (
            <div className="grid gap-3 sm:grid-cols-2" key={index}>
              <Field id={`platform-${index}-name`} label="Platform or website" name={`platform-${index}`} defaultValue={initial?.application.previousPlatforms[index]?.name} maxLength={120} />
              <Field id={`platform-${index}-url`} label="Platform profile link" name={`url-${index}`} defaultValue={initial?.application.previousPlatforms[index]?.url} inputMode="url" maxLength={500} />
            </div>
          ))}
          <button type="button" disabled={platforms >= 10} onClick={() => setPlatforms(count => count + 1)} className="text-sm text-purple-400 underline">Add platform</button>
        </fieldset>
      </fieldset>

    </>
  );
}
