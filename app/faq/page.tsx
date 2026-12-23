import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildFAQSchema } from "@/lib/seo/schema/faq";
import { SITE_URL } from "@/lib/site-url";
import { Section, pillCta, pillGhost } from "@/components/home/shared";
import { PageHero, ScanBand, SectionHead } from "@/components/pages/PageKit";
import { Mail, Phone } from "lucide-react";
import { JumpNav } from "../help/_ui/JumpNav";
import { FaqList, type FaqGroup } from "../help/_ui/FaqList";

export const metadata: Metadata = {
  title: "Frequently Asked Questions & Support",
  description: "Find instant answers regarding GLOW VAI 15-minute quick commerce delivery, the app skin scan, return policies, and product formulations.",
  alternates: {
    canonical: `${SITE_URL}/faq`,
  },
  openGraph: {
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "GLOW VAI skincare" }],
    title: "Frequently Asked Questions & Support | GLOW VAI",
    description: "Instant answers regarding GLOW VAI delivery, the app skin scan, return policies, and product formulations.",
    url: `${SITE_URL}/faq`,
  },
};

const faqList = [
  {
    question: "How does GLOW VAI deliver skincare in 15 minutes?",
    answer: "Orders are packed at partner stores in Vijayawada and sent by rider. The 15-minute time is an estimate for covered areas and depends on distance, traffic and stock.",
  },
  {
    question: "Is the skin scan free and private?",
    answer: "Yes. The skin scan is free and is in the GlowVai app, not on this website. It is analysed on your phone, and nothing leaves it unless you choose to save a scan. Delete your data anytime at glowvai.official@gmail.com.",
  },
  {
    question: "What products are available on GLOW VAI?",
    answer: "We stock skincare routines for breakouts, dullness, dark spots, dehydration and sun protection. See the shop for the full range.",
  },
  {
    question: "What happens if a product arrives damaged?",
    answer: "Contact support by email or WhatsApp within 48 hours of delivery with a photo. We issue a replacement or a full refund. See the returns page for details.",
  },
  {
    question: "What locations do you currently service?",
    answer: "We deliver wherever an open GlowVai store serves your pincode. Check your pincode on the homepage or the delivery page to see if we reach you.",
  },
  {
    question: "How can I join the GLOW VAI partner referral program?",
    answer: "Register on the referral page as an auto driver or campus ambassador. You earn ₹10 for each verified referral, plus a ₹1,000 bonus at 100 verified referrals in a month.",
  },
];


// Grouping only changes the order on screen; faqList (and the structured data built from it) stays as it is.
const faqGroups: FaqGroup[] = [
  { id: "delivery", title: "Delivery", items: [faqList[0], faqList[4]] },
  { id: "scan", title: "Skin scan and your data", items: [faqList[1]] },
  { id: "products", title: "Products and returns", items: [faqList[2], faqList[3]] },
  { id: "partners", title: "Partner programme", items: [faqList[5]] },
];

export default function FAQPage() {
  const faqSchema = {
    "@context": "https://schema.org",
    ...buildFAQSchema(faqList, "/faq"),
  };

  return (
    <div className="bg-paper text-ink">
      <JsonLd data={faqSchema} />

      <PageHero
        id="faq-title"
        n="01"
        label="Support center"
        title="Questions, answered."
        intro="The app skin scan, express delivery and routine recommendations, in plain words."
        crumbs={[{ label: "FAQ" }]}
        actions={
          <>
            <a href="tel:+918977855998" className={`${pillGhost} gap-2`}>
              <Phone className="h-4 w-4" aria-hidden="true" />
              +91 89778 55998
            </a>
            <a href="mailto:glowvai.official@gmail.com" className={`${pillGhost} gap-2`}>
              <Mail className="h-4 w-4" aria-hidden="true" />
              glowvai.official@gmail.com
            </a>
          </>
        }
      />
      <JumpNav items={faqGroups.map(({ id, title }) => ({ id, title }))} />
      <Section pad="tight" labelledBy="faq-list">
        <h2 id="faq-list" className="sr-only">Frequently asked questions</h2>
        <FaqList groups={faqGroups} />
      </Section>

      <Section tone="deep" pad="tight" labelledBy="faq-more">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div>
            <SectionHead n="02" label="More help" id="faq-more" title="Still have a question?" intro="Our team in Andhra Pradesh replies on working days, or use the help center for order and payment questions." className="mb-0" />
          </div>
          <div className="flex flex-col sm:flex-row gap-3 shrink-0">
            <Link href="/help" className={pillGhost}>
              Help center
            </Link>
            <Link href="/contact" className={pillCta}>
              Contact us
            </Link>
          </div>
        </div>
      </Section>
      <ScanBand id="faq-scan" />
    </div>
  );
}
