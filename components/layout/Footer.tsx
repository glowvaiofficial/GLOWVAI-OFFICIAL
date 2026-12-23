"use client";

import React, { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  Mail, Phone, MapPin, ScanLine, Truck, ShieldCheck, Headphones, ArrowRight, ArrowUpRight,
  RotateCcw, Handshake, Briefcase, Newspaper, Scale, MessageCircle, type LucideIcon,
} from "lucide-react";
import { BRAND_NAME, siteConfig } from "@/config/site";
import { footerLinks } from "@/config/nav";
import { MEDICAL_NOTE } from "@/config/privacy-copy";
import { submitPublicForm } from "@/lib/forms/submit";
import { track } from "@/lib/analytics";
import { cn, getAssetPath } from "@/lib/utils";
import { ScanDial } from "@/components/motion/ScanDial";
import { CookieSettingsButton } from "@/components/consent/CookieNotice";

const focusRing =
  "focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-brand";

function FooterColumn({ title, links }: { title: string; links: { title: string; href: string }[] }) {
  return (
    <nav aria-label={title}>
      <p className="font-display text-[15px] font-semibold text-ink mb-3">{title}</p>
      <ul>
        {links.map((item) => (
          <li key={item.title}>
            <Link
              href={item.href}
              className={`inline-flex items-center min-h-11 text-[15px] text-ink-muted transition-colors duration-200 hover:text-brand rounded-full ${focusRing}`}
            >
              {item.title}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function NewsletterForm() {
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [website, setWebsite] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consent) return;
    setStatus("loading");
    const ok = await submitPublicForm("Newsletter", {
      email: email.trim(),
      source: "footer",
      consent: "yes",
      website,
    });
    if (ok) track("newsletter_subscribe", { source: "footer" });
    setStatus(ok ? "success" : "error");
  };

  if (status === "success") {
    return (
      <p role="status" aria-live="polite" className="flex items-center gap-3 text-[15px] font-medium text-ink bg-brand/[0.07] rounded-[20px] px-4 py-4">
        <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-brand gv-ring-soft">
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
        </span>
        Thanks. You are subscribed.
      </p>
    );
  }

  const loading = status === "loading";

  return (
    <form onSubmit={handleSubmit} className="space-y-3" noValidate={false}>
      <div>
        <label htmlFor="footer-email" className="block text-sm font-semibold text-ink mb-2">
          Email address
        </label>
        <div className="flex flex-col gap-2">
          <input
            id="footer-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            aria-invalid={status === "error" ? true : undefined}
            aria-describedby={status === "error" ? "footer-email-error" : undefined}
            className="min-w-0 w-full min-h-[52px] px-5 text-[17px] text-ink bg-white border border-ink/15 rounded-full placeholder:text-ink-light transition-colors focus:outline-none focus:border-brand focus:ring-[3px] focus:ring-brand/20"
          />
        </div>
      </div>

      <div className="hidden" aria-hidden="true">
        <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} name="website" />
      </div>

      <label className="flex items-start gap-3 text-sm text-ink-muted cursor-pointer min-h-11">
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
          className="mt-0.5 w-[22px] h-[22px] shrink-0 accent-brand"
        />
        <span>
          I agree to receive emails from {BRAND_NAME}. Read our{" "}
          <Link href="/privacy" className="gv-link-inline text-brand underline underline-offset-[3px]">
            Privacy policy
          </Link>
          .
        </span>
      </label>

      <button
        type="submit"
        disabled={!consent || loading}
        aria-busy={loading}
        className={`inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full bg-brand px-6 text-[1rem] font-semibold text-white transition-colors duration-200 hover:bg-brand-dark active:translate-y-px disabled:cursor-not-allowed disabled:bg-ink/15 disabled:text-ink/55 ${focusRing}`}
      >
        {loading && (
          <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white motion-reduce:animate-none" />
        )}
        {loading ? "Subscribing..." : "Subscribe"}
      </button>

      {status === "error" && (
        <p id="footer-email-error" role="alert" className="text-sm font-medium text-[#9B1C1C] bg-[#9B1C1C]/[0.06] rounded-[14px] px-4 py-2.5">
          Could not subscribe right now. Please try again.
        </p>
      )}
    </form>
  );
}

const departments: { key: string; Icon: LucideIcon; label: string; href: string; desc: string; email: string }[] = [
  { key: "contact", Icon: MessageCircle, label: "General enquiries", href: "/contact", desc: "Questions about scans, routines & care", email: "glowvai.official@gmail.com" },
  { key: "support", Icon: Truck, label: "Orders & delivery", href: "/delivery", desc: "Delivery areas and order tracking", email: "glowvai.official@gmail.com" },
  { key: "returns", Icon: RotateCcw, label: "Returns & refunds", href: "/returns", desc: "14-day guarantee & UPI refund timelines", email: "glowvai.official@gmail.com" },
  { key: "partners", Icon: Handshake, label: "Partners & brands", href: "/partners", desc: "Retail pharmacy hubs & brand listings", email: "glowvai.official@gmail.com" },
  { key: "careers", Icon: Briefcase, label: "Careers", href: "/careers", desc: "Engineering, operations & beauty advisor jobs", email: "glowvai.official@gmail.com" },
  { key: "press", Icon: Newspaper, label: "Press & media", href: "/press", desc: "Official company facts & downloadable brand kit", email: "glowvai.official@gmail.com" },
  { key: "privacy", Icon: ShieldCheck, label: "Privacy & data", href: "/privacy", desc: "App skin scan data and your privacy choices", email: "glowvai.official@gmail.com" },
  { key: "grievance", Icon: Scale, label: "Grievance officer", href: "/grievance", desc: "Consumer protection & regulatory redressal", email: "glowvai.official@gmail.com" },
];

const socialClass = cn(
  "w-11 h-11 rounded-full border border-ink/15 bg-white flex items-center justify-center text-ink transition-colors duration-200 hover:border-brand hover:text-brand",
  focusRing
);

export function Footer() {
  const currentYear = new Date().getFullYear();
  const pathname = usePathname();

  return (
    <footer className="border-t border-ink/10">
      {/* Closing brand moment: the scan ring, one line, one button, and what you get. The home page ends with its own. */}
      <div className={cn("gv-page pt-12 sm:pt-16", pathname === "/" && "hidden")}>
        <div className="gv-reveal-scale relative isolate overflow-hidden rounded-[28px] bg-[#050D2E] p-6 py-10 text-white sm:p-10 sm:py-14 lg:p-16">
          <ScanDial className="pointer-events-none absolute -right-24 -top-24 -z-10 h-[360px] w-[360px] opacity-70 sm:h-[460px] sm:w-[460px] lg:-right-10 lg:-top-32 lg:h-[560px] lg:w-[560px]" />
          <div className="flex flex-col items-start gap-6">
            <Image src={getAssetPath("/brand/glowvai-mark-white.png")} alt="" width={437} height={512} className="h-10 w-auto" />
            <div>
              <p className="text-[clamp(2rem,1.3rem+3vw,3.75rem)] font-bold leading-[1.04] tracking-[-0.03em] text-white">
                Skincare starts here.
              </p>
              <p className="mt-3 max-w-md text-[1.0625rem] leading-relaxed text-white/80">
                Free skin scan in the GlowVai app. Delivery in about 15 minutes in covered areas of Vijayawada.
              </p>
            </div>
            <Link
              href="/face-analysis"
              data-track="scan_cta_click"
              data-track-location="footer"
              className="gv-scanring inline-flex min-h-[52px] items-center justify-center gap-2.5 rounded-full bg-white px-7 text-[1.0625rem] font-medium text-brand transition-colors duration-200 hover:bg-[#EDF3FF] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-[3px] focus-visible:outline-white"
            >
              <span>Skin scan in our app</span>
              <ArrowRight className="w-5 h-5" aria-hidden="true" />
            </Link>
          </div>

          <ul className="mt-10 grid grid-cols-2 gap-x-6 gap-y-6 border-t border-white/15 pt-7 lg:grid-cols-4">
            {[
              { Icon: ScanLine, t: "Skin scan", d: "In the GlowVai app" },
              { Icon: Truck, t: "Delivery by rider", d: "About 15 min in covered areas" },
              { Icon: ShieldCheck, t: "Private by design", d: "Delete your data anytime" },
              { Icon: Headphones, t: "Real support", d: "WhatsApp and email" },
            ].map(({ Icon, t, d }) => (
              <li key={t} className="flex flex-col gap-2 sm:flex-row sm:items-start sm:gap-3">
                <Icon className="h-5 w-5 shrink-0 text-[#9DC1FF]" aria-hidden="true" />
                <span>
                  <span className="block text-[15px] font-medium leading-tight text-white">{t}</span>
                  <span className="block text-[13px] text-white/70">{d}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="gv-page pt-14 sm:pt-16">
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-12 gap-x-6 gap-y-10 pb-12 items-start">
          <div className="col-span-2 md:col-span-4 space-y-5">
            <Link href="/" className={`inline-flex min-h-11 items-center gap-2.5 rounded-full ${focusRing}`} aria-label={`${BRAND_NAME} home`}>
              <Image src={getAssetPath("/brand/glowvai-wordmark.png")} alt="GLOW VAI" width={132} height={35} className="h-9 w-auto" />
            </Link>
            <ul className="space-y-1 text-[15px]">
              <li>
                <a href="mailto:glowvai.official@gmail.com" className={`inline-flex min-h-11 items-center gap-2.5 text-ink hover:text-brand rounded-full ${focusRing}`}>
                  <Mail className="w-4 h-4 shrink-0 text-brand" aria-hidden="true" />
                  <span>glowvai.official@gmail.com</span>
                </a>
              </li>
              <li>
                <a href="tel:+918977855998" className={`inline-flex min-h-11 items-center gap-2.5 text-ink hover:text-brand rounded-full ${focusRing}`}>
                  <Phone className="w-4 h-4 shrink-0 text-brand" aria-hidden="true" />
                  <span>+91 89778 55998</span>
                </a>
              </li>
              <li className="flex items-start gap-2.5 text-ink-muted py-2">
                <MapPin className="w-4 h-4 shrink-0 mt-1 text-brand" aria-hidden="true" />
                <span>Vijayawada &amp; Visakhapatnam, Andhra Pradesh, India</span>
              </li>
            </ul>
            <div className="flex items-center gap-3 pt-1">
              {siteConfig.socials.instagram && (
                <a href={siteConfig.socials.instagram} target="_blank" rel="me noopener noreferrer" aria-label="GLOW VAI on Instagram" className={socialClass}>
                  <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
                  </svg>
                </a>
              )}
              {siteConfig.socials.twitter && (
                <a href={siteConfig.socials.twitter} target="_blank" rel="me noopener noreferrer" aria-label="GLOW VAI on X" className={socialClass}>
                  <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                  </svg>
                </a>
              )}
              {siteConfig.socials.linkedin && (
                <a href={siteConfig.socials.linkedin} target="_blank" rel="me noopener noreferrer" aria-label="GLOW VAI on LinkedIn" className={socialClass}>
                  <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M19 0h-14c-2.761 0-5 2.239-5 5v14c0 2.761 2.239 5 5 5h14c2.762 0 5-2.239 5-5v-14c0-2.761-2.238-5-5-5zm-11 19h-3v-11h3v11zm-1.5-12.268c-.966 0-1.75-.79-1.75-1.764s.784-1.764 1.75-1.764 1.75.79 1.75 1.764-.783 1.764-1.75 1.764zm13.5 12.268h-3v-5.604c0-3.368-4-3.113-4 0v5.604h-3v-11h3v1.765c1.396-2.586 7-2.777 7 2.476v6.759z" />
                  </svg>
                </a>
              )}
            </div>
          </div>

          <div className="lg:col-span-2"><FooterColumn title="Shop" links={footerLinks.shop} /></div>
          <div className="lg:col-span-2"><FooterColumn title="Company" links={footerLinks.company} /></div>
          <div className="lg:col-span-2"><FooterColumn title="Help" links={footerLinks.help} /></div>
          <div className="lg:col-span-2"><FooterColumn title="Partners" links={footerLinks.partners} /></div>
        </div>

        {/* Department directory and newsletter */}
        <div className="border-t border-ink/10 py-12 grid grid-cols-1 lg:grid-cols-12 gap-x-10 gap-y-12">
          <div className="lg:col-span-8">
            <h2 className="font-display font-semibold text-2xl tracking-[-0.01em] text-ink">Department Directory</h2>
            <p className="text-[15px] text-ink-muted mt-1.5">Dedicated guides, policy documents, and support channels for each area.</p>
            <ul className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3">
              {departments.map(({ key, Icon, label, href, desc, email }) => (
                <li key={key} className="flex">
                  <Link
                    href={href}
                    className={`gv-lift group flex w-full items-start gap-3 rounded-[20px] border border-ink/10 bg-white p-3 sm:gap-4 sm:rounded-[24px] sm:p-4 ${focusRing}`}
                  >
                    <span aria-hidden="true" className="gv-ring-soft flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-brand">
                      <Icon className="w-[18px] h-[18px]" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="font-display font-semibold text-[16px] text-ink transition-colors group-hover:text-brand">{label}</span>
                        <ArrowUpRight className="w-4 h-4 shrink-0 text-ink-light transition-colors group-hover:text-brand" aria-hidden="true" />
                      </span>
                      <span className="mt-1 hidden text-[14px] leading-snug text-ink-muted sm:block">{desc}</span>
                      <span className="mt-2 inline-block break-all rounded-full bg-brand/[0.07] px-2.5 py-0.5 text-[13px] font-medium text-ink">{email}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div className="lg:col-span-4">
            <div className="rounded-[28px] border border-ink/10 bg-white p-6 sm:p-7">
              <h2 className="font-display font-semibold text-xl tracking-[-0.01em] text-ink">Skin tips, once in a while.</h2>
              <p className="text-[15px] text-ink-muted mt-1 mb-5">No spam. Unsubscribe any time.</p>
              <NewsletterForm />
            </div>
          </div>
        </div>

        {/* Legal */}
        {/* The extra space below keeps the floating chat button off these links until the page is wide enough. */}
        <div className="border-t border-ink/10 pt-6 pb-24 xl:pb-6 flex flex-col gap-3 text-[13px] text-ink-muted text-center md:text-left lg:flex-row lg:items-center lg:justify-between">
          <p>&copy; {currentYear} {BRAND_NAME}. All rights reserved.</p>
          <p className="max-w-xl lg:text-center">{MEDICAL_NOTE}</p>
          <ul className="flex flex-wrap items-center justify-center gap-x-5 gap-y-0 lg:justify-end">
            {footerLinks.legal.map((item) => (
              <li key={item.title}>
                <Link href={item.href} className={`inline-flex items-center min-h-11 transition-colors hover:text-brand rounded-full ${focusRing}`}>
                  {item.title}
                </Link>
              </li>
            ))}
            <li>
              <CookieSettingsButton className={`inline-flex items-center min-h-11 cursor-pointer transition-colors hover:text-brand rounded-full ${focusRing}`} />
            </li>
          </ul>
        </div>
      </div>
    </footer>
  );
}
