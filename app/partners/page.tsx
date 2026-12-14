import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Store, Truck, Sparkles, Users, CheckCircle2, ShieldCheck, Mail, Phone, ChevronRight } from "lucide-react";
import { SITE_URL } from "@/lib/site-url";
import { Section, SectionTitle, focusRing } from "@/components/home/shared";
import { Eyebrow, PageHero, pillCta } from "@/components/pages/kit";
import { emailFor } from "@/config/emails";

const DESC =
  "Partner with GLOW VAI as a retail pharmacy store, skincare brand, delivery rider, auto driver or campus ambassador across Andhra Pradesh.";

export const metadata: Metadata = {
  title: "Partner With GLOW VAI | Stores, Brands & Fleets",
  description: DESC,
  alternates: { canonical: `${SITE_URL}/partners` },
  openGraph: {
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "GLOW VAI skincare" }],
    title: "Partner With GLOW VAI | Stores, Brands & Fleets",
    description: DESC,
    url: `${SITE_URL}/partners`,
  },
};

const tracks = [
  {
    id: "stores",
    Icon: Store,
    title: "Partner Stores & Pharmacies",
    tagline: "Turn your store counter into a 15-minute fulfillment dark store",
    summary:
      "Licensed pharmacies and beauty retailers in Vijayawada pack orders in under 2 minutes for our dispatched riders. Earn guaranteed per-order packing fees with zero customer acquisition overhead.",
    benefits: [
      "Guaranteed fulfillment commission per verified order",
      "Real-time order notification via WhatsApp & dedicated dashboard",
      "Immediate stock replenishment & inventory insurance",
      "Same-week direct bank or UPI settlements",
    ],
    requirements: "Valid Drug Licence / Retail GSTIN, smartphone for order alerts, dedicated clean storage shelf.",
    cta: "Join as Partner Store",
    subject: "Partner Store Application - Vijayawada",
  },
  {
    id: "brands",
    Icon: Sparkles,
    title: "Brands & Cosmetic Formulators",
    tagline: "Algorithmic routine matching with 15-minute doorstep dispatch",
    summary:
      "Get your cleansers, serums, and sunscreens matched directly to customers based on their 30-second smartphone skin scan. No shelf-slotting fees or middleman markups.",
    benefits: [
      "Direct recommendation to qualified skin profiles (e.g. Oily/Acne or Barrier-Damaged)",
      "15-minute ultra-fast customer delivery experience in Andhra Pradesh",
      "Transparent customer retention and repeat purchase analytics",
      "Zero hidden listing fees or predatory marketplace penalties",
    ],
    requirements: "CDSCO / AYUSH approval, complete active ingredient transparency, verified batch test records.",
    cta: "Submit Brand Catalogue",
    subject: "Brand Listing & Distribution Proposal",
  },
  {
    id: "riders",
    Icon: Truck,
    title: "Delivery Fleet Network",
    tagline: "Fast 2–5 km radius deliveries with transparent payouts",
    summary:
      "Deliver skincare packages from neighbourhood pharmacy hubs to customer doorsteps in Vijayawada. Flexible morning or evening shifts with weekly payouts.",
    benefits: [
      "Transparent per-delivery rates + weekly milestone bonus incentives",
      "Short 2 to 5 km delivery radii centered around Vijayawada hubs",
      "Lightweight packages (skincare bottles & tubes, no heavy groceries)",
      "Daily fuel support & rider transit insurance",
    ],
    requirements: "Two-wheeler with valid registration, driving licence, and Android/iOS smartphone.",
    cta: "Sign Up to Deliver",
    subject: "Rider Fleet Registration - Vijayawada",
  },
  {
    id: "ambassadors",
    Icon: Users,
    title: "Campus Ambassadors & Auto Rickshaws",
    tagline: "Earn ₹10 per verified skin scan + ₹1,000 monthly bonus",
    summary:
      "Auto drivers mount QR seatback posters so passengers check their skin during commutes. College students share their personal QR scan code across campus networks.",
    benefits: [
      "₹10 paid instantly via UPI (GPay / PhonePe) per verified completed scan",
      "₹1,000 extra cash bonus on reaching 100 scans in a month",
      "Free laminated QR seatback posters & lanyard badges provided",
      "Zero product selling or inventory handling required",
    ],
    requirements: "Active auto-rickshaw permit in Vijayawada or valid college student ID card.",
    cta: "Join Referral Program",
    link: "/referral",
  },
];

