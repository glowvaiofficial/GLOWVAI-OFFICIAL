import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Smartphone, ShoppingBag } from "lucide-react";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildWebPageSchema } from "@/lib/seo/schema";
import { SITE_URL } from "@/lib/site-url";
import { Section, SectionTitle, RingNode, pillCta, pillGhost, focusRing } from "@/components/home/shared";
import { PageHero } from "@/components/pages/PageKit";
import { APP_CTA_LABEL, PLAY_STORE_URL } from "@/config/app";
import { emailFor } from "@/config/emails";

const TITLE = "Skin Scan in the GlowVai App";
const DESCRIPTION = PLAY_STORE_URL
  ? "The GlowVai skin scan is in our mobile app. What it checks, how it works and your privacy. A cosmetic skin check, not a medical diagnosis."
  : "The GlowVai skin scan is in our mobile app, coming soon on Google Play. A cosmetic skin check, not a medical diagnosis.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: `${SITE_URL}/face-analysis` },
  openGraph: {
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "GLOW VAI skincare" }],
    title: `${TITLE} | GLOW VAI`,
    description: DESCRIPTION,
    url: `${SITE_URL}/face-analysis`,
    siteName: "GLOW VAI",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: `${TITLE} | GLOW VAI`,
    description: DESCRIPTION,
    images: ["/opengraph-image"],
  },
};

const checks = [
  { title: "Pimples and breakouts", body: "Visible pimples, blackheads and whiteheads are marked on your photo." },
  { title: "Other visible marks", body: "Signs such as dark spots, redness or dark circles may be shown as possible, with low confidence." },
  { title: "Skin type", body: "An estimate of your skin type. If the photo is not clear enough, the app says it could not tell." },
  { title: "Skin score", body: "A score labelled as an estimate. It is not a medical score." },
];

const steps = [
  { title: "Read and agree", body: "The app first tells you what happens to your photo. The scan is for people aged 18 or older." },
  { title: "Take one photo", body: "Use the front camera in even light, with your face inside the oval." },
  { title: "See your result", body: "Visible marks, estimates and everyday skin-care guidance." },
];

const privacy = [
  "Your scan is analysed on your phone. It is not sent to any outside AI service.",
  "Your original photo is not stored by default. It is deleted from the phone shortly after the analysis.",
  "Nothing leaves your phone unless you tick the separate, optional box to save a scan and help improve the app.",
  "We do not identify you or match your face to anyone.",
];

/** A label while the app is not public, a real install link once PLAY_STORE_URL is set. */
function AppCta() {
  const body = (
    <>
      <Smartphone className="h-5 w-5" aria-hidden="true" />
      <span>{APP_CTA_LABEL}</span>
    </>
  );
  return PLAY_STORE_URL ? (
    <a href={PLAY_STORE_URL} target="_blank" rel="noopener noreferrer" className={`${pillCta} gap-2`}>
      {body}
    </a>
  ) : (
    <p className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-full border border-dashed border-ink/30 px-7 font-semibold text-ink-muted">
      {body}
    </p>
  );
}

export default function FaceAnalysisPage() {
  const pageSchema = {
    "@context": "https://schema.org",
    "@graph": [buildWebPageSchema("/face-analysis", `${TITLE} | GLOW VAI`, DESCRIPTION)],
  };

  return (
    <div className="bg-paper text-ink">
      <JsonLd data={pageSchema} />

      <PageHero
        id="scan-title"
        n="01"
        label="GlowVai app"
        crumbs={[{ label: "Skin scan" }]}
        title={<>The skin scan is in the <span className="text-brand">GlowVai app.</span></>}
        intro="The website does not scan your face. The app takes one photo and shows the visible signs it finds. A cosmetic skin check, not a medical diagnosis."
        actions={
          <>
            <AppCta />
            <Link href="/shop" className={`${pillGhost} min-h-[52px] gap-2 px-7`}>
              <ShoppingBag className="h-5 w-5" aria-hidden="true" />
              <span>Browse the shop</span>
            </Link>
          </>
        }
      />

      <Section tone="deep" pad="tight" labelledBy="checks-title">
        <SectionTitle id="checks-title">What it checks</SectionTitle>
        <p className="mt-3 max-w-[56ch] text-ink-muted">A visual check of one photo. It can miss things and can mark things that are not there.</p>
        <ul className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {checks.map((c) => (
            <li key={c.title} className="gv-card gv-reveal p-6">
              <h3 className="font-display text-lg font-semibold">{c.title}</h3>
              <p className="mt-2 text-[15px] text-ink-muted">{c.body}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section pad="tight" labelledBy="how-title">
        <SectionTitle id="how-title">How it works</SectionTitle>
        <ol className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-3">
          {steps.map((s, i) => (
            <li key={s.title} className="gv-card gv-reveal p-6">
              <RingNode>{i + 1}</RingNode>
              <h3 className="mt-5 font-display text-xl font-semibold">{s.title}</h3>
              <p className="mt-2 text-[15px] text-ink-muted">{s.body}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section tone="deep" pad="tight" labelledBy="privacy-title">
        <SectionTitle id="privacy-title">Your photo and privacy</SectionTitle>
        <ul className="mt-6 max-w-[68ch] border-t border-ink/15">
          {privacy.map((p) => (
            <li key={p} className="border-b border-ink/15 py-4 text-ink-muted">{p}</li>
          ))}
        </ul>
        <p className="mt-5 max-w-[68ch] text-[15px] text-ink-muted">
          To have saved data removed, write to{" "}
          <a href={`mailto:${emailFor("privacy")}`} className={`gv-link-inline rounded underline underline-offset-[3px] ${focusRing}`}>
            {emailFor("privacy")}
          </a>
          . Read the{" "}
          <Link href="/privacy" className={`gv-link-inline rounded underline underline-offset-[3px] ${focusRing}`}>
            privacy policy
          </Link>
          .
        </p>
      </Section>
    </div>
  );
}
