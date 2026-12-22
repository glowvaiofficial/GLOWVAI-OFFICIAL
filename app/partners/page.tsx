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
    tagline: "Pack GLOW VAI orders from your store counter",
    summary:
      "Pharmacies and beauty retailers in Vijayawada pack orders for our riders to collect.",
    benefits: [
      "Order alerts in the GlowVai Vendor app",
      "Manage your stock from the same app",
      "See your earnings for delivered orders",
    ],
    requirements: "Valid Drug Licence / Retail GSTIN, smartphone for order alerts, dedicated clean storage shelf.",
    cta: "Join as Partner Store",
    subject: "Partner Store Application - Vijayawada",
  },
  {
    id: "brands",
    Icon: Sparkles,
    title: "Brands & Cosmetic Formulators",
    tagline: "Shop listing with doorstep delivery",
    summary:
      "Get your cleansers, serums, and sunscreens listed in the GLOW VAI shop.",
    benefits: [
      "Your products listed with ingredients, size and price",
      "Doorstep delivery in about 15 minutes in Vijayawada",
    ],
    requirements: "CDSCO / AYUSH approval, complete active ingredient transparency, verified batch test records.",
    cta: "Submit Brand Catalogue",
    subject: "Brand Listing & Distribution Proposal",
  },
  {
    id: "riders",
    Icon: Truck,
    title: "Delivery Fleet Network",
    tagline: "Neighbourhood deliveries in Vijayawada",
    summary:
      "Deliver skincare packages from partner stores to customer doorsteps in Vijayawada.",
    benefits: [
      "A rate for each delivery you complete",
      "Routes from partner stores to nearby homes",
      "Lightweight packages (skincare bottles & tubes, no heavy groceries)",
    ],
    requirements: "Two-wheeler with valid registration, driving licence, and Android/iOS smartphone.",
    cta: "Sign Up to Deliver",
    subject: "Rider Fleet Registration - Vijayawada",
  },
  {
    id: "ambassadors",
    Icon: Users,
    title: "Campus Ambassadors & Auto Rickshaws",
    tagline: "Earn ₹10 per verified app skin scan + ₹1,000 monthly bonus",
    summary:
      "Auto drivers mount QR seatback posters so passengers can find out about GLOW VAI during commutes. College students share their personal QR scan code across campus networks.",
    benefits: [
      "₹10 paid by UPI (GPay / PhonePe) per verified completed scan in the GlowVai app",
      "₹1,000 extra cash bonus on reaching 100 scans in a month",
      "Your own QR code and WhatsApp link to share",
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
        intro="Whether you run a pharmacy or beauty store in Vijayawada, make skincare products, or want to deliver with us, there is a way to work together."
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
            Each path says what you get and what you need to join.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {tracks.map((track) => {
            const Icon = track.Icon;
            return (
              <div
                key={track.id}
                className="gv-pg-card gv-tilt gv-reveal p-6 sm:p-8 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center gap-3 mb-4">
                    <div className="gv-ring-soft flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white text-brand">
                      <Icon className="w-6 h-6" aria-hidden="true" />
                    </div>
                    <div>
                      <h3 className="font-display font-bold text-2xl text-ink leading-tight">{track.title}</h3>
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
        <div className="gv-pg-card gv-ring-soft gv-reveal p-8 sm:p-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-8 space-y-3">
            <h2 id="partner-inquiry-title" className="font-display font-bold text-3xl text-ink">
              Speak directly with our partnership leads
            </h2>
            <p className="text-ink-muted text-base max-w-xl">
              Send us your proposal, store details or brand catalogue.
            </p>
            <div className="pt-2 flex flex-wrap gap-6 text-sm text-ink-muted">
              <a href={`mailto:${mail}`} className={`flex min-h-11 min-w-0 items-center gap-2 break-all rounded hover:text-brand ${focusRing}`}>
                <Mail className="w-4 h-4 shrink-0 text-brand" aria-hidden="true" /> {mail}
              </a>
              <a href="tel:+918977855998" className={`flex min-h-11 items-center gap-2 rounded hover:text-brand ${focusRing}`}>
                <Phone className="w-4 h-4 shrink-0 text-brand" aria-hidden="true" /> +91 89778 55998
              </a>
            </div>
          </div>
          <div className="lg:col-span-4 flex flex-col gap-3">
            <a
              href={`mailto:${mail}?subject=Partnership Proposal`}
              className={pillCta}
            >
              <span>Email our team</span>
              <ArrowRight className="w-5 h-5" aria-hidden="true" />
            </a>
          </div>
        </div>
      </Section>
    </div>
  );
}
