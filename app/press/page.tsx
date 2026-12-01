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
  { label: "Founding Team", val: "Sardar Musthafa (CEO), Nalla Satvik (Tech Lead), Rehmit (Marketing)" },
  { label: "Core Model", val: "30-second AI face scan + 15-min delivery" },
  { label: "Headquarters", val: "Vijayawada, Andhra Pradesh, India" },
  { label: "Coverage", val: "Tier-2 & Tier-3 urban centres in South India" },
];

const mediaAssets = [
  {
    title: "Official Brand Logos",
    desc: "Wordmark, full logo and app icon as transparent PNG (blue and white variants).",
    preview: "/brand/glowvai-logo-full.png",
    isSvg: true,
    fileSize: "PNG, blue and white",
  },
  {
    title: "AI Face Scan Mockups",
    desc: "Clean captures of our 4-marker camera analysis and routine recommendations interface.",
    preview: "/images/face-analysis/camera_scan.png",
    isSvg: false,
    fileSize: "High-Res PNG (1200x800)",
  },
  {
    title: "Curated Routine Lineup",
    desc: "Studio packshots of our cleanser, active serum, daily moisturiser, and SPF 50 sunscreen.",
    preview: "/images/hero/skincare-studio-hero.jpg",
    isSvg: false,
    fileSize: "Full Resolution JPEG",
  },
  {
    title: "Founding Team Headshots",
    desc: "Official editorial portraits of Sardar Musthafa, Nalla Satvik, and Rehmit.",
    preview: "/images/founders/nalla-satvik.jpg",
    isSvg: false,
    fileSize: "Print-ready portraits",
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
        intro="GLOW VAI is the AI skincare platform redefining routine discovery. We combine on-device smartphone diagnostic intelligence with hyperlocal 15-minute doorstep delivery."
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
          <div className="gv-card p-6 sm:p-8">
            <h2 className="mb-4 font-display text-xl font-semibold text-ink">Fast Facts</h2>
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
              For decades, shopping for skincare meant guessing in supermarket aisles or relying on confusing influencer sponsorships. Millions of Indian consumers waste money on harsh, mismatched formulas that trigger breakouts or barrier damage.
            </p>
            <p>
              GLOW VAI began when three founders in Vijayawada, Visakhapatnam, and Hyderabad asked: <span className="font-medium text-ink">What if your smartphone camera could analyze your skin barrier in 30 seconds, and your customized routine arrived at your door in 15 minutes?</span>
            </p>
            <p>
              By partnering with licensed neighbourhood pharmacies and building proprietary computer-vision models calibrated for South Asian climates and skin tones, GLOW VAI is democratizing personalized dermatology routines across Tier-2 and Tier-3 urban centres.
            </p>
          </div>
        </div>

        <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="gv-card p-6 sm:p-7">
            <span aria-hidden="true" className="mb-5 inline-flex h-12 w-12 items-center justify-center rounded-full bg-white text-brand gv-ring-soft"><Sparkles className="h-5 w-5" /></span>
            <h3 className="font-display font-semibold text-xl text-ink">Zero Guesswork</h3>
            <p className="mt-2 text-sm text-ink-muted leading-relaxed">
              4-marker diagnostics score Hydration, Texture, Tone, and Barrier Clarity without medical quiz fatigue.
            </p>
          </div>
          <div className="gv-card p-6 sm:p-7">
            <span aria-hidden="true" className="mb-5 inline-flex h-12 w-12 items-center justify-center rounded-full bg-white text-brand gv-ring-soft"><Shield className="h-5 w-5" /></span>
            <h3 className="font-display font-semibold text-xl text-ink">Clean Actives</h3>
            <p className="mt-2 text-sm text-ink-muted leading-relaxed">
              Every formula discloses full active percentages (Niacinamide 10%, Centella, Ceramide NP) without marketing hype.
            </p>
          </div>
          <div className="gv-card p-6 sm:p-7">
            <span aria-hidden="true" className="mb-5 inline-flex h-12 w-12 items-center justify-center rounded-full bg-white text-brand gv-ring-soft"><Award className="h-5 w-5" /></span>
            <h3 className="font-display font-semibold text-xl text-ink">15-Minute Fleet</h3>
            <p className="mt-2 text-sm text-ink-muted leading-relaxed">
              Dispatched directly from licensed partner pharmacies in Vijayawada with real-time route verification.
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
            <div key={asset.title} className="gv-card flex flex-col justify-between overflow-hidden">
              <div className="relative aspect-[16/10] border-b border-ink/10 bg-[radial-gradient(circle_at_30%_25%,#ffffff,#DCE5FF_75%)]">
                <Image
                  src={getAssetPath(asset.preview)}
                  alt={asset.title}
                  fill
                  sizes="320px"
                  className={asset.isSvg ? "object-contain p-6" : "object-cover"}
                />
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between">
                <div>
                  <h3 className="font-display font-semibold text-lg text-ink">{asset.title}</h3>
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
              &ldquo;GLOW VAI is an Indian quick-commerce skincare brand founded in Vijayawada, Andhra Pradesh. The company combines an on-device 30-second camera skin diagnostic engine with a 15-minute hyperlocal delivery model powered by licensed pharmacy dark stores. GLOW VAI provides everyday consumers with dermatologically calibrated, transparent skincare routines free of cosmetic guesswork.&rdquo;
            </div>
          </div>

          <div className="gv-card space-y-5 p-6 sm:p-8 lg:col-span-5">
            <h3 className="font-display font-semibold text-2xl text-ink">Media Enquiries</h3>
            <p className="text-sm text-ink-muted">
              We provide journalist briefings, founder interviews, product sample kits, and regional commerce insights with same-day turnaround.
            </p>

            <ul className="space-y-3 pt-2">
              <li className="flex items-center gap-3 text-sm">
                <Mail className="h-5 w-5 shrink-0 text-brand" aria-hidden="true" />
                <a href={`mailto:${mail}`} className="font-semibold text-ink hover:text-brand underline underline-offset-4">
                  {mail}
                </a>
              </li>
              <li className="flex items-center gap-3 text-sm">
                <Phone className="h-5 w-5 shrink-0 text-brand" aria-hidden="true" />
                <a href="tel:+918977855998" className="font-semibold text-ink hover:text-brand underline underline-offset-4">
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
      <ScanBand id="press-scan" title="See what the scan does." body="Journalists are welcome to try the free face scan before writing about it." secondary={{ href: "/our-story", label: "Read our story" }} />
    </div>
  );
}
