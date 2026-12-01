import React from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight, Check } from "lucide-react";
import { Section, SectionTitle, ChapterMark, ArtSlot, pillCta, focusRing } from "./shared";
import { PRIVACY_LEAD, PRIVACY_EMAIL, MEDICAL_NOTE } from "@/config/privacy-copy";
import { scanMarkers, scanPrivacyChecks, sampleScores } from "@/config/home-content";
import { HOME_ART } from "@/config/hero-art";
import { getAssetPath } from "@/lib/utils";

const R = 26;
const C = 2 * Math.PI * R;

// A small score ring: the same thin luminous ring as everywhere else, filled to the example value.
function ScoreRing({ value, label }: { value: number; label: string }) {
  return (
    <div className="relative h-[68px] w-[68px] shrink-0">
      <svg viewBox="0 0 64 64" className="h-full w-full -rotate-90" aria-hidden="true" focusable="false">
        <circle cx="32" cy="32" r={R} fill="none" stroke="rgba(20,71,230,0.12)" strokeWidth="4" />
        <circle
          cx="32"
          cy="32"
          r={R}
          fill="none"
          stroke="#1447E6"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={`${(C * value) / 100} ${C}`}
        />
      </svg>
      <span
        aria-hidden="true"
        className="absolute inset-0 flex items-center justify-center font-display text-lg font-semibold text-ink [font-feature-settings:'tnum']"
      >
        {value}
      </span>
      <span className="sr-only">{`${label} example score ${value} out of 100`}</span>
    </div>
  );
}

// Chapter 02: understand. The scan's four markers as four glowing score rings.
export function WhatScanChecks() {
  return (
    <Section id="what-we-check" labelledBy="checks-title">
      <ChapterMark n="02" label="Understand your skin" />
      <div className="grid grid-cols-1 items-center gap-x-14 gap-y-14 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <div className="relative mx-auto w-full max-w-[420px]">
            <ArtSlot art={HOME_ART.scanLens} sizes="(max-width: 1024px) 80vw, 420px" className="aspect-square w-full rounded-full gv-ring" />
            <p className="absolute -bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-white px-5 py-2 font-display text-[15px] font-semibold text-ink gv-ring-soft">
              <span className="text-brand">30</span> seconds, start to finish
            </p>
          </div>

          <div className="mx-auto mt-10 flex max-w-[420px] items-center gap-4 rounded-[28px] bg-white/90 p-3 pr-5 shadow-card">
            <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-[18px] bg-paper">
              <Image
                src={getAssetPath("/images/products/serum-1.png")}
                alt="Clarity Pop Niacinamide Serum, an amber dropper bottle"
                fill
                sizes="64px"
                className="object-cover"
              />
            </div>
            <p className="text-[15px] leading-snug text-ink-muted">
              <span className="block font-mono text-xs uppercase tracking-[0.12em] text-ink-light">Example match</span>
              <span className="font-display font-semibold text-ink">Clarity Pop Niacinamide Serum</span> for Texture.
            </p>
          </div>
        </div>

        <div className="lg:col-span-7">
          <SectionTitle id="checks-title">Four markers. Thirty seconds.</SectionTitle>
          <p className="mt-4 max-w-[52ch] text-ink-muted">Each marker gets a plain-language score and one clear next step.</p>

          <ul className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {scanMarkers.map((m, i) => {
              const sample = sampleScores[i];
              return (
                <li key={m.title} className="gv-lift flex items-center gap-4 rounded-[28px] bg-white/90 p-4 shadow-card">
                  <ScoreRing value={sample.value} label={m.title} />
                  <div className="min-w-0">
                    <h3 className="font-display text-xl font-semibold leading-tight text-ink">{m.title}</h3>
                    <p className="mt-1 text-[15px] leading-snug text-ink-muted">{m.body}</p>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-[13px] text-ink-light">Example values for illustration.</p>

          <aside aria-label="Privacy" className="mt-8 max-w-[62ch] rounded-[28px] bg-brand/[0.06] p-5 sm:p-6">
            <p className="text-ink">
              {PRIVACY_LEAD}{" "}
              <a href={`mailto:${PRIVACY_EMAIL}`} className={`gv-link-inline rounded underline underline-offset-[3px] ${focusRing}`}>
                {PRIVACY_EMAIL}
              </a>
              .
            </p>
            <ul className="mt-4 flex flex-wrap gap-2">
              {scanPrivacyChecks.map((c) => (
                <li key={c} className="gv-ring-soft inline-flex items-center gap-2 rounded-full bg-white px-3.5 py-1.5 text-[14px] text-ink-muted">
                  <Check className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
                  <span>{c}</span>
                </li>
              ))}
            </ul>
            <Link href="/privacy" className={`mt-3 inline-flex min-h-11 items-center rounded font-medium text-ink underline underline-offset-[3px] ${focusRing}`}>
              Read the privacy policy
            </Link>
          </aside>

          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-4">
            <Link href="/face-analysis" data-track="scan_cta_click" data-track-location="markers_link" className={pillCta}>
              <span>Start the free scan</span>
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </Link>
            <p className="max-w-[34ch] text-sm text-ink-light">{MEDICAL_NOTE}</p>
          </div>
        </div>
      </div>
    </Section>
  );
}
