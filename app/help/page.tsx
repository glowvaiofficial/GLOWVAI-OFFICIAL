import type { Metadata } from "next";
import Link from "next/link";
import { SITE_URL } from "@/lib/site-url";
import { Section } from "@/components/home/shared";
import { PageHero, ScanBand } from "@/components/pages/PageKit";
import { siteConfig, whatsappHref } from "@/config/site";
import { JumpNav } from "./_ui/JumpNav";
import { TopicFinder, type TopicGroup } from "./_ui/TopicFinder";

const DESC = "Help for Glowvai orders, delivery, returns, privacy and complaints, with the right email for each team.";

export const metadata: Metadata = {
  title: "Help Center",
  description: DESC,
  alternates: { canonical: `${SITE_URL}/help` },
  openGraph: {
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "Glowvai skincare" }], title: "Help Center | Glowvai", description: DESC, url: `${SITE_URL}/help` },
};

const groups: TopicGroup[] = [
  {
    title: "Orders and delivery",
    topics: [
      { title: "Orders and cancellations", href: "/help/orders", body: "Place, change or cancel an order." },
      { title: "Payments", href: "/help/payments", body: "How you pay and what to do if something goes wrong." },
      { title: "Delivery", href: "/delivery", body: "How the 30-minute estimate works and what can slow it." },
      { title: "Returns and refunds", href: "/refund-policy", body: "What you can return and how long refunds take." },
    ],
  },
  {
    title: "App skin scan and your data",
    topics: [
      { title: "App skin scan help", href: "/help/face-scan", body: "Get a good result and know where your photo goes." },
      { title: "Your data", href: "/privacy", body: "Ask us to show or delete your data." },
      { title: "Questions and answers", href: "/#faq-title", body: "Short answers about the scan, orders and privacy." },
    ],
  },
  {
    title: "Complaints",
    topics: [{ title: "Make a complaint", href: "/grievance", body: "How to reach the grievance officer and what to expect." }],
  },
];

export default function HelpPage() {
  return (
    <div className="bg-paper text-ink">
      <PageHero
        id="help-title"
        n="01"
        label="Help center"
        title="How can we help?"
        intro="Pick a topic, or write to the team that handles it. We reply on working days."
        crumbs={[{ label: "Help center" }]}
      />
      <JumpNav items={[{ id: "topics", title: "Help topics" }, { id: "write", title: "Who to write to" }]} />
      <Section id="topics" pad="tight" labelledBy="topics-title">
        <h2 id="topics-title" className="sr-only">Help topics</h2>
        <TopicFinder groups={groups} />
      </Section>
      <Section id="write" tone="deep" labelledBy="mail-title" pad="tight">
        <div className="a-pair !items-start">
          <h2 id="mail-title" className="a-h2">Who to write to</h2>
          <dl className="a-facts">
            <div><dt>Orders, refunds, stores</dt><dd><a className="a-link" href={`mailto:${siteConfig.supportEmail}`}>{siteConfig.supportEmail}</a></dd></div>
            <div><dt>Investors, founders</dt><dd><a className="a-link" href={`mailto:${siteConfig.foundersEmail}`}>{siteConfig.foundersEmail}</a></dd></div>
            <div><dt>Faster</dt><dd><a className="a-link" href={whatsappHref()} target="_blank" rel="noopener noreferrer">WhatsApp {siteConfig.phone}</a></dd></div>
            <div><dt>Or</dt><dd><Link className="a-link" href="/contact">Contact form</Link></dd></div>
          </dl>
        </div>
      </Section>
      <ScanBand id="help-scan" />
    </div>
  );
}
