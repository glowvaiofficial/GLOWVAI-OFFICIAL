import React from "react";
import Link from "next/link";
import { ArrowRight, Plus } from "lucide-react";
import Image from "next/image";
import { Section, SectionTitle, ArtSlot, focusRing } from "./shared";
import { HOME_ART } from "@/config/hero-art";
import { getAssetPath } from "@/lib/utils";
import { faqItems } from "@/config/content";

export function FaqHome() {
  return (
    <Section id="faq" tone="deep" labelledBy="faq-title">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-x-12 gap-y-10">
        <div className="lg:col-span-4">
          <SectionTitle id="faq-title">Everything you need to know.</SectionTitle>
          <p className="mt-5 text-ink-muted max-w-[34ch]">Clear answers about the scan, privacy and delivery.</p>
          <div className="gv-ring-soft mt-8 rounded-[28px] bg-white/90 p-5 text-[15px] text-ink-muted space-y-2">
            <p className="font-display font-semibold text-lg text-ink">Still curious?</p>
            <p>
              <a
                href="https://wa.me/918977855998"
                target="_blank"
                rel="noopener noreferrer"
                data-track="whatsapp_click"
                data-track-location="faq"
                className={`inline-flex min-h-11 items-center font-medium text-ink gv-link-inline underline underline-offset-[3px] rounded ${focusRing}`}
              >
                Chat on WhatsApp
              </a>
            </p>
            <p>
              <a href="mailto:glowvai.official@gmail.com" className={`inline-flex min-h-11 items-center font-medium text-ink gv-link-inline underline underline-offset-[3px] rounded ${focusRing}`}>
                Email glowvai.official@gmail.com
              </a>
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3 lg:col-span-8">
          {faqItems.map((item, i) => (
            <details key={item.question} open={i === 0} data-faq-id={`q${i + 1}`} className="group rounded-[28px] bg-white/90 px-5 shadow-card transition-shadow duration-300 open:gv-ring-soft sm:px-7">
              <summary
                className={`flex min-h-14 cursor-pointer list-none items-center justify-between gap-6 rounded-full py-5 [&::-webkit-details-marker]:hidden ${focusRing}`}
              >
                <h3 className="font-display font-semibold text-lg text-ink">{item.question}</h3>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand/[0.08] text-brand">
                  <Plus
                    className="h-5 w-5 transition-transform duration-300 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] group-open:rotate-45 motion-reduce:transition-none"
                    aria-hidden="true"
                  />
                </span>
              </summary>
              <p className="max-w-[62ch] pb-6 text-ink-muted">
                {item.answer}
                {item.question === "What is your returns policy?" && (
                  <>
                    {" "}
                    <Link href="/returns" className="font-medium text-brand underline underline-offset-[3px]">
                      Returns and refunds
                    </Link>
                  </>
                )}
              </p>
            </details>
          ))}
        </div>
      </div>
    </Section>
  );
}

// The closing chapter: the ring comes full circle. Scan, routine, doorstep, as three round lenses, then the one button.
const closingLenses = [
  { art: HOME_ART.finalScan, label: "Scan" },
  { art: HOME_ART.finalRoutine, label: "Routine" },
  { art: HOME_ART.finalDoorstep, label: "Doorstep" },
] as const;

export function FinalCta() {
  return (
    <Section id="start" tone="ink" labelledBy="final-title" pad="md" bleed className="relative isolate overflow-hidden">
      {/* Calm water light behind the closing call to action; a deep blue shade keeps the white words readable */}
      <Image src={getAssetPath("/images/home/cta-water.webp")} alt="" fill sizes="100vw" className="-z-10 object-cover opacity-60 mix-blend-screen" />
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_center,rgba(5,12,43,0.55),rgba(5,12,43,0.15)_70%)]" />
      {/* Concentric glow rings: the page's motif, finished */}
      <svg
        aria-hidden="true"
        focusable="false"
        viewBox="0 0 1000 1000"
        className="pointer-events-none absolute left-1/2 top-1/2 -z-10 h-[1100px] w-[1100px] max-w-none -translate-x-1/2 -translate-y-1/2 opacity-60"
      >
        {[200, 300, 400, 500].map((r, i) => (
          <circle key={r} cx="500" cy="500" r={r - 1} fill="none" stroke="#ffffff" strokeOpacity={0.2 - i * 0.04} strokeWidth="1.5" />
        ))}
      </svg>

      <div className="gv-page text-center">
        <ul className="mx-auto mb-10 flex items-start justify-center gap-5 sm:gap-8">
          {closingLenses.map((l) => (
            <li key={l.label} className="flex flex-col items-center gap-3">
              <ArtSlot art={l.art} sizes="(max-width: 640px) 24vw, 112px" className="gv-ring-light h-[72px] w-[72px] rounded-full sm:h-28 sm:w-28" />
              <span className="font-mono text-xs uppercase tracking-[0.14em] text-white/85">{l.label}</span>
            </li>
          ))}
        </ul>

        <h2
          id="final-title"
          className="mx-auto max-w-[18ch] font-display text-[clamp(2.5rem,1.5rem+4.5vw,5.5rem)] font-semibold leading-[1] tracking-[-0.03em]"
        >
          Ready to know your skin?
        </h2>
        <p className="mx-auto mt-6 max-w-[44ch] text-[clamp(1.125rem,1.05rem+0.4vw,1.3125rem)] leading-[1.5] text-white/90">
          Take a 30-second scan. Get your report, then your routine.
        </p>
        <div className="mt-9 flex flex-col items-center justify-center gap-x-8 gap-y-5 sm:flex-row">
          <Link
            href="/face-analysis"
            data-track="scan_cta_click"
            data-track-location="final_cta"
            className="inline-flex min-h-[60px] items-center justify-center gap-2.5 rounded-full bg-white px-10 text-lg font-semibold text-ink shadow-[0_0_0_8px_rgba(255,255,255,0.14),0_18px_40px_-14px_rgba(0,0,0,0.5)] transition-colors hover:bg-paper-deep focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-[6px] focus-visible:outline-white"
          >
            <span>Start free scan</span>
            <ArrowRight className="h-5 w-5" aria-hidden="true" />
          </Link>
          <a
            href="https://wa.me/918977855998"
            target="_blank"
            rel="noopener noreferrer"
            data-track="whatsapp_click"
            data-track-location="final_cta"
            className="gv-link-inline inline-flex min-h-11 items-center rounded font-medium text-white underline decoration-white/40 underline-offset-[5px] hover:decoration-white focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-[3px] focus-visible:outline-white"
          >
            or chat on WhatsApp
          </a>
        </div>

        <p className="mt-8 font-mono text-[13px] text-white/80">
          Free &middot; Photos stored privately &middot;{" "}
          <a href="tel:+918977855998" className="gv-link-inline rounded text-white underline underline-offset-[3px] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-white">
            +91 89778 55998
          </a>
        </p>
        <p className="mx-auto mt-3 max-w-[52ch] text-[13px] text-white/70">
          About 15 minutes in Vijayawada, depending on distance and stock.
        </p>
      </div>
    </Section>
  );
}
