"use client";

import { useState } from "react";
import { Field } from "./Field";

export function CustomerRegistrationDetails() {
  const [currentLocation, setCurrentLocation] = useState("");
  const [placeOfBirth, setPlaceOfBirth] = useState("");

  return (
    <>
      <Field label="WhatsApp / phone number (optional)" name="phone" type="tel" autoComplete="tel" maxLength={30} />
      <div>
        <label htmlFor="registration-gender" className="mb-2 block text-[10px] font-black uppercase tracking-widest text-muted-foreground">Gender (optional)</label>
        <select id="registration-gender" name="gender" className="w-full rounded-2xl border border-border bg-surface px-4 py-3.5 text-sm text-foreground">
          <option value="">Select if you’d like</option>
          <option value="female">Female</option>
          <option value="male">Male</option>
          <option value="non-binary">Non-binary</option>
          <option value="other">Other</option>
          <option value="prefer-not">Prefer not to say</option>
        </select>
      </div>
      <Field label="Date of birth" name="dateOfBirth" type="date" autoComplete="bday" required />
      <Field label="Time of birth (optional)" name="timeOfBirth" type="time" hint="Enter the local time at your birthplace, if known." />
      <Field label="Current location" name="currentLocation" placeholder="City, state, country" value={currentLocation} onChange={event => setCurrentLocation(event.target.value)} required minLength={2} maxLength={160} />
      <div>
        <Field label="Place of birth" name="placeOfBirth" placeholder="City, state, country" value={placeOfBirth} onChange={event => setPlaceOfBirth(event.target.value)} required minLength={2} maxLength={160} />
        <button type="button" disabled={!currentLocation.trim()} onClick={() => setPlaceOfBirth(currentLocation.trim())} className="mt-2 text-xs font-semibold text-purple-400 underline disabled:opacity-50">
          Use the current location entered above
        </button>
      </div>
      <Field label="Hometown" name="hometown" placeholder="City, state, country" required minLength={2} maxLength={160} />
      <Field label="Preferred language (optional)" name="preferredLanguage" placeholder="e.g. English or Hindi" maxLength={80} />
    </>
  );
}
