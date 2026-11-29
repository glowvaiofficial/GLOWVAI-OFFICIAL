import React from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight } from "lucide-react";
import { ButtonLink } from "@/components/ui/Button";
import { Section, Eyebrow, SectionTitle } from "./shared";
import { MEDICAL_NOTE } from "@/config/privacy-copy";
import { howSteps, scanTips } from "@/config/home-content";
import { getAssetPath } from "@/lib/utils";

const stepImages = [
  {
    image: "/images/home/how-1-scan.webp",
    alt: "A woman in blue holding her phone at eye level near a window to scan her face in daylight",
  },
  {
    image: "/images/home/how-2-score.webp",
    alt: "Close-up of glowing skin with a soft mint measurement grid showing where the scan looks",
  },
  {
    image: "/images/home/how-3-delivery.webp",
    alt: "A delivery rider in a blue jacket handing a blue gift box to a smiling customer at her doorway in the evening",
  },
];

export function HowItWorks() {
  return (
    <Section id="how-it-works" tone="deep" labelledBy="how-title">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-x-12 gap-y-6 mb-10 lg:mb-14">
        <div className="lg:col-span-7 space-y-5">
          <Eyebrow>Free face scan &middot; 0:00 to 15:00</Eyebrow>
          <SectionTitle id="how-title">No quiz. Just a selfie and 30 seconds.</SectionTitle>
        </div>
        <p className="lg:col-span-5 lg:self-end text-[clamp(1.125rem,1.05rem+0.4vw,1.3125rem)] leading-[1.5] text-ink-muted">
          We look at hydration, texture, tone and clarity, then show you what your skin is asking for.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 md:items-start gap-6 lg:gap-9">
        {howSteps.map((step, idx) => {
          const img = stepImages[idx];
          return (
            <div
              key={step.title}
              className={`bg-white/90 ring-1 ring-ink/[0.06] rounded-[28px] overflow-hidden flex flex-col group transition-all duration-300 hover:-translate-y-1 shadow-card hover:shadow-card-hover ${["", "md:mt-10", "md:mt-20"][idx] ?? ""}`}
            >
              <div className="relative aspect-[16/10] w-full bg-paper overflow-hidden border-b border-ink/10">
                <Image
                  src={getAssetPath(img.image)}
                  alt={img.alt}
                  fill
                  sizes="(max-width: 768px) 100vw, 380px"
                  className="object-cover group-hover:scale-[1.02] transition-transform duration-300"
                />
                <span className="absolute top-3 left-3 bg-white/95 backdrop-blur-xs text-brand font-mono font-semibold text-xs px-2.5 py-1 rounded-[6px] shadow-2xs">
                  {step.stamp}
                </span>
              </div>
              <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between">
                <div>
                  <span className="font-mono text-xs uppercase tracking-[0.12em] text-ink-light">Step 0{idx + 1}</span>
                  <h3 className="mt-1 font-display font-semibold text-2xl text-ink leading-tight">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-ink-muted text-[15px] leading-relaxed">
                    {step.body}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-10 flex flex-col sm:flex-row sm:items-center gap-x-8 gap-y-4">
        <ButtonLink href="/face-analysis" data-track="scan_cta_click" data-track-location="how_it_works" variant="primary" size="lg" className="w-full sm:w-auto">
            <span>Start free scan</span>
            <ArrowRight className="w-5 h-5" aria-hidden="true" />
          </ButtonLink>
        <a
          href="#what-we-check"
          className="gv-link-inline font-medium text-ink underline underline-offset-[5px] decoration-ink/30 hover:decoration-ink rounded focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          How the scan works
        </a>
      </div>

      <p className="mt-6 text-sm text-ink-light max-w-[62ch]">
        Before you scan:{" "}
        {scanTips.map((t, i) => (
          <span key={t.label}>
            {t.label}
            {i < scanTips.length - 1 ? " · " : "."}
          </span>
        ))}{" "}
        {MEDICAL_NOTE} Lighting and camera quality affect results.
      </p>
    </Section>
  );
}
