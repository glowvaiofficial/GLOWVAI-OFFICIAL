import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight, Download, Mail, Phone, ExternalLink, Sparkles, Shield, Award } from "lucide-react";
import { SITE_URL } from "@/lib/site-url";
import { Section, focusRing } from "@/components/home/shared";
import { PageHero, ScanBand, SectionHead, textLink } from "@/components/pages/PageKit";
import { pillCta } from "@/components/home/shared";
import { emailFor } from "@/config/emails";
import { getAssetPath } from "@/lib/utils";

const DESC =
  "Official GLOW VAI Press & Media Center. Brand facts, founder biographies, high-resolution media assets, and media contact channels.";

export const metadata: Metadata = {
  title: "Press & Media Center",
  description: DESC,
  alternates: { canonical: `${SITE_URL}/press` },
  openGraph: {
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "GLOW VAI skincare" }],
    title: "Press & Media Center | GLOW VAI",
    description: DESC,
    url: `${SITE_URL}/press`,
  },
};

const pressFacts = [
  { label: "Company", val: "GLOW VAI (Glow Vai Retail)" },
  { label: "Founded", val: "2025 in Vijayawada, AP" },
  { label: "Founding Team", val: "Sardar Musthafa (Founder), Nalla Satvik (Tech Lead), Rehmit (Marketing)" },
  { label: "Core Model", val: "Skin scan app + delivery in about 15 minutes" },
  { label: "Headquarters", val: "Vijayawada, Andhra Pradesh, India" },
  { label: "Delivery area", val: "Vijayawada" },
];

const mediaAssets = [
  {
    title: "Official Brand Logos",
    desc: "Full logo as a transparent PNG. White and icon files are in the brand kit.",
    preview: "/brand/glowvai-logo-full.png",
    isSvg: true,
    fileSize: "PNG (775x206)",
  },
  {
    title: "Face Scan Image",
    desc: "A picture of the camera face scan.",
    preview: "/images/face-analysis/camera_scan.png",
    isSvg: false,
    fileSize: "PNG (1024x1024)",
  },
  {
    title: "Curated Routine Lineup",
    desc: "A studio picture of a skincare routine.",
    preview: "/images/hero/skincare-studio-hero.jpg",
    isSvg: false,
    fileSize: "JPEG (1024x1024)",
  },
  {
    title: "Founder Portrait",
    desc: "Portrait of Nalla Satvik, Co-Founder and Technical Lead.",
    preview: "/images/founders/nalla-satvik.jpg",
    isSvg: false,
    fileSize: "JPEG (1024x1024)",
  },
];

