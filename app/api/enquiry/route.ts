// POST /api/enquiry: the contact form and the partner form of the website. Public. Saves a row in the team's sheet and, when
// an email key is set, also writes to the support address. Says "sent" only when at least one of the two really worked.
import { NextResponse, type NextRequest } from "next/server";
import { siteConfig } from "@/config/site";
import { checkEnquiry, enquiryRecord } from "@/lib/enquiry/rules";
import { submitPublicForm } from "@/lib/forms/submit";
import { sendEmail } from "@/lib/email/send";
import { limitByIp, limitByIpShared } from "@/lib/shop/server";

export const dynamic = "force-dynamic";
const MAX_BODY = 6_000;
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: NextRequest) {
  const burst = limitByIp(req, "enquiry", 6);
  if (burst) return burst;
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return reply({ ok: false, error: "That message is too long." }, 413);
  const text = await req.text().catch(() => "");
  if (text.length > MAX_BODY) return reply({ ok: false, error: "That message is too long." }, 413);
  let raw: Record<string, unknown> | null = null;
  try { raw = JSON.parse(text); } catch { /* answered below */ }
  if (!raw || typeof raw !== "object") return reply({ ok: false, error: "Please check the form and try again." }, 400);
  // A field people never see. Only bots fill it, and they are told nothing.
  if (raw.website) return reply({ ok: true });
  const checked = checkEnquiry(raw);
  if (!checked.ok) return reply({ ok: false, error: "Please check the form and try again.", errors: checked.errors }, 400);
  const hourly = await limitByIpShared(req, "enquiry", 10, 60 * 60_000, "You have sent several messages already. Please try again in an hour, or write to us on WhatsApp.");
  if (hourly) return hourly;

  const ref = `CT-${Date.now().toString(36).toUpperCase()}`;
  const record = enquiryRecord(checked.value);
  const [saved, mailed] = await Promise.all([
    submitPublicForm("Contact", { ...record, website: "" }),
    // Without a key the mail client only pretends to send, so it is not asked.
    process.env.RESEND_API_KEY
      ? sendEmail({ template: "contact_notify", to: siteConfig.supportEmail, data: { ...record, ref, topic: checked.value.kind === "partner" ? "Partner enquiry" : "Website message" }, relatedId: ref, replyTo: record.email || undefined }).then((r) => r.ok && !r.skipped)
      : false,
  ]);
  if (!saved && !mailed) return reply({ ok: false, error: "We could not send that just now. Please try again, or write to us on WhatsApp." }, 502);
  return reply({ ok: true });
}
