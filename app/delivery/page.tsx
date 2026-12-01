import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CheckCircle2, MessageCircle, Phone } from "lucide-react";
import { SITE_URL } from "@/lib/site-url";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildWebPageSchema } from "@/lib/seo/schema/webpage";
import { DeliverySection } from "@/components/home/DeliverySection";
import { Section, SectionTitle, focusRing } from "@/components/home/shared";
import { Eyebrow, PageHero, Panel, StepCard, pillCta, pillGhost } from "@/components/pages/kit";

const DESCRIPTION =
  "Orders are packed at licensed partner pharmacies in Vijayawada and dispatched by local riders, reaching your doorstep in about 15 minutes in covered areas.";

export const metadata: Metadata = {
  title: "15-Minute Skincare Delivery in Vijayawada",
  description: DESCRIPTION,
  alternates: {
    canonical: `${SITE_URL}/delivery`,
  },
  openGraph: {
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "GLOW VAI skincare" }],
    title: "15-Minute Skincare Delivery in Vijayawada | GLOW VAI",
    description: DESCRIPTION,
    url: `${SITE_URL}/delivery`,
  },
};

const hubs = [
  { name: "Benz Circle & MG Road", pincode: "520010", status: "Active (Avg 12 min)", note: "Central hub servicing Labbipet, Patamata & Siddhartha Nagar" },
  { name: "One Town & Governorpet", pincode: "520001", status: "Active (Avg 14 min)", note: "Historic commerce corridor & bus station periphery" },
  { name: "Kanuru & Penamaluru", pincode: "520007", status: "Active (Avg 15 min)", note: "Educational institution cluster & residential avenues" },
  { name: "Bhavanipuram & Gollapudi", pincode: "520012", status: "Active (Avg 15 min)", note: "West Vijayawada bypass & Krishna river corridor" },
  { name: "Auto Nagar & Enikepadu", pincode: "520008", status: "Active (Avg 14 min)", note: "Commercial and suburban growth zones" },
];

const fulfillmentSteps = [
  {
    step: "01",
    title: "Algorithmic Routing (<30s)",
    desc: "Your order is instantly paired with the nearest partner store holding live verified inventory.",
  },
  {
    step: "02",
    title: "Sealed Hub Picking (<2 min)",
    desc: "Licensed pharmacy staff inspect batch codes and place tamper-evident seals on your routine.",
  },
  {
    step: "03",
    title: "Rider Dispatch (<3 min)",
    desc: "A nearby dedicated courier receives the parcel and navigates via optimized local routes.",
  },
  {
    step: "04",
    title: "Doorstep OTP Handoff (~15 min)",
    desc: "Verify your order on arrival with a secure one-time delivery pass code.",
  },
];

