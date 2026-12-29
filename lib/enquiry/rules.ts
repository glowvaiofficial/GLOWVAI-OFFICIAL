// The contact and partner forms of the website. One schema per form, used by the page and by /api/enquiry, so both check the
// same things. No server imports here.
import { z } from "zod";

const oneLine = (max: number) => z.string().trim().max(max, `Please keep this under ${max} letters.`).refine((v) => !/[\r\n<>]/.test(v), "Please use plain text.");
const name = oneLine(80).pipe(z.string().min(2, "Please enter your name."));
const phone = z.string().trim().max(20, "Please check the phone number.").transform((v) => v.replace(/[\s()-]/g, "")).pipe(z.string().regex(/^(\+91|91|0)?[6-9]\d{9}$/, "Enter a 10-digit Indian mobile number."));
const consent = z.literal(true, { message: "Please tick this so we can reply to you." });

export const PARTNER_TYPES = ["Distributor", "Store", "Beauty parlour"] as const;

export const contactSchema = z.object({
  kind: z.literal("contact"),
  name,
  email: z.string().trim().max(120).pipe(z.email("Enter an email address we can reply to.")),
  message: z.string().trim().min(10, "Please write a little more, at least 10 letters.").max(1000, "Please keep this under 1,000 letters."),
  consent,
});
export const partnerSchema = z.object({
  kind: z.literal("partner"),
  name,
  business: oneLine(120).pipe(z.string().min(2, "Please enter your business name.")),
  type: z.enum(PARTNER_TYPES, { message: "Please choose one." }),
  city: oneLine(60).pipe(z.string().min(2, "Please enter your city.")),
  phone,
  consent,
});
export const enquirySchema = z.discriminatedUnion("kind", [contactSchema, partnerSchema]);
export type Enquiry = z.infer<typeof enquirySchema>;

/** Checks a form. `errors` holds the first message for each field that needs fixing. */
export function checkEnquiry(raw: unknown): { ok: true; value: Enquiry } | { ok: false; errors: Record<string, string> } {
  const r = enquirySchema.safeParse(raw);
  if (r.success) return { ok: true, value: r.data };
  const errors: Record<string, string> = {};
  for (const i of r.error.issues) errors[String(i.path[0] ?? "form")] ??= i.message;
  return { ok: false, errors };
}

/** The row for the team's sheet and the text of the email, from a checked form. */
export function enquiryRecord(e: Enquiry): { topic: string; name: string; email: string; phone: string; message: string } {
  return e.kind === "contact"
    ? { topic: "other", name: e.name, email: e.email, phone: "", message: e.message }
    : { topic: "press", name: e.name, email: "", phone: e.phone, message: `PARTNER ENQUIRY\nBusiness: ${e.business}\nType: ${e.type}\nCity: ${e.city}\nPhone: ${e.phone}` };
}
