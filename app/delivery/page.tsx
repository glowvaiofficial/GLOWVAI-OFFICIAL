import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, MessageCircle, Phone } from "lucide-react";
import { SITE_URL } from "@/lib/site-url";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildWebPageSchema } from "@/lib/seo/schema/webpage";
import { GET_APP_HREF } from "@/config/app";
import { DeliverySection } from "@/components/home/DeliverySection";
import { Section, SectionTitle, focusRing } from "@/components/home/shared";
import { Eyebrow, PageHero, Panel, StepCard, pillCta, pillGhost } from "@/components/pages/kit";
import { JumpNav } from "../help/_ui/JumpNav";

const DESCRIPTION =
  "Orders are packed at partner stores in Vijayawada and dispatched by local riders, reaching your doorstep in about 15 minutes in covered areas.";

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

const fulfillmentSteps = [
  { step: "01", title: "You order", desc: "Order from the shop, or message us on WhatsApp." },
  { step: "02", title: "A partner store packs it", desc: "Orders are packed at partner stores in Vijayawada." },
  { step: "03", title: "A rider brings it", desc: "The estimate depends on distance, traffic and stock." },
  { step: "04", title: "Delivery code at the door", desc: "You see your delivery code on your order page and share it with the rider on arrival." },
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
        crumbs={[{ label: "Home", href: "/" }, { label: "Delivery" }]}
        title={
          <>
            Fresh skincare at your door in <span className="text-brand">about 15 minutes.</span>
          </>
        }
        intro="Orders are packed at partner stores in Vijayawada and sent by rider. The 15-minute time is an estimate for covered areas and depends on distance, traffic and stock."
        art={{ src: "/images/home/how-3-delivery.webp", alt: "A rider handing an order to a customer at the door" }}
        actions={
          <>
            <a href="#pincode-checker" className={pillCta}>
              <span>Check Your Pincode</span>
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </a>
            <Link href={GET_APP_HREF} className={`gv-link-inline rounded font-medium underline decoration-ink/30 underline-offset-4 hover:decoration-brand ${focusRing}`}>
              Shop in the app
            </Link>
          </>
        }
      />

      <JumpNav
        items={[
          { id: "how", title: "How delivery works" },
          { id: "pincode-checker", title: "Check your pincode" },
        ]}
      />

      {/* Fulfillment Pipeline */}
      <Section id="how" tone="deep" pad="tight" labelledBy="pipeline-title">
        <Eyebrow className="mb-4">From order to door</Eyebrow>
        <SectionTitle id="pipeline-title">How delivery works</SectionTitle>
        <ol className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {fulfillmentSteps.map((s) => (
            <StepCard key={s.step} n={s.step} title={s.title}>
              {s.desc}
            </StepCard>
          ))}
        </ol>
      </Section>

      {/* Embed Interactive Delivery Section / Pincode tool */}
      <div id="pincode-checker">
        <DeliverySection />
      </div>

      {/* Help with a delivery */}
      <Section tone="deep" pad="tight" labelledBy="safety-title">
        <div className="max-w-[640px]">
          <Panel className="space-y-4">
            <h2 id="safety-title" className="font-display text-2xl font-semibold text-ink">Questions about an active delivery?</h2>
            <p className="text-[15px] text-ink-muted">
              Reach us on WhatsApp or by phone with your order number.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <a href="https://wa.me/918977855998" target="_blank" rel="noopener noreferrer" className={pillCta}>
                <MessageCircle className="h-5 w-5" aria-hidden="true" />
                <span>WhatsApp Support</span>
              </a>
              <a href="tel:+918977855998" className={`${pillGhost} min-h-[52px] px-6`}>
                <Phone className="h-4 w-4" aria-hidden="true" />
                <span>Call us</span>
              </a>
            </div>
          </Panel>
        </div>
      </Section>
    </div>
  );
}
