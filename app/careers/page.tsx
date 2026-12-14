import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight, Briefcase, Sparkles, Zap, Heart, CheckCircle2, MapPin, Clock } from "lucide-react";
import { SITE_URL } from "@/lib/site-url";
import { Section, focusRing, pillCta } from "@/components/home/shared";
import { PageHero, ScanBand, SectionHead, textLink } from "@/components/pages/PageKit";
import { emailFor } from "@/config/emails";
import { getAssetPath } from "@/lib/utils";

const DESC =
  "Join GLOW VAI in Andhra Pradesh. We are building the future of algorithmic skin diagnosis and 15-minute skincare delivery.";

export const metadata: Metadata = {
  title: "Careers at GLOW VAI | Join Our Team in Andhra Pradesh",
  description: DESC,
  alternates: { canonical: `${SITE_URL}/careers` },
  openGraph: {
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "GLOW VAI skincare" }],
    title: "Careers at GLOW VAI | Join Our Team in Andhra Pradesh",
    description: DESC,
    url: `${SITE_URL}/careers`,
  },
};

const roles = [
  {
    dept: "Engineering & AI",
    title: "Full-Stack Engineer (Next.js & Cloud)",
    type: "Full-time",
    loc: "Vijayawada / Hybrid",
    summary:
      "Help build our sub-30-second AI diagnostic engine, real-time rider tracking, and ultra-fast storefront.",
    skills: ["TypeScript", "Next.js 16", "Node.js", "Tailwind CSS", "Firebase/PostgreSQL"],
  },
  {
    dept: "Engineering & AI",
    title: "Computer Vision & ML Specialist",
    type: "Full-time / Contract",
    loc: "Vijayawada / Remote",
    summary:
      "Train, prune, and deploy lightweight on-device ONNX face analysis models calibrated for Indian skin tones and diverse lighting.",
    skills: ["Python", "PyTorch/TensorFlow", "ONNX Runtime", "Computer Vision", "WebGL/WebAssembly"],
  },
  {
    dept: "Growth & Marketing",
    title: "Campus & Community Growth Lead",
    type: "Full-time",
    loc: "Vijayawada, AP",
    summary:
      "Scale our campus ambassador network across engineering and degree colleges in Andhra Pradesh, driving authentic word-of-mouth adoption.",
    skills: ["Community Building", "Campus Activations", "Vernacular Telugu/English Campaigns", "Referral Loops"],
  },
  {
    dept: "Operations & Logistics",
    title: "Hyperlocal Dispatch & Dark Store Manager",
    type: "Full-time",
    loc: "Vijayawada, AP",
    summary:
      "Oversee local pharmacy partner inventory, rider dispatch speed, and 15-minute SLA fulfillment across Vijayawada hubs.",
    skills: ["Fleet Operations", "Inventory Audits", "Pharmacy Partner Relations", "Routing SLAs"],
  },
  {
    dept: "Customer Happiness",
    title: "Derm-Trained Skincare Advisor",
    type: "Full-time",
    loc: "Vijayawada, AP",
    summary:
      "Guide users through their skin scan reports, answering active ingredient and routine compatibility queries via WhatsApp in Telugu and English.",
    skills: ["Cosmetic Dermatology Basics", "Bilingual Telugu/English", "Customer Empathy", "Active Ingredients"],
  },
];

const perks = [
  {
    Icon: Zap,
    title: "Zero Bureaucracy",
    body: "Work directly with founders Sardar Musthafa, Nalla Satvik, and Rehmit. Ship ideas directly into production.",
  },
  {
    Icon: Sparkles,
    title: "Real-World Impact",
    body: "Solve authentic consumer pain points by eliminating skincare guesswork for real people in Tier-2 & Tier-3 India.",
  },
  {
    Icon: Heart,
    title: "Competitive Compensation & Equity",
    body: "Market-rate salaries, early team equity allocations, performance bonuses, and annual health coverage.",
  },
  {
    Icon: Briefcase,
    title: "Free Skincare Allowance",
    body: "Monthly product allowances to test and enjoy the exact skincare routines and clean formulas we curate.",
  },
];