export default function PressPage() {
  const mail = emailFor("press");

  return (
    <div className="bg-paper text-ink">
      <PageHero
        id="press-hero"
        n="01"
        label="Press & Media"
        crumbs={[{ label: "Press" }]}
        title={<>The story of <span className="text-brand">accessible skin science.</span></>}
        intro="GLOW VAI is a skincare platform. We combine a skin scan in our mobile app, a cosmetic skin check, with doorstep delivery in about 15 minutes in Vijayawada."
        actions={
          <>
            <a href={`mailto:${mail}?subject=Media Inquiry: GLOW VAI`} className={pillCta}>
              <Mail className="h-5 w-5" aria-hidden="true" />
              <span>Contact Press Team</span>
            </a>
            <Link href="/press/brand-kit" className={textLink}>
              Download Brand Kit
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </>
        }
        aside={
          <div className="gv-card gv-tilt p-6 sm:p-8">
            <h2 className="mb-4 font-display text-xl font-bold text-ink">Fast Facts</h2>
            <dl className="divide-y divide-ink/10">
              {pressFacts.map((f) => (
                <div key={f.label} className="flex flex-col gap-0.5 py-3 text-sm sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                  <dt className="font-mono text-xs uppercase tracking-wider text-ink-muted">{f.label}</dt>
                  <dd className="font-medium text-ink sm:text-right">{f.val}</dd>
                </div>
              ))}
            </dl>
          </div>
        }
      />

      {/* Brand Story & Mission */}
      <Section tone="deep" pad="tight" labelledBy="story-summary-title">
        <div className="max-w-[760px]">
          <SectionHead n="02" label="Our Narrative" id="story-summary-title" title="Eliminating skincare guesswork for modern India" className="mb-0" />
          <div className="mt-6 space-y-4 text-ink-muted text-lg leading-relaxed">
            <p>
              Shopping for skincare often means guessing in supermarket aisles or relying on confusing influencer sponsorships.
            </p>
            <p>
              GLOW VAI began when three founders in Vijayawada, Visakhapatnam, and Hyderabad asked: <span className="font-medium text-ink">What if choosing skincare on your phone took 30 seconds, and your routine arrived at your door in 15 minutes?</span>
            </p>
            <p>
              GLOW VAI works with partner stores, so your routine can be packed nearby and brought to you.
            </p>
          </div>
        </div>

        <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="gv-card gv-reveal p-6 sm:p-7">
            <span aria-hidden="true" className="mb-5 inline-flex h-12 w-12 items-center justify-center rounded-full bg-white text-brand gv-ring-soft"><Sparkles className="h-5 w-5" /></span>
            <h3 className="font-display font-bold text-xl text-ink">Plain Report</h3>
            <p className="mt-2 text-sm text-ink-muted leading-relaxed">
              The app scan marks visible signs on a photo and gives estimates. It is a cosmetic skin check, not a medical diagnosis.
            </p>
          </div>
          <div className="gv-card gv-reveal p-6 sm:p-7">
            <span aria-hidden="true" className="mb-5 inline-flex h-12 w-12 items-center justify-center rounded-full bg-white text-brand gv-ring-soft"><Shield className="h-5 w-5" /></span>
            <h3 className="font-display font-bold text-xl text-ink">Clear Prices</h3>
            <p className="mt-2 text-sm text-ink-muted leading-relaxed">
              Prices are at MRP or lower, and you see the MRP next to our price.
            </p>
          </div>
          <div className="gv-card gv-reveal p-6 sm:p-7">
            <span aria-hidden="true" className="mb-5 inline-flex h-12 w-12 items-center justify-center rounded-full bg-white text-brand gv-ring-soft"><Award className="h-5 w-5" /></span>
            <h3 className="font-display font-bold text-xl text-ink">About 15 Minutes</h3>
            <p className="mt-2 text-sm text-ink-muted leading-relaxed">
              Orders go out from partner stores in Vijayawada, depending on distance and stock, with live order tracking.
            </p>
          </div>
        </div>
      </Section>

      {/* Brand Assets & Media Kit */}
      <Section pad="md" labelledBy="assets-title">
        <div className="mb-10 flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <SectionHead n="03" label="Media Resources" id="assets-title" title="Downloadable Brand Assets" className="mb-0" />
          <p className="text-sm text-ink-muted max-w-sm">
            High-resolution brand assets permitted for editorial use in print, online, and broadcast coverage.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {mediaAssets.map((asset) => (
            <div key={asset.title} className="gv-card gv-tilt flex flex-col justify-between overflow-hidden">
              <div className="relative aspect-[16/10] border-b border-ink/10 bg-[radial-gradient(circle_at_30%_25%,#ffffff,#DCE5FF_75%)]">
                <Image
                  src={getAssetPath(asset.preview)}
                  alt={asset.title}
                  fill
                  sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 300px"
                  className={asset.isSvg ? "object-contain p-6" : "object-cover"}
                />
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between">
                <div>
                  <h3 className="font-display font-bold text-lg text-ink">{asset.title}</h3>
                  <p className="mt-1 text-xs text-ink-muted leading-relaxed">{asset.desc}</p>
                </div>
                <div className="mt-4 pt-3 border-t border-ink/10 flex items-center justify-between text-xs">
                  <span className="font-mono text-xs text-ink-light">{asset.fileSize}</span>
                  <a
                    href={getAssetPath(asset.preview)}
                    download
                    className={`inline-flex min-h-11 items-center gap-1 rounded font-semibold text-brand hover:underline ${focusRing}`}
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Download</span>
                  </a>
                </div>
              </div>
            </div>
          ))}
        </div>
      </Section>

      {/* Media Contact & Boilerplate */}
      <Section tone="deep" pad="tight" labelledBy="media-contact-title">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 space-y-4">
            <SectionHead n="04" label="Boilerplate" id="media-contact-title" title="Company Boilerplate" className="mb-2" />
            <p className="text-sm text-ink-muted leading-relaxed">
              Journalists may quote the following overview in reporting:
            </p>
            <div className="gv-card p-6 text-base leading-relaxed text-ink">
              &ldquo;GLOW VAI is an Indian quick-commerce skincare brand founded in Vijayawada, Andhra Pradesh. It combines a free skin scan in its mobile app, a cosmetic skin check and not a medical diagnosis, with delivery from partner stores in about 15 minutes in Vijayawada. GLOW VAI is an independent retailer and does not manufacture the products it sells.&rdquo;
            </div>
          </div>

          <div className="gv-card space-y-5 p-6 sm:p-8 lg:col-span-5">
            <h3 className="font-display font-bold text-2xl text-ink">Media Enquiries</h3>
            <p className="text-sm text-ink-muted">
              Write or call us for journalist briefings and founder interviews.
            </p>

            <ul className="space-y-1">
              <li className="flex items-center gap-3 text-sm">
                <Mail className="h-5 w-5 shrink-0 text-brand" aria-hidden="true" />
                <a href={`mailto:${mail}`} className={`inline-flex min-h-11 min-w-0 items-center rounded font-semibold text-ink underline underline-offset-4 [overflow-wrap:anywhere] hover:text-brand ${focusRing}`}>
                  {mail}
                </a>
              </li>
              <li className="flex items-center gap-3 text-sm">
                <Phone className="h-5 w-5 shrink-0 text-brand" aria-hidden="true" />
                <a href="tel:+918977855998" className={`inline-flex min-h-11 min-w-0 items-center rounded font-semibold text-ink underline underline-offset-4 [overflow-wrap:anywhere] hover:text-brand ${focusRing}`}>
                  +91 89778 55998
                </a>
              </li>
            </ul>

            <div className="pt-2">
              <a
                href={`mailto:${mail}?subject=Press Quote Request`}
                className={`${pillCta} w-full`}
              >
                <span>Request Founder Interview</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      </Section>
      <ScanBand id="press-scan" title="See what the scan does." body="Read how the skin scan works in the GlowVai app." secondary={{ href: "/our-story", label: "Read our story" }} />
    </div>
  );
}
