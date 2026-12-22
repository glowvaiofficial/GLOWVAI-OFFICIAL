import type { Metadata } from "next";
import Link from "next/link";
import { SITE_URL } from "@/lib/site-url";
import { Section, focusRing } from "@/components/home/shared";
import { PageHero, ScanBand, SectionHead } from "@/components/pages/PageKit";
import { departmentEmails } from "@/config/emails";
import { JumpNav } from "./_ui/JumpNav";
import { TopicFinder, type TopicGroup } from "./_ui/TopicFinder";

const DESC = "Help for GLOW VAI orders, delivery, returns, privacy and complaints, with the right email for each team.";

export const metadata: Metadata = {
  title: "Help Center",
  description: DESC,
  alternates: { canonical: `${SITE_URL}/help` },
  openGraph: {
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "GLOW VAI skincare" }], title: "Help Center | GLOW VAI", description: DESC, url: `${SITE_URL}/help` },
};

const groups: TopicGroup[] = [
  {
    title: "Orders and delivery",
    topics: [
      { title: "Orders and cancellations", href: "/help/orders", body: "Place, change or cancel an order." },
      { title: "Payments", href: "/help/payments", body: "How you pay and what to do if something goes wrong." },
      { title: "Track an order", href: "/track-order", body: "Check where your order is." },
      { title: "Delivery", href: "/delivery", body: "How the 15-minute estimate works and what can slow it." },
      { title: "Returns and refunds", href: "/returns", body: "What you can return and how long refunds take." },
    ],
  },
  {
    title: "App skin scan and your data",
    topics: [
      { title: "App skin scan help", href: "/help/face-scan", body: "Get a good result and know where your photo goes." },
      { title: "Your data", href: "/privacy", body: "Ask us to show or delete your data." },
      { title: "Questions and answers", href: "/faq", body: "Short answers about the scan, orders and privacy." },
    ],
  },
  {
    title: "Complaints",
    topics: [{ title: "Make a complaint", href: "/grievance", body: "How to reach the grievance officer and what to expect." }],
  },
];

export default function HelpPage() {
  const link = `gv-link-inline underline underline-offset-4 rounded ${focusRing}`;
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
        <SectionHead n="02" label="Write to us" id="mail-title" title="Who to write to" />
        <div className="gv-card overflow-x-auto p-2">
          <table role="table" className="hx-stack w-full text-left sm:min-w-[560px]">
            <caption className="sr-only">GLOW VAI department email addresses</caption>
            <thead role="rowgroup">
              <tr role="row" className="font-mono text-xs uppercase tracking-[0.12em] text-ink-muted">
                <th role="columnheader" scope="col" className="py-3 pl-3 pr-4 font-normal">Team</th>
                <th role="columnheader" scope="col" className="py-3 pr-4 font-normal">Email</th>
                <th role="columnheader" scope="col" className="py-3 font-normal">Write about</th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {departmentEmails.map((d) => (
                <tr key={d.key} role="row" className="border-t border-ink/10 align-top">
                  <th role="rowheader" scope="row" className="py-3 pl-3 pr-4 font-semibold">{d.label}</th>
                  <td role="cell" className="py-3 pr-4">
                    <a href={`mailto:${d.email}`} className={link}>{d.email}</a>
                  </td>
                  <td role="cell" className="py-3 text-ink-muted">{d.for}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-6 text-ink-muted">
          Faster on WhatsApp: <a href="https://wa.me/918977855998" className={link}>+91 89778 55998</a>. Or use the{" "}
          <Link href="/contact" className={link}>contact form</Link>.
        </p>
      </Section>
      <ScanBand id="help-scan" />
    </div>
  );
}
