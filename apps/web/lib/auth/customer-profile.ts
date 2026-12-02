export function readCustomerProfile(form: FormData) {
  const read = (key: string) => {
    const value = form.get(key);
    return typeof value === "string" ? value.trim() : "";
  };
  const profile = {
    fullName: read("fullName"),
    placeOfBirth: read("placeOfBirth"),
    currentLocation: read("currentLocation"),
    hometown: read("hometown"),
    dateOfBirth: read("dateOfBirth"),
  };
  const { fullName, placeOfBirth, currentLocation, hometown, dateOfBirth } = profile;
  const preferredLanguage = read("preferredLanguage");
  const phone = read("phone");
  const gender = read("gender");
  const timeOfBirth = read("timeOfBirth");
  if (phone && (!/^\+?[\d ().-]{7,30}$/.test(phone) || !/^\d{7,15}$/.test(phone.replace(/\D/g, "")))) {
    return { error: "Enter a valid phone number, including your country code if applicable." };
  }
  if (gender && !["female", "male", "non-binary", "other", "prefer-not"].includes(gender)) {
    return { error: "Choose a listed gender option." };
  }
  if (timeOfBirth && !/^([01]\d|2[0-3]):[0-5]\d$/.test(timeOfBirth)) {
    return { error: "Enter a valid time of birth." };
  }
  if (preferredLanguage.length > 80) {
    return { error: "Preferred language must be 80 characters or fewer." };
  }
  if ([fullName, placeOfBirth, currentLocation, hometown].some(value => value.length < 2 || value.length > 160)) {
    return { error: "Enter your full name, place of birth, current location, and hometown (2–160 characters each)." };
  }
  const date = new Date(dateOfBirth + "T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth) || !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== dateOfBirth || dateOfBirth < "0001-01-01" ||
      dateOfBirth > new Date().toISOString().slice(0, 10)) {
    return { error: "Enter a valid date of birth that is not in the future." };
  }
  return { profile: {
    ...profile,
    ...(preferredLanguage ? { preferredLanguage } : {}),
    ...(phone ? { phone } : {}),
    ...(gender ? { gender } : {}),
    ...(timeOfBirth ? { timeOfBirth } : {}),
  } };
}