export default function PartnersPage() {
  const mail = emailFor("partners");

  return (
    <div className="bg-paper text-ink">
      <PageHero
        id="partners-hero"
        eyebrow="Partner Ecosystem"
        title={
          <>
            Grow with <span className="text-brand">GLOW VAI.</span>
          </>
        }
        intro="Whether you operate a licensed pharmacy in Vijayawada, manufacture clinical skincare formulas, or drive in our delivery network, we offer transparent, profitable partnership models."
        art={{ src: "/images/home-ai/vendor_store.png", alt: "GLOW VAI partner store counter" }}
        actions={
          <>
            <a href="#partner-tracks" className={pillCta}>
              <span>Explore Partnership Tracks</span>
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </a>
            <Link href="/referral" className={`gv-link-inline rounded font-medium underline decoration-ink/30 underline-offset-4 hover:decoration-brand ${focusRing}`}>
              Auto Driver & Campus Referral Portal
            </Link>
          </>
        }
      />

      {/* 4 Partnership Tracks */}
      <Section id="partner-tracks" tone="deep" pad="md" labelledBy="tracks-title">
        <div className="max-w-[720px] mb-12">
          <Eyebrow className="mb-4">How to collaborate</Eyebrow>
          <SectionTitle id="tracks-title">Choose your partnership path</SectionTitle>
          <p className="mt-4 text-ink-muted text-lg">
            Every partnership track is designed with clear incentives, fast onboarding, and prompt weekly payouts.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {tracks.map((track) => {
            const Icon = track.Icon;
            return (
              <div
                key={track.id}
                className="gv-pg-card gv-lift p-6 sm:p-8 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center gap-3 mb-4">
                    <div className="gv-ring-soft flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white text-brand">
                      <Icon className="w-6 h-6" aria-hidden="true" />
                    </div>
                    <div>
                      <h3 className="font-display font-semibold text-2xl text-ink leading-tight">{track.title}</h3>
                      <p className="font-mono text-xs uppercase tracking-wider text-ink-light mt-0.5">{track.tagline}</p>
                    </div>
                  </div>

                  <p className="text-sm text-ink-muted leading-relaxed mt-4">{track.summary}</p>

                  <div className="mt-6 border-t border-ink/10 pt-4">
                    <h4 className="font-mono text-xs uppercase tracking-wider text-brand font-semibold mb-3">Key Benefits</h4>
                    <ul className="space-y-2">
                      {track.benefits.map((b) => (
                        <li key={b} className="flex items-start gap-2 text-sm text-ink-muted">
                          <CheckCircle2 className="w-4 h-4 text-[#0B5C3B] shrink-0 mt-0.5" />
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-5 p-4 rounded-[18px] bg-[#EEF3FF] text-xs text-ink-muted">
                    <span className="font-semibold text-ink">Requirement: </span>
                    {track.requirements}
                  </div>
                </div>

                <div className="mt-8 pt-4 border-t border-ink/10">
                  {track.link ? (
                    <Link
                      href={track.link}
                      className={`${pillCta} w-full`}
                    >
                      <span>{track.cta}</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </Link>
                  ) : (
                    <a
                      href={`mailto:${mail}?subject=${encodeURIComponent(track.subject || track.title)}`}
                      className={`${pillCta} w-full`}
                    >
                      <span>{track.cta}</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Section>

      {/* Direct Contact & Support */}
      <Section pad="md" labelledBy="partner-inquiry-title">
        <div className="gv-pg-card gv-ring-soft p-8 sm:p-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-8 space-y-3">
            <h2 id="partner-inquiry-title" className="font-display font-semibold text-3xl text-ink">
              Speak directly with our partnership leads
            </h2>
            <p className="text-ink-muted text-base max-w-xl">
              We review commercial proposals, store location feasibility, and brand catalogues within 24 working hours.
            </p>
            <div className="pt-2 flex flex-wrap gap-6 text-sm text-ink-muted">
              <span className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-brand" /> {mail}
              </span>
              <span className="flex items-center gap-2">
                <Phone className="w-4 h-4 text-brand" /> +91 89778 55998
              </span>
            </div>
          </div>
          <div className="lg:col-span-4 flex flex-col gap-3">
            <a
              href={`mailto:${mail}?subject=Partnership Proposal`}
              className={pillCta}
            >
              <span>Email glowvai.official@gmail.com</span>
              <ArrowRight className="w-5 h-5" aria-hidden="true" />
            </a>
          </div>
        </div>
      </Section>
    </div>
  );
}
