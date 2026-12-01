import type { Metadata } from "next";
import { HomeHero } from "@/components/home/HomeHero";
import { HowItWorks } from "@/components/home/HowItWorks";
import { DescentSection } from "@/components/home/descent/DescentSection";
import { PhoneDemo } from "@/components/home/PhoneDemo";
import { PendulumSection } from "@/components/home/pendulum/PendulumSection";
import { TaglineReveal } from "@/components/home/TaglineReveal";
import { Section, ChapterMark } from "@/components/home/shared";
import { WhatScanChecks } from "@/components/home/WhatScanChecks";
import { ShopByConcernSection } from "@/components/home/ShopByConcernSection";
import { FeaturedProducts } from "@/components/home/FeaturedProducts";
import { Prism } from "@/components/home/prism/Prism";
import { Aether } from "@/components/home/aether/Aether";
import { DeliverySection } from "@/components/home/DeliverySection";
import { StorySection, PromisesSection } from "@/components/home/StoryAndPromises";
import { FeedbackSection } from "@/components/home/FeedbackSection";
import { FaqHome, FinalCta } from "@/components/home/FaqAndFinalCta";
import { NovaSection } from "@/components/home/nova/NovaSection";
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
      <HomeHero city={locationData.city} />
      <PendulumSection />
      <Section tone="paper" pad="tight" labelledBy="demo-title">
        <ChapterMark n="01" label="Scan your face" />
        <h2 id="demo-title" className="sr-only">See the scan flow</h2>
        <div className="flex justify-center">
          <PhoneDemo />
        </div>
      </Section>
      <HowItWorks />
      <DescentSection />
      <TaglineReveal />
      <WhatScanChecks />
      <ShopByConcernSection />
      <FeaturedProducts />
      <Prism />
      <Aether />
      <DeliverySection />
      <StorySection />
      <PromisesSection />
      <FeedbackSection />
      <FaqHome />
      <NovaSection />
      <FinalCta />
    </>
  );
}
