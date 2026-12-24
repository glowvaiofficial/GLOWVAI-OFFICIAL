import React from "react";
import type { Metadata } from "next";
import { CheckCircle2, AlertCircle, MessageCircle, Mail } from "lucide-react";
import { Section, SectionTitle, focusRing } from "@/components/home/shared";
import { Eyebrow, PageHero, Panel, StepCard, pillCta, pillGhost } from "@/components/pages/kit";
import { SITE_URL } from "@/lib/site-url";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildWebPageSchema } from "@/lib/seo/schema/webpage";
import { emailFor } from "@/config/emails";
import { JumpNav } from "../help/_ui/JumpNav";

const DESC =
  "GLOW VAI 7-day Skin Satisfaction Guarantee. Easy reverse pickups in Vijayawada, replacement for transit damage, and instant UPI refund processing.";

export const metadata: Metadata = {
  title: "Returns & Refund Policy | 7-Day Skin Guarantee",
  description: DESC,
  alternates: { canonical: `${SITE_URL}/returns` },
  openGraph: {
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "GLOW VAI skincare" }],
    title: "Returns & Refund Policy | 7-Day Skin Guarantee | GLOW VAI",
    description: DESC,
    url: `${SITE_URL}/returns`,
  },
};

const refundTimelines = [
  { method: "UPI (Google Pay, PhonePe, Paytm)", speed: "Instant – 4 Hours", note: "Processed immediately after inspection" },
  { method: "Debit / Credit Cards", speed: "3 – 5 Business Days", note: "Depends on bank clearance cycles" },
  { method: "Net Banking", speed: "2 – 4 Business Days", note: "Direct bank transfer to originating account" },
  { method: "Cash on Delivery (COD)", speed: "Within 24 Hours", note: "Transferred via UPI to customer mobile number" },
];

