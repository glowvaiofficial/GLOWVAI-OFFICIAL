import React from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { Section, SectionTitle, focusRing } from "./shared";
import { PRIVACY_LEAD, PRIVACY_EMAIL } from "@/config/privacy-copy";
import { scanPrivacyChecks } from "@/config/home-content";
import { ScanDial } from "@/components/motion/ScanDial";

/** What happens to the face photo, in the words the site already uses (config/privacy-copy.ts). */
export function PrivacySection() {
  return (
    <Section id="privacy" tone="deep" labelledBy="privacy-home-title">
      <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
        <div className="relative mx-auto aspect-square w-full max-w-[280px] lg:col-span-4 lg:max-w-[360px]">
          <ScanDial tone="light" className="h-full w-full" />
        </div>
        <div className="lg:col-span-8">
          <SectionTitle id="privacy-home-title">Your photo stays private.</SectionTitle>
          <p className="mt-5 max-w-[56ch] text-ink-muted">
            {PRIVACY_LEAD}{" "}
            <a href={`mailto:${PRIVACY_EMAIL}`} className={`gv-link-inline rounded underline underline-offset-[3px] ${focusRing}`}>
              {PRIVACY_EMAIL}
            </a>
            .
          </p>
          <ul className="mt-6 flex flex-col gap-3">
            {scanPrivacyChecks.map((c) => (
              <li key={c} className="gv-reveal flex items-center gap-3 border-t border-ink/10 pt-3 text-ink">
                <Check className="h-5 w-5 shrink-0 text-brand" aria-hidden="true" />
                {c}
              </li>
            ))}
          </ul>
          <Link href="/privacy" className={`mt-4 inline-flex min-h-11 items-center rounded font-medium text-ink underline underline-offset-[5px] ${focusRing}`}>
            Read the privacy policy
          </Link>
        </div>
      </div>
    </Section>
  );
}
