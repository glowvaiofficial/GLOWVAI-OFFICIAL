import type { Metadata } from "next";
import Link from "next/link";
import { SITE_URL } from "@/lib/site-url";
import { ArrowUpRight } from "lucide-react";
import { Section, focusRing } from "@/components/home/shared";
import { PageHero, ScanBand, SectionHead } from "@/components/pages/PageKit";
import { departmentEmails } from "@/config/emails";

const DESC = "Help for GLOW VAI orders, delivery, returns, privacy and complaints, with the right email for each team.";

export const metadata: Metadata = {
  title: "Help Center",
  description: DESC,
  alternates: { canonical: `${SITE_URL}/help` },
  openGraph: {
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "GLOW VAI skincare" }], title: "Help Center | GLOW VAI", description: DESC, url: `${SITE_URL}/help` },
};

const topics = [
  { title: "Orders and cancellations", href: "/help/orders", body: "Place, change or cancel an order." },
  { title: "Payments", href: "/help/payments", body: "How you pay and what to do if something goes wrong." },
  { title: "Face scan help", href: "/help/face-scan", body: "Get a good result and know where your photo goes." },
  { title: "Track an order", href: "/track-order", body: "Check where your order is." },
  { title: "Delivery", href: "/delivery", body: "How the 15-minute estimate works and what can slow it." },
  { title: "Returns and refunds", href: "/returns", body: "What you can return and how long refunds take." },
  { title: "Questions and answers", href: "/faq", body: "Short answers about the scan, orders and privacy." },
  { title: "Your data", href: "/privacy", body: "Ask us to show or delete your data." },
  { title: "Make a complaint", href: "/grievance", body: "How to reach the grievance officer and what to expect." },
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
      <Section pad="tight" labelledBy="topics-title">
        <h2 id="topics-title" className="sr-only">Help topics</h2>
        <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {topics.map((t, i) => (
            <li key={t.title}>
              <Link href={t.href} className={`gv-card gv-card-link group flex h-full flex-col p-6 ${focusRing}`}>
                <span className="flex items-center justify-between">
                  <span aria-hidden="true" className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white font-mono text-xs font-medium text-brand gv-ring-soft">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <ArrowUpRight className="h-5 w-5 text-ink-muted transition-colors group-hover:text-brand" aria-hidden="true" />
                </span>
                <h3 className="mt-5 font-display text-xl font-semibold">{t.title}</h3>
                <p className="mt-1.5 text-ink-muted">{t.body}</p>
              </Link>
            </li>
          ))}
        </ul>
      </Section>
      <Section tone="deep" labelledBy="mail-title" pad="tight">
        <SectionHead n="02" label="Write to us" id="mail-title" title="Who to write to" />
        <div className="gv-card overflow-x-auto p-2 sm:p-4">
          <table className="w-full min-w-[560px] text-left">
            <caption className="sr-only">GLOW VAI department email addresses</caption>
            <thead>
              <tr className="font-mono text-xs uppercase tracking-[0.12em] text-ink-muted">
                <th scope="col" className="py-3 pl-3 pr-4 font-normal">Team</th>
                <th scope="col" className="py-3 pr-4 font-normal">Email</th>
                <th scope="col" className="py-3 font-normal">Write about</th>
              </tr>
            </thead>
            <tbody>
              {departmentEmails.map((d) => (
                <tr key={d.key} className="border-t border-ink/10 align-top">
                  <th scope="row" className="py-3 pl-3 pr-4 font-semibold">{d.label}</th>
                  <td className="py-3 pr-4">
                    <a href={`mailto:${d.email}`} className={link}>{d.email}</a>
                  </td>
                  <td className="py-3 text-ink-muted">{d.for}</td>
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
