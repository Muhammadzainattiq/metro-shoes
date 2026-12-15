import { z } from "zod";
import type { Region } from "@/lib/money";

/** Input validation rules – Annexe A2 (accounts, phones, passwords, addresses). */

export const PK_PROVINCES = [
  "Punjab",
  "Sindh",
  "Khyber Pakhtunkhwa",
  "Balochistan",
  "Islamabad Capital Territory",
  "Gilgit-Baltistan",
  "Azad Jammu and Kashmir",
] as const;

/** Remove spaces, dashes and brackets; convert a leading 00 to +. */
export const normaliseMobile = (raw: string) => raw.replace(/[\s\-()]/g, "").replace(/^00/, "+");

/** Pakistan: +92 followed by 10 digits starting with 3. UK: +44 followed by 10 digits starting with 7. */
export function validMobile(raw: string, region: Region): boolean {
  const m = normaliseMobile(raw);
  return region === "PK" ? /^\+923\d{9}$/.test(m) : /^\+447\d{9}$/.test(m);
}

export const mobileMessage = (region: Region) =>
  region === "PK"
    ? "Enter a Pakistan mobile number: +92 followed by 10 digits starting with 3, e.g. +92 300 1234567."
    : "Enter a UK mobile number: +44 followed by 10 digits starting with 7, e.g. +44 7700 900123.";

const UK_POSTCODE = /^(GIR ?0AA|[A-PR-UWYZ]([0-9]{1,2}|[A-HK-Y][0-9]{1,2}|[0-9][A-HJKPS-UW]|[A-HK-Y][0-9][ABEHMNPRV-Y]) ?[0-9][ABD-HJLNP-UW-Z]{2})$/i;

export function normalisePostcode(raw: string): string {
  const compact = raw.toUpperCase().replace(/\s+/g, "");
  return compact.length > 3 ? `${compact.slice(0, -3)} ${compact.slice(-3)}` : compact;
}
export const validUkPostcode = (raw: string) => UK_POSTCODE.test(raw.trim());

export const passwordSchema = z
  .string()
  .min(8, "Use at least 8 characters.")
  .max(128, "Use no more than 128 characters.")
  .refine((v) => /[A-Z]/.test(v), "Include at least one upper-case letter.")
  .refine((v) => /[a-z]/.test(v), "Include at least one lower-case letter.")
  .refine((v) => /\d/.test(v), "Include at least one number.");

export const emailSchema = z.string().trim().toLowerCase().max(254).email("Enter a valid email address.");

export const registrationSchema = z
  .object({
    fullName: z.string().trim().min(2, "Enter your full name.").max(100, "Name is too long."),
    email: emailSchema,
    region: z.enum(["PK", "UK"], { message: "Choose Pakistan or the United Kingdom." }),
    mobile: z.string().trim().min(1, "Enter your mobile number."),
    password: passwordSchema,
    confirmPassword: z.string(),
    marketing: z.boolean().optional(),
  })
  .superRefine((v, ctx) => {
    if (!validMobile(v.mobile, v.region)) ctx.addIssue({ code: "custom", path: ["mobile"], message: mobileMessage(v.region) });
    if (v.password !== v.confirmPassword) ctx.addIssue({ code: "custom", path: ["confirmPassword"], message: "Passwords do not match." });
  });

export const addressSchema = z
  .object({
    label: z.string().trim().max(30).default("Home"),
    recipientName: z.string().trim().min(2, "Enter the recipient's name.").max(100),
    mobile: z.string().trim().min(1, "Enter a mobile number."),
    line1: z.string().trim().min(3, "Enter the first line of the address.").max(120),
    line2: z.string().trim().max(120).optional().default(""),
    city: z.string().trim().min(2, "Enter the town or city.").max(60),
    province: z.string().trim().optional().default(""),
    postcode: z.string().trim().optional().default(""),
    country: z.enum(["PK", "UK"]),
  })
  .superRefine((v, ctx) => {
    if (!validMobile(v.mobile, v.country)) ctx.addIssue({ code: "custom", path: ["mobile"], message: mobileMessage(v.country) });
    if (v.country === "PK") {
      if (!v.province) ctx.addIssue({ code: "custom", path: ["province"], message: "Choose a province for Pakistan addresses." });
      else if (!(PK_PROVINCES as readonly string[]).includes(v.province)) ctx.addIssue({ code: "custom", path: ["province"], message: "Choose a province from the list." });
    } else if (!v.postcode || !validUkPostcode(v.postcode)) {
      ctx.addIssue({ code: "custom", path: ["postcode"], message: "Enter a valid UK postcode, e.g. SW1A 1AA." });
    }
  });

export type AddressInput = z.infer<typeof addressSchema>;

/** Flatten zod issues into { field: firstMessage }. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "form";
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

export const formString = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
};
export const formInt = (fd: FormData, key: string) => {
  const n = Number.parseInt(formString(fd, key), 10);
  return Number.isFinite(n) ? n : NaN;
};
