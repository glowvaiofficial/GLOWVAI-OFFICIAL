"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { submitPublicForm, normalizePhone } from "@/lib/forms/submit";
import { Section, focusRing } from "@/components/home/shared";
import { siteConfig } from "@/config/site";
import { complianceConfig } from "@/config/compliance";
import { contactFormSchema } from "@/lib/schemas";
import { Check, Mail, Phone, MapPin, Clock, ArrowRight } from "lucide-react";
import { PageHero, ScanBand } from "@/components/pages/PageKit";
import { JumpNav } from "../help/_ui/JumpNav";

const input =
  "w-full min-h-[52px] px-4 text-[17px] text-ink bg-white border-[1.5px] border-ink/25 rounded-[14px] placeholder:text-ink-light focus:outline-none focus:border-brand focus:ring-[3px] focus:ring-brand/20";

const label = "block text-sm font-semibold text-ink";
const err = "mt-1 text-sm text-[#9B1C1C]";

export function ContactClient() {
  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    topic: "scan" as "order" | "scan" | "product" | "press" | "other",
    message: "",
    consent: false,
    website: "",
  });

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const successRef = useRef<HTMLDivElement>(null);

  // The thank-you card is much shorter than the form, so bring it into view instead of leaving the reader below it.
  useEffect(() => {
    if (!success) return;
    successRef.current?.focus({ preventScroll: true });
    successRef.current?.scrollIntoView({ block: "center" });
  }, [success]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});

    const validated = contactFormSchema.safeParse(form);
    if (!validated.success) {
      const errMap: Record<string, string> = {};
      validated.error.issues.forEach((i) => {
        if (i.path[0]) errMap[i.path[0].toString()] = i.message;
      });
      setErrors(errMap);
      // The send button is far below the first fields on a phone: move to the first field that needs fixing.
      const first = ["name", "email", "message", "consent"].find((k) => errMap[k]);
      if (first) document.getElementById(`c-${first}`)?.focus();
      return;
    }

    setIsSubmitting(true);
    try {
      const ok = await submitPublicForm("Contact", {
        name: form.name,
        email: form.email,
        phone: normalizePhone(form.phone),
        topic: form.topic,
        message: form.message,
        website: form.website,
      });

      if (!ok) throw new Error("Submission failed");
      setSuccess(true);
    } catch {
      setErrors({ form: "Could not send your message. Please try again, or email us directly." });
    } finally {
      setIsSubmitting(false);
    }
  };

  const hasGrievanceInfo = Boolean(complianceConfig.grievanceOfficerName || complianceConfig.grievanceOfficerEmail);

  return (
    <div className="bg-paper text-ink">
      <PageHero
        id="contact-title"
        n="01"
        label="Get in touch"
        title="We reply on working days."
        intro="Ask about a skin scan in the GlowVai app, a routine, or an order. Tell us what you need and we will reply."
        crumbs={[{ label: "Contact" }]}
      />
      <div className="lg:hidden">
        <JumpNav items={[{ id: "ways", title: "Email, phone and address" }, { id: "message", title: "Send a message" }]} />
      </div>
      <Section pad="tight">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-x-12 gap-y-10">
          <div id="ways" className="scroll-mt-28 lg:col-span-5">
            <ul className="gv-card divide-y divide-ink/10 px-6">
              {siteConfig.supportEmail && siteConfig.supportEmail.trim() !== "" && (
                <li className="flex items-start gap-4 py-5">
                  <span aria-hidden="true" className="mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-brand gv-ring-soft"><Mail className="h-4 w-4" /></span>
                  <div>
                    <p className="font-semibold text-sm">Direct Support Email</p>
                    <a href={`mailto:${siteConfig.supportEmail}`} className={`inline-flex min-h-11 items-center text-[16px] text-ink-muted underline underline-offset-4 decoration-ink/30 hover:decoration-ink rounded ${focusRing}`}>
                      {siteConfig.supportEmail}
                    </a>
                  </div>
                </li>
              )}
              {siteConfig.phone && siteConfig.phone.trim() !== "" && (
                <li className="flex items-start gap-4 py-5">
                  <span aria-hidden="true" className="mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-brand gv-ring-soft"><Phone className="h-4 w-4" /></span>
                  <div>
                    <p className="font-semibold text-sm">WhatsApp Helpline & Voice</p>
                    <a
                      href={`https://wa.me/${siteConfig.phone.replace(/[^0-9]/g, "")}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`inline-flex min-h-11 items-center text-[16px] text-ink-muted underline underline-offset-4 decoration-ink/30 hover:decoration-ink rounded ${focusRing}`}
                    >
                      {siteConfig.phone}
                    </a>
                    <p className="text-xs text-ink-light mt-0.5">Telugu and English assistance</p>
                  </div>
                </li>
              )}
            </ul>

            <div className="gv-card mt-5 space-y-3 p-6 text-sm text-ink-muted">
              <p className="font-semibold text-ink">Headquarters & Operating Hours</p>
              <p className="flex items-start gap-3"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />GLOW VAI, A8 FF6, Vambay Colony, near GNR Towers, Ajith Singh Nagar, Vijayawada, Andhra Pradesh, 520015, India</p>
              <p className="flex items-start gap-3"><Clock className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />Mon – Sat: 9:00 AM – 8:00 PM IST &middot; Sunday: 10:00 AM – 4:00 PM</p>
            </div>

            <div className="mt-5 flex flex-wrap gap-2 text-sm">
              <Link href="/delivery" className="inline-flex min-h-11 items-center rounded-full bg-white px-4 py-1.5 text-ink gv-ring-soft hover:text-brand">
                15-Min Delivery Info &rarr;
              </Link>
              <Link href="/returns" className="inline-flex min-h-11 items-center rounded-full bg-white px-4 py-1.5 text-ink gv-ring-soft hover:text-brand">
                Returns & 14-Day Guarantee &rarr;
              </Link>
              <Link href="/grievance" className="inline-flex min-h-11 items-center rounded-full bg-white px-4 py-1.5 text-ink gv-ring-soft hover:text-brand">
                Grievance Officer &rarr;
              </Link>
            </div>
          </div>

          <div id="message" className="scroll-mt-28 lg:col-span-7">
            <div className="gv-card p-6 sm:p-8 lg:p-10">
              {success ? (
                <div ref={successRef} tabIndex={-1} role="status" className="space-y-3 py-8 text-center focus:outline-none sm:py-12">
                  <span aria-hidden="true" className="mx-auto inline-flex h-16 w-16 items-center justify-center rounded-full bg-white text-brand gv-ring gv-breathe"><Check className="h-7 w-7" /></span>
                  <h2 className="font-display font-semibold text-2xl">Thanks. Your message is with us.</h2>
                  <p className="text-ink-muted">We will reply to the email you gave. Working days only.</p>
                  <Link href="/" className={`inline-flex min-h-11 items-center font-semibold underline underline-offset-4 rounded ${focusRing}`}>
                    Back to the home page
                  </Link>
                </div>
              ) : (
                <form onSubmit={handleSubmit} noValidate className="space-y-5">
                  <h2 className="font-display font-semibold text-2xl">Send a message</h2>

                  {/* Honeypot: hidden from people, filled by bots */}
                  <div className="hidden" aria-hidden="true">
                    <input type="text" name="website" tabIndex={-1} autoComplete="off" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <div>
                      <label htmlFor="c-name" className={label}>Name</label>
                      <input id="c-name" type="text" required autoComplete="name" placeholder="Ananya Roy" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} aria-invalid={!!errors.name} aria-describedby={errors.name ? "c-name-error" : undefined} className={`${input} mt-2`} />
                      {errors.name && <p id="c-name-error" className={err} role="alert">{errors.name}</p>}
                    </div>
                    <div>
                      <label htmlFor="c-email" className={label}>Email</label>
                      <input id="c-email" type="email" required autoComplete="email" placeholder="ananya@example.com" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} aria-invalid={!!errors.email} aria-describedby={errors.email ? "c-email-error" : undefined} className={`${input} mt-2`} />
                      {errors.email && <p id="c-email-error" className={err} role="alert">{errors.email}</p>}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <div>
                      <label htmlFor="c-phone" className={label}>Phone <span className="font-normal text-ink-muted">(optional)</span></label>
                      <input id="c-phone" type="tel" autoComplete="tel" placeholder="98765 43210" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={`${input} mt-2`} />
                    </div>
                    <div>
                      <label htmlFor="c-topic" className={label}>Topic</label>
                      <select id="c-topic" value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value as typeof form.topic })} className={`${input} mt-2`}>
                        <option value="scan">App skin scan</option>
                        <option value="order">Orders and delivery</option>
                        <option value="product">Product information</option>
                        <option value="press">Press and partnerships</option>
                        <option value="other">Something else</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-baseline justify-between">
                      <label htmlFor="c-message" className={label}>Message</label>
                      <span className="text-[13px] text-ink-light">{form.message.length}/1000</span>
                    </div>
                    <textarea
                      id="c-message"
                      required
                      maxLength={1000}
                      rows={5}
                      placeholder="How can we help?"
                      value={form.message}
                      onChange={(e) => setForm({ ...form, message: e.target.value })}
                      aria-invalid={!!errors.message}
                      aria-describedby={errors.message ? "c-message-error" : undefined}
                      className="mt-2 w-full px-4 py-3 text-[17px] text-ink bg-white border-[1.5px] border-ink/25 rounded-[14px] placeholder:text-ink-light focus:outline-none focus:border-brand focus:ring-[3px] focus:ring-brand/20"
                    />
                    {errors.message && <p id="c-message-error" className={err} role="alert">{errors.message}</p>}
                  </div>

                  <div>
                    <label className="flex items-start gap-3 text-[15px] text-ink-muted cursor-pointer min-h-11">
                      <input
                        id="c-consent"
                        type="checkbox"
                        required
                        aria-invalid={!!errors.consent}
                        aria-describedby={errors.consent ? "c-consent-error" : undefined}
                        checked={form.consent}
                        onChange={(e) => setForm({ ...form, consent: e.target.checked })}
                        className="mt-1 w-[22px] h-[22px] shrink-0 accent-brand"
                      />
                      <span>
                        I agree to GLOW VAI storing my details to reply to my message. Read our{" "}
                        <Link href="/privacy" target="_blank" className={`gv-link-inline text-ink underline underline-offset-4 font-semibold rounded ${focusRing}`}>Privacy policy</Link>.
                      </span>
                    </label>
                    {errors.consent && <p id="c-consent-error" className={err} role="alert">{errors.consent}</p>}
                  </div>

                  {errors.form && (
                    <p role="alert" className="rounded-[14px] border border-[#9B1C1C]/40 bg-[#FFF5F5] p-4 text-[15px] text-[#9B1C1C]">{errors.form}</p>
                  )}

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className={`inline-flex w-full min-h-[52px] items-center justify-center gap-2 rounded-full bg-brand text-white font-semibold text-[16px] transition-colors hover:bg-brand-dark disabled:opacity-50 ${focusRing}`}
                  >
                    {isSubmitting ? "Sending…" : (<>Send message<ArrowRight className="h-4 w-4" aria-hidden="true" /></>)}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </Section>
      <ScanBand id="contact-scan" />
    </div>
  );
}