export default function DeliveryPage() {
  const pageSchema = {
    "@context": "https://schema.org",
    ...buildWebPageSchema("/delivery", "About 15-Minute Delivery in Vijayawada | GLOW VAI", DESCRIPTION),
  };

  return (
    <div className="bg-paper text-ink">
      <JsonLd data={pageSchema} />

      <PageHero
        id="delivery-hero"
        eyebrow="Hyperlocal Quick Commerce"
        title={
          <>
            Fresh skincare at your door in <span className="text-brand">about 15 minutes.</span>
          </>
        }
        intro="No waiting 3 to 5 days for long-haul courier trucks. We pack from licensed partner pharmacies right in your Vijayawada neighborhood and send by local rider."
        art={{ src: "/images/home-ai/express_delivery.png", alt: "15-minute rider delivery in Vijayawada" }}
        actions={
          <>
            <a href="#pincode-checker" className={pillCta}>
              <span>Check Your Pincode</span>
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </a>
            <Link href="/shop" className={`gv-link-inline rounded font-medium underline decoration-ink/30 underline-offset-4 hover:decoration-brand ${focusRing}`}>
              Browse in-stock formulas
            </Link>
          </>
        }
      />

      {/* Fulfillment Pipeline */}
      <Section tone="deep" pad="tight" labelledBy="pipeline-title">
        <Eyebrow className="mb-4">Precision Logistics</Eyebrow>
        <SectionTitle id="pipeline-title">How we achieve 15 minutes</SectionTitle>
        <p className="mt-3 max-w-xl text-ink-muted">
          By eliminating central warehouses and utilizing neighbourhood pharmacy dark-nodes, we cut transit times by 98%.
        </p>

        <ol className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {fulfillmentSteps.map((s) => (
            <StepCard key={s.step} n={s.step} title={s.title}>
              {s.desc}
            </StepCard>
          ))}
        </ol>
      </Section>

      {/* Active Hubs in Vijayawada */}
      <Section pad="md" labelledBy="hubs-title">
        <Eyebrow className="mb-4">Coverage Network</Eyebrow>
        <div className="mb-8 max-w-[760px]">
          <SectionTitle id="hubs-title">Active Fulfillment Hubs in Vijayawada</SectionTitle>
          <p className="mt-3 text-ink-muted">
            Orders placed within a 4 km radius of these hubs are serviced with our standard 15-minute speed guarantee.
          </p>
        </div>

        <div className="gv-pg-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-brand/15 bg-[#EEF3FF] text-ink">
                  <th scope="col" className="px-6 py-4 font-mono text-xs font-semibold uppercase tracking-wider">Hub Location</th>
                  <th scope="col" className="px-6 py-4 font-mono text-xs font-semibold uppercase tracking-wider">Pincode</th>
                  <th scope="col" className="px-6 py-4 font-mono text-xs font-semibold uppercase tracking-wider">Live Speed</th>
                  <th scope="col" className="px-6 py-4 font-mono text-xs font-semibold uppercase tracking-wider">Service Zone</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/10 text-sm">
                {hubs.map((hub) => (
                  <tr key={hub.pincode} className="transition-colors hover:bg-[#F7F9FF]">
                    <td className="min-w-[180px] px-6 py-4 font-semibold text-ink">{hub.name}</td>
                    <td className="px-6 py-4 font-mono text-ink-light">{hub.pincode}</td>
                    <td className="min-w-[160px] px-6 py-4 font-mono font-medium text-[#0B5C3B]">{hub.status}</td>
                    <td className="min-w-[240px] px-6 py-4 text-ink-muted">{hub.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Section>

      {/* Embed Interactive Delivery Section / Pincode tool */}
      <div id="pincode-checker">
        <DeliverySection />
      </div>

      {/* Safety & Temperature Guarantee */}
      <Section tone="deep" pad="tight" labelledBy="safety-title">
        <div className="grid grid-cols-1 items-center gap-10 md:grid-cols-2">
          <div className="space-y-4">
            <SectionTitle id="safety-title">Temperature & Freshness Guarantee</SectionTitle>
            <p className="text-[15px] leading-relaxed text-ink-muted">
              Unlike traditional couriers where sensitive skincare serums bake for days inside hot transit containers, our products are stored in climate-controlled partner pharmacies and delivered directly to you in insulated rider pouches.
            </p>
            <ul className="space-y-3 pt-1">
              {[
                "100% genuine batch codes verified with official brand distributors",
                "Tamper-evident seals on every bottle and jar",
                "Rider safety first: during severe storms, delivery timers pause transparently",
              ].map((item) => (
                <li key={item} className="flex items-start gap-3 text-[15px] text-ink">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#0B5C3B]" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
          <Panel className="space-y-4">
            <h3 className="font-display text-xl font-semibold text-ink">Questions about an active delivery?</h3>
            <p className="text-[15px] text-ink-muted">
              Our dispatch coordinator at Benz Circle is available via WhatsApp or phone.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <a href="https://wa.me/918977855998" target="_blank" rel="noopener noreferrer" className={pillCta}>
                <MessageCircle className="h-5 w-5" aria-hidden="true" />
                <span>WhatsApp Support</span>
              </a>
              <a href="tel:+918977855998" className={`${pillGhost} min-h-[52px] px-6`}>
                <Phone className="h-4 w-4" aria-hidden="true" />
                <span>Call Dispatch</span>
              </a>
            </div>
          </Panel>
        </div>
      </Section>
    </div>
  );
}
