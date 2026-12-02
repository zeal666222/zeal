import { z } from "zod";

export const consultantApplicationSchema = z.object({
  category: z.enum([
    "ASTROLOGER", "PSYCHOLOGIST", "TAROT", "NUMEROLOGIST", "PALMIST",
    "VASTU", "REIKI", "LIFE_COACH", "HEALER", "MOTIVATIONAL_SPEAKER",
    "SPIRITUAL_GUIDE", "YOGA_INSTRUCTOR",
  ]),
  specialties: z.array(z.string().trim().min(1).max(100)).min(1).max(20),
  languages: z.array(z.string().trim().min(1).max(100)).min(1).max(20),
  bio: z.string().trim().min(100).max(300),
  yearsOfExperience: z.number().int().min(0).max(80),
  areasOfExpertise: z.array(z.string().trim().min(1).max(100)).min(1).max(20),
  introVideoUrl: z.url({ protocol: /^https$/ }).max(500).optional(),
  application: z.object({
    fullName: z.string().trim().min(2).max(160),
    displayName: z.string().trim().min(2).max(80),
    phone: z.string().trim().regex(/^\+?[\d ().-]{7,30}$/)
      .refine(value => /^\d{7,15}$/.test(value.replace(/\D/g, "")), "Enter a valid mobile number"),
    gender: z.enum(["female", "male", "non-binary", "other", "prefer-not"]),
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
      url: z.url({ protocol: /^https$/ }).max(500),
    })).max(10),
  }),
  perMinuteRate: z.number().min(10).max(500),
  faith: z.enum(["HINDU", "ISLAM", "CHRISTIAN", "BUDDHIST", "JEWISH", "SIKH", "OTHER"]),
  availability: z.partialRecord(
    z.enum(["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]),
    z.array(
      z.object({ start: z.iso.time({ precision: -1 }), end: z.iso.time({ precision: -1 }) })
        .refine((slot) => slot.start < slot.end, "Availability must end after it starts"),
    ).max(24),
  ),
});

export type ConsultantApplication = z.infer<typeof consultantApplicationSchema>;

export function readConsultantApplication(form: FormData) {
  const read = (name: string) => String(form.get(name) ?? "").trim();
  const list = (name: string) => read(name).split(",").map(value => value.trim()).filter(Boolean);
  const credentials = Array.from({ length: 10 }, (_, index) => ({
    institute: read(`institute-${index}`),
    course: read(`course-${index}`),
    year: read(`year-${index}`),
  })).filter(row => row.institute || row.course || row.year);
  const links = Array.from({ length: 10 }, (_, index) => ({
    name: read(`platform-${index}`), url: read(`url-${index}`),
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
    introVideoUrl: read("introVideoUrl") || undefined,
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