export default function ReturnsPage() {
  const mail = emailFor("returns");
  const pageSchema = {
    "@context": "https://schema.org",
    ...buildWebPageSchema(
      "/returns",
      "Returns & Refund Policy | GLOW VAI",
      DESC
    ),
  };

  return (
    <div className="bg-paper text-ink">
      <JsonLd data={pageSchema} />

      <PageHero
        id="returns-hero"
        eyebrow="7-Day Skin Satisfaction Guarantee"
        crumbs={[{ label: "Home", href: "/" }, { label: "Returns and refunds" }]}
        title={
          <>
            Skincare that fits, or <span className="text-brand">your money back.</span>
          </>
        }
        intro="We want you to feel complete confidence in your routine. If any formula causes skin irritation, discomfort, or fails to meet expectations, request a free exchange or refund within 7 days of delivery."
        art={{ src: "/images/hero/skincare-studio-hero.jpg", alt: "Serum bottles and cream jars on a marble counter" }}
        actions={
          <>
            <a
              href={`https://wa.me/918977855998?text=${encodeURIComponent("Hello GLOW VAI, I would like to request a return or replacement for my order.")}`}
              target="_blank"
              rel="noopener noreferrer"
              className={pillCta}
            >
              <MessageCircle className="h-5 w-5" aria-hidden="true" />
              <span>Start Return on WhatsApp</span>
            </a>
            <a href={`mailto:${mail}?subject=Return Request`} className={`gv-link-inline rounded font-medium underline decoration-ink/30 underline-offset-4 hover:decoration-brand ${focusRing}`}>
              or email {mail}
            </a>
          </>
        }
      />

      <JumpNav
        items={[
          { id: "steps", title: "How to return" },
          { id: "refunds", title: "Refund times" },
          { id: "eligibility", title: "What qualifies" },
        ]}
      />

      {/* How It Works: 3 Steps */}
      <Section id="steps" tone="deep" pad="tight" labelledBy="process-title">
        <Eyebrow className="mb-4">Simple Process</Eyebrow>
        <SectionTitle id="process-title">How to request a return in 3 steps</SectionTitle>
        <p className="mt-3 max-w-xl text-ink-muted">
          No long phone queues or complicated paperwork. Start a return or exchange with one message.
        </p>

        <ol className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-3">
          <StepCard n="01" title="Message our Support">
            Send a quick message via WhatsApp or email with your registered phone number or Order ID and a 1-line note of what went wrong.
          </StepCard>
          <StepCard n="02" title="Free Doorstep Pickup">
            In covered Vijayawada pincodes, a rider will collect the package directly from your address. For transit damage, we waive return pickup completely!
          </StepCard>
          <StepCard n="03" title="Instant Refund / Swap">
            Choose an immediate replacement bottle, or receive an instant refund straight to your UPI account or card.
          </StepCard>
        </ol>
      </Section>

      {/* Refund Timelines Table */}
      <Section id="refunds" pad="tight" labelledBy="refund-timelines-title">
        <div className="mb-8 max-w-[760px]">
          <Eyebrow className="mb-4">Payment Settlement</Eyebrow>
          <SectionTitle id="refund-timelines-title">Refund Processing Times</SectionTitle>
          <p className="mt-3 text-ink-muted">
            We process approved refunds immediately upon verification without holding your funds.
          </p>
        </div>

        <div className="gv-pg-card overflow-hidden">
          <div className="overflow-x-auto">
            <table role="table" className="hx-stack w-full border-collapse text-left">
              <thead role="rowgroup">
                <tr role="row" className="border-b border-brand/15 bg-[#EEF3FF] text-ink">
                  <th role="columnheader" scope="col" className="px-6 py-4 font-mono text-xs font-semibold uppercase tracking-wider">Payment Mode</th>
                  <th role="columnheader" scope="col" className="px-6 py-4 font-mono text-xs font-semibold uppercase tracking-wider">Turnaround Time</th>
                  <th role="columnheader" scope="col" className="px-6 py-4 font-mono text-xs font-semibold uppercase tracking-wider">Details</th>
                </tr>
              </thead>
              <tbody role="rowgroup" className="divide-y divide-ink/10 text-sm">
                {refundTimelines.map((row) => (
                  <tr key={row.method} role="row" className="transition-colors hover:bg-[#F7F9FF]">
                    <td role="cell" className="min-w-[200px] px-6 py-4 font-semibold text-ink">{row.method}</td>
                    <td role="cell" className="min-w-[170px] px-6 py-4 font-mono font-medium text-brand">{row.speed}</td>
                    <td role="cell" className="min-w-[240px] px-6 py-4 text-ink-muted">{row.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Section>

      {/* Eligibility Checklist */}
      <Section id="eligibility" tone="deep" pad="tight" labelledBy="eligibility-title">
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          <Panel className="space-y-4 lg:col-span-6">
            <SectionTitle id="eligibility-title" className="!text-[1.75rem]">What qualifies for return?</SectionTitle>
            <ul className="space-y-3 pt-2">
              {[
                "Request initiated within 7 calendar days of delivery handoff.",
                "Product bottle is at least 50% remaining (we want you to try it fairly).",
                "Delivered items that arrived leaked, crushed, or defective (automatic instant replacement).",
                "Adverse skin reaction (rash, redness, persistent itchiness) verified with our advisor.",
              ].map((item) => (
                <li key={item} className="flex items-start gap-3 text-[15px] text-ink-muted">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#0B5C3B]" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel className="space-y-4 lg:col-span-6">
            <SectionTitle id="non-returnable-title" className="!text-[1.75rem]">Non-returnable exceptions</SectionTitle>
            <ul className="space-y-3 pt-2">
              {[
                "Empty or fully consumed bottles (greater than 50% used).",
                "Personal hygiene items with broken tamper-evident safety seals (e.g. lip care) unless received defective.",
                "Products purchased from unauthorized third-party resellers outside GLOW VAI.",
              ].map((item) => (
                <li key={item} className="flex items-start gap-3 text-[15px] text-ink-muted">
                  <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#9B1C1C]" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </Panel>
        </div>

        <Panel className="mt-10 flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div>
            <h3 className="font-display text-2xl font-semibold text-ink">Need help with an ongoing return?</h3>
            <p className="mt-1 text-[15px] text-ink-muted">Our customer happiness team in Vijayawada is ready to help with your return.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <a href="https://wa.me/918977855998" target="_blank" rel="noopener noreferrer" className={pillCta}>
              <MessageCircle className="h-5 w-5" aria-hidden="true" />
              <span>WhatsApp Us</span>
            </a>
            <a href={`mailto:${mail}`} className={`${pillGhost} min-h-[52px] px-6`}>
              <Mail className="h-4 w-4" aria-hidden="true" />
              <span>Email Support</span>
            </a>
          </div>
        </Panel>
      </Section>
    </div>
  );
}
