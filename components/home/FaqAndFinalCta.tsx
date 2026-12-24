import React from "react";
import Link from "next/link";
import { ArrowRight, Plus } from "lucide-react";
import { Section, SectionTitle, focusRing } from "./shared";
import { ScanDial } from "@/components/motion/ScanDial";
import { faqItems } from "@/config/content";
import { APP_CTA_LABEL, GET_APP_HREF } from "@/config/app";

export function FaqHome() {
  return (
    <Section id="faq" labelledBy="faq-title">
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

        <div className="flex flex-col border-t border-ink/10 lg:col-span-8">
          {faqItems.map((item, i) => (
            <details key={item.question} open={i === 0} data-faq-id={`q${i + 1}`} className="group border-b border-ink/10">
              <summary
                className={`flex min-h-14 cursor-pointer list-none items-center justify-between gap-6 rounded-lg py-4 [&::-webkit-details-marker]:hidden ${focusRing}`}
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
                    <Link href="/returns" className={`gv-link-inline rounded font-medium text-brand underline underline-offset-[3px] ${focusRing}`}>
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

// The closing chapter: the ring comes full circle, then the one button.
export function FinalCta() {
  return (
    <Section id="start" tone="ink" labelledBy="final-title" pad="open" bleed className="relative isolate overflow-hidden">
      <ScanDial className="pointer-events-none absolute left-1/2 top-1/2 -z-10 h-[760px] w-[760px] max-w-none -translate-x-1/2 -translate-y-1/2 opacity-80 sm:h-[900px] sm:w-[900px]" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(closest-side,rgba(5,13,46,0.92),rgba(5,13,46,0)_95%)]" />

      <div className="gv-page text-center">
        <h2
          id="final-title"
          className="mx-auto max-w-[18ch] font-display text-[clamp(2.5rem,1.5rem+4.5vw,5.5rem)] font-semibold leading-[1] tracking-[-0.03em]"
        >
          Ready to know your skin?
        </h2>
        <p className="mx-auto mt-6 max-w-[44ch] text-[clamp(1.125rem,1.05rem+0.4vw,1.3125rem)] leading-[1.5] text-white/90">
          The skin scan and the shop are in the GlowVai app. {APP_CTA_LABEL}.
        </p>
        <div className="mt-9 flex flex-col items-center justify-center gap-x-8 gap-y-5 sm:flex-row">
          <Link
            href={GET_APP_HREF}
            data-track="get_app_click"
            data-track-location="final_cta"
            className="inline-flex min-h-[60px] items-center justify-center gap-2.5 rounded-full bg-white px-10 text-lg font-semibold text-ink shadow-[0_0_0_8px_rgba(255,255,255,0.14),0_18px_40px_-14px_rgba(0,0,0,0.5)] transition-colors hover:bg-paper-deep focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-[6px] focus-visible:outline-white"
          >
            <span>Get the app</span>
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
          Free app scan &middot; Analysed on your phone &middot;{" "}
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
