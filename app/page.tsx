import type { Metadata } from "next";
import { ScanStory } from "@/components/home/scan/ScanStory";
import { FeaturedProducts } from "@/components/home/FeaturedProducts";
import { ShopByConcernSection } from "@/components/home/ShopByConcernSection";
import { PhoneDemo } from "@/components/home/PhoneDemo";
import { DeliverySection } from "@/components/home/DeliverySection";
import { PrivacySection } from "@/components/home/PrivacySection";
import { StorySection, PromisesSection } from "@/components/home/StoryAndPromises";
import { FeedbackSection } from "@/components/home/FeedbackSection";
import { FaqHome, FinalCta } from "@/components/home/FaqAndFinalCta";
import { Section, SectionTitle } from "@/components/home/shared";
import { HomeTracking } from "@/components/home/HomeTracking";
import { getLocationFromIP } from "@/lib/location";

import { JsonLd } from "@/components/seo/JsonLd";
import { buildHomeGraph } from "@/lib/seo/entity-graph";
import { SITE_URL } from "@/lib/site-url";

export const metadata: Metadata = {
  title: "GLOW VAI | Free AI Skin Scan and 15-Min Skincare Delivery",
  description:
    "Scan your face free in 30 seconds, get a plain-language skin report, and shop a matched routine delivered in about 15 minutes in Vijayawada.",
  alternates: {
    canonical: SITE_URL,
  },
  openGraph: {
    type: "website",
    siteName: "GLOW VAI",
    locale: "en_IN",
    title: "GLOW VAI | Free AI Skin Scan and 15-Min Skincare Delivery",
    description:
      "Scan your face free in 30 seconds, get a plain-language skin report, and shop a matched routine delivered in about 15 minutes in Vijayawada.",
    url: SITE_URL,
    images: [
      {
        url: "/opengraph-image",
        width: 1200,
        height: 630,
        alt: "GLOW VAI: skincare that starts with a face scan",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    site: "@glowvai",
    creator: "@glowvai",
    title: "GLOW VAI | Free AI Skin Scan and 15-Min Skincare Delivery",
    description:
      "Scan your face free in 30 seconds, get a plain-language skin report, and shop a matched routine delivered in about 15 minutes in Vijayawada.",
    images: ["/opengraph-image"],
  },
};

export default async function HomePage() {
  const locationData = await getLocationFromIP();
  const homeGraph = buildHomeGraph();

  return (
    <>
      <JsonLd data={homeGraph} />
      <HomeTracking />
      <ScanStory city={locationData.city} />
      <FeaturedProducts />
      <ShopByConcernSection />
      <Section tone="deep" labelledBy="demo-title">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <SectionTitle id="demo-title">Try it on a phone, right here.</SectionTitle>
            <p className="mt-4 max-w-[44ch] text-ink-muted">Scan, routine, payment, delivery. Tap through the four steps. This is a preview, nothing is sent or charged.</p>
          </div>
          <div className="flex justify-center lg:col-span-7">
            <PhoneDemo />
          </div>
        </div>
      </Section>
      <DeliverySection />
      <PrivacySection />
      <StorySection />
      <PromisesSection />
      <FeedbackSection />
      <FaqHome />
      <FinalCta />
    </>
  );
}
