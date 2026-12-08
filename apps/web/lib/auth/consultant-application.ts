import { z } from "zod";

function secureLink(label: string, error = `Enter a valid HTTPS ${label}.`) {
  return z.url({ protocol: /^https$/, error })
    .max(500, `The ${label} must be 500 characters or fewer.`)
    .refine(value => /^https:\/\/[^/?#@]+(?:[/?#]|$)/i.test(value)
      && !/[\s\\\p{Cc}]|%(?![0-9a-f]{2})/iu.test(value), error);
}

function normalizeLink(value: string): string {
  // A bare hostname is a convenient shorthand. Preserve explicit schemes
  // so the schema can reject HTTP and other protocols.
  return /^[a-z\d][a-z\d.-]*\.[a-z\d-]+(?=\/|[?#]|$)/i.test(value)
    ? `https://${value}`
    : value;
}

const prepareLink = (value: unknown) => typeof value === "string" ? normalizeLink(value.trim()) : value;
const introVideoLink = z.preprocess((value) => {
  const link = prepareLink(value);
  return link === "" ? undefined : link;
}, secureLink("intro video link").optional());
const previousPlatformLink = z.preprocess(prepareLink, secureLink(
  "previous platform profile link",
  "Enter a valid HTTPS profile link for the previous platform, or clear that row.",
));

export const consultantApplicationSchema = z.object({
  category: z.enum([
    "ASTROLOGER", "PSYCHOLOGIST", "TAROT", "NUMEROLOGIST", "PALMIST",
    "VASTU", "REIKI", "LIFE_COACH", "HEALER", "MOTIVATIONAL_SPEAKER",
    "SPIRITUAL_GUIDE", "YOGA_INSTRUCTOR",
  ], { error: "Select a professional category." }),
  specialties: z.array(z.string().trim().min(1).max(100)).min(1, "Select at least one specialisation.").max(20),
  languages: z.array(z.string().trim().min(1).max(100)).min(1, "Enter at least one language.").max(20),
  bio: z.string().trim().min(100, "Bio must be at least 100 characters.").max(300),
  yearsOfExperience: z.number().int().min(0).max(80),
  areasOfExpertise: z.array(z.string().trim().min(1).max(100)).min(1, "Select at least one area of expertise.").max(20),
  introVideoUrl: introVideoLink,
  application: z.object({
    fullName: z.string().trim().min(2).max(160),
    displayName: z.string().trim().min(2).max(80),
    phone: z.string().trim().regex(/^\+?[\d ().-]{7,30}$/)
      .refine(value => /^\d{7,15}$/.test(value.replace(/\D/g, "")), "Enter a valid mobile number"),
    gender: z.enum(["female", "male", "non-binary", "other", "prefer-not"], { error: "Select a gender option." }),
    dateOfBirth: z.iso.date().refine((value) => {
      const today = new Date().toISOString().slice(0, 10);
      const eighteenthBirthday = String(Number(value.slice(0, 4)) + 18).padStart(4, "0") + value.slice(4);
      return value >= "0001-01-01" && eighteenthBirthday <= today;
    }, "Applicants must be at least 18 years old"),
    city: z.string().trim().min(2).max(100),
    state: z.string().trim().min(2).max(100),
    country: z.string().trim().min(2).max(100),
    qualifications: z.array(z.object({
      institute: z.string().trim().min(2).max(120),
      course: z.string().trim().min(2).max(120),
      year: z.number().int().min(1900).max(new Date().getUTCFullYear()),
    })).max(10),
    previousPlatforms: z.array(z.object({
      name: z.string().trim().min(2).max(120),
      url: previousPlatformLink,
    })).max(10),
  }),
  perMinuteRate: z.number().min(10).max(500),
  faith: z.enum(["HINDU", "ISLAM", "CHRISTIAN", "BUDDHIST", "JEWISH", "SIKH", "OTHER"], { error: "Select a faith option." }),
  availability: z.partialRecord(
    z.enum(["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]),
    z.array(
      z.object({ start: z.iso.time({ precision: -1 }), end: z.iso.time({ precision: -1 }) })
        .refine((slot) => slot.start < slot.end, "Availability must end after it starts"),
    ).max(24),
  ),
});

export type ConsultantApplication = z.infer<typeof consultantApplicationSchema>;

const fieldLabels: Record<string, string> = {
  category: "professional category",
  specialties: "specialisations",
  languages: "languages",
  bio: "bio",
  yearsOfExperience: "years of experience",
  areasOfExpertise: "areas of expertise",
  introVideoUrl: "intro video link",
  perMinuteRate: "rate per minute",
  fullName: "full name",
  displayName: "public display name",
  phone: "mobile number",
  gender: "gender",
  dateOfBirth: "date of birth",
  city: "city",
  state: "state or region",
  country: "country",
  institute: "qualification institute",
  course: "qualification course",
  year: "qualification year",
  name: "platform name",
  url: "platform link",
};

export function formatConsultantApplicationError(error: z.ZodError): string {
  const issues = error.issues.slice(0, 3).map((issue) => {
    if (!issue.message.startsWith("Invalid input")) return issue.message;
    const field = String(issue.path[issue.path.length - 1] ?? "");
    return `Please check ${fieldLabels[field] ?? "your application details"}.`;
  });
  return [...new Set(issues)].join(" ") || "Check your application details.";
}

export function readConsultantApplication(form: FormData) {
  const read = (name: string) => String(form.get(name) ?? "").trim();
  const isNotApplicable = (value: string) => /^(?:n\s*\/?\s*a|not applicable)$/i.test(value);
  const optional = (value: string) => isNotApplicable(value) ? "" : value;
  const list = (name: string) => read(name).split(",").map(value => value.trim()).filter(Boolean);
  const credentials = Array.from({ length: 10 }, (_, index) => {
    const rawInstitute = read(`institute-${index}`);
    const rawCourse = read(`course-${index}`);
    const institute = optional(rawInstitute);
    const course = optional(rawCourse);
    return {
      institute,
      course,
      year: (!institute && !course && (rawInstitute || rawCourse))
        ? "" : optional(read(`year-${index}`)),
    };
  }).filter(row => row.institute || row.course || row.year);
  const links = Array.from({ length: 10 }, (_, index) => ({
    name: optional(read(`platform-${index}`)), url: optional(read(`url-${index}`)),
  })).filter(row => row.name || row.url);

  return consultantApplicationSchema.safeParse({
    category: read("category"),
    faith: read("faith"),
    specialties: [...new Set([...form.getAll("specialties"), ...list("otherSpecialties")])],
    areasOfExpertise: [...new Set([...form.getAll("expertise"), ...list("otherExpertise")])],
    languages: list("languages"),
    bio: read("bio"),
    yearsOfExperience: Number(read("yearsOfExperience") || NaN),
    perMinuteRate: Number(read("perMinuteRate")),
    introVideoUrl: optional(read("introVideoUrl")),
    availability: {},
    application: {
      fullName: read("fullName"), displayName: read("displayName"), phone: read("phone"),
      gender: read("gender"), dateOfBirth: read("dateOfBirth"), city: read("city"),
      state: read("state"), country: read("country"),
      qualifications: credentials.map(row => ({ ...row, year: Number(row.year) })),
      previousPlatforms: links,
    },
  });
}