export default function CareersPage() {
  const mail = emailFor("careers");

  return (
    <div className="bg-paper text-ink">
      <PageHero
        id="careers-hero"
        n="01"
        label="Join GLOW VAI"
        crumbs={[{ label: "Careers" }]}
        title={<>Build the future of <span className="text-brand">quick-commerce skincare.</span></>}
        intro="We pair 30-second camera skin diagnostics with 15-minute doorstep delivery in Andhra Pradesh. We are a fast-moving, high-conviction team looking for craft-focused builders."
        actions={
          <>
            <a href="#open-roles" className={pillCta}>
              <span>View Open Roles</span>
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </a>
            <Link href="/our-story" className={textLink}>
              Read our founder story
            </Link>
          </>
        }
        aside={
          <div className="relative mx-auto aspect-square w-full max-w-[420px] overflow-hidden rounded-full gv-ring">
            <Image src={getAssetPath("/images/story-ai/lab.png")} alt="GLOW VAI team and skincare research" fill priority sizes="(max-width: 1024px) 80vw, 420px" className="object-cover" />
          </div>
        }
      />

      {/* Why Work With Us */}
      <Section tone="deep" pad="tight" labelledBy="why-title">
        <SectionHead n="02" label="Our Culture" id="why-title" title="Why build at GLOW VAI?" intro="We are building tech from Vijayawada that touches everyday lives across Andhra Pradesh. Here is what you can expect working with us." />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {perks.map((p) => {
            const Icon = p.Icon;
            return (
              <div key={p.title} className="gv-card flex flex-col justify-between p-6">
                <div>
                  <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-full bg-white text-brand gv-ring-soft">
                    <Icon className="w-6 h-6" aria-hidden="true" />
                  </div>
                  <h3 className="font-display font-semibold text-xl text-ink">{p.title}</h3>
                  <p className="mt-2 text-sm text-ink-muted leading-relaxed">{p.body}</p>
                </div>
              </div>
            );
          })}
        </div>
      </Section>

      {/* Open Roles */}
      <Section id="open-roles" pad="md" labelledBy="roles-title">
        <div className="mb-10 flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <SectionHead n="03" label="Current Openings" id="roles-title" title="Open Positions" className="mb-0" />
          <p className="text-sm text-ink-muted max-w-sm">
            Don&apos;t see your exact profile? Send an open pitch to <a href={`mailto:${mail}`} className={`gv-link-inline rounded text-brand underline ${focusRing}`}>{mail}</a>.
          </p>
        </div>

        <div className="space-y-4">
          {roles.map((r) => (
            <div
              key={r.title}
              className="gv-card gv-card-link flex flex-col justify-between gap-6 p-6 lg:flex-row lg:items-center lg:p-8"
            >
              <div className="space-y-2 max-w-[680px]">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-mono text-xs uppercase tracking-wider text-brand font-semibold rounded-full bg-brand/10 px-3 py-1">
                    {r.dept}
                  </span>
                  <span className="flex items-center gap-1 font-mono text-xs text-ink-light">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" /> {r.type}
                  </span>
                  <span className="flex items-center gap-1 font-mono text-xs text-ink-light">
                    <MapPin className="h-3.5 w-3.5" aria-hidden="true" /> {r.loc}
                  </span>
                </div>
                <h3 className="font-display font-semibold text-2xl text-ink">{r.title}</h3>
                <p className="text-sm text-ink-muted leading-relaxed">{r.summary}</p>
                <div className="pt-2 flex flex-wrap gap-1.5">
                  {r.skills.map((s) => (
                    <span key={s} className="rounded-full bg-brand/[0.07] px-3 py-1 text-[13px] font-medium text-ink">
                      {s}
                    </span>
                  ))}
                </div>
              </div>

              <div className="shrink-0">
                <a
                  href={`mailto:${mail}?subject=Application: ${encodeURIComponent(r.title)}`}
                  className={`${pillCta} w-full lg:w-auto`}
                >
                  <span>Apply for Role</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </a>
              </div>
            </div>
          ))}
        </div>
      </Section>

      {/* Application Process */}
      <Section tone="deep" pad="tight" labelledBy="process-title">
        <SectionHead n="04" label="Hiring" id="process-title" title="Our 4-step hiring process" intro="We respect your time. From first application to final decision, our process typically takes less than 7 days." />

        <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {[
            { n: "01", t: "Send CV & Note", d: "Email glowvai.official@gmail.com with your resume and 2 sentences on what you love building." },
            { n: "02", t: "Intro Call (25 min)", d: "A fast conversation with founders to align on mission, role expectations, and mutual fit." },
            { n: "03", t: "Hands-on Challenge", d: "A practical take-home task mirroring real work (no algorithmic puzzle hazing)." },
            { n: "04", t: "Offer & Welcome", d: "Clear compensation offer, equity paperwork, and fast onboarding in Andhra Pradesh." },
          ].map((s) => (
            <div key={s.n} className="gv-card p-6">
              <span aria-hidden="true" className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white font-mono text-xs font-medium text-brand gv-ring-soft">{s.n}</span>
              <h3 className="mt-2 font-display font-semibold text-xl text-ink">{s.t}</h3>
              <p className="mt-2 text-sm text-ink-muted leading-relaxed">{s.d}</p>
            </div>
          ))}
        </div>

        <div className="gv-card mt-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <h3 className="font-display font-semibold text-2xl text-ink">Ready to talk?</h3>
            <p className="text-sm text-ink-muted mt-1">Send your portfolio or CV directly to our founding team.</p>
          </div>
          <a
            href={`mailto:${mail}?subject=General Career Inquiry`}
            className={`${pillCta} w-full md:w-auto`}
          >
            <span>Email glowvai.official@gmail.com</span>
            <ArrowRight className="w-5 h-5" aria-hidden="true" />
          </a>
        </div>
      </Section>
      <ScanBand id="careers-scan" title="Try what we are building." body="Take the free face scan and see the product from the inside before you apply." secondary={{ href: "/our-story", label: "Read our story" }} />
    </div>
  );
}
