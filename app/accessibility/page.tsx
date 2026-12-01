import type { Metadata } from "next";
import { SITE_URL } from "@/lib/site-url";
import { Section, focusRing } from "@/components/home/shared";
import { PageHero, ScanBand } from "@/components/pages/PageKit";
import { Keyboard, Ear, Contrast, Wind, MessageCircle, Gauge } from "lucide-react";
import { emailFor } from "@/config/emails";

const DESC = "How GLOW VAI works to keep the site usable for everyone, and how to tell us about a problem.";

export const metadata: Metadata = {
  title: "Accessibility",
  description: DESC,
  alternates: { canonical: `${SITE_URL}/accessibility` },
  openGraph: {
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "GLOW VAI skincare" }], title: "Accessibility | GLOW VAI", description: DESC, url: `${SITE_URL}/accessibility` },
};

export default function AccessibilityPage() {
  const mail = emailFor("contact");
  const items = [
    { Icon: Keyboard, title: "Keyboard", body: "Every link, button and form can be used without a mouse, and focus is always visible." },
    { Icon: Ear, title: "Screen readers", body: "Pages use headings, labels and landmarks. Images that matter have descriptions." },
    { Icon: Contrast, title: "Colour and contrast", body: "Text meets AA contrast. Meaning is never shown by colour alone." },
    { Icon: Wind, title: "Motion", body: "If your device asks for reduced motion, animations stop." },
    { Icon: MessageCircle, title: "Tell us about a problem", body: <a className={`gv-link-inline underline underline-offset-4 rounded break-all ${focusRing}`} href={`mailto:${mail}?subject=Accessibility`}>{mail}</a> },
    { Icon: Gauge, title: "Automated checks", body: "Our latest automated audit scored 100 for accessibility on most pages. Automated checks do not find everything." },
  ];
  return (
    <div className="bg-paper text-ink">
      <PageHero id="a11y-title" n="01" label="Accessibility" title="A site everyone can use." intro="We aim for WCAG 2.2 level AA. If something does not work for you, tell us and we will fix it." crumbs={[{ label: "Accessibility" }]} />
      <Section pad="tight" labelledBy="a11y-list">
        <h2 id="a11y-list" className="sr-only">How we work on accessibility</h2>
        <ul className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {items.map(({ Icon, title, body }) => (
            <li key={title} className="gv-card p-6 sm:p-7">
              <span aria-hidden="true" className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-white text-brand gv-ring-soft">
                <Icon className="h-5 w-5" />
              </span>
              <h3 className="mt-5 font-display text-xl font-semibold">{title}</h3>
              <div className="mt-1.5 text-ink-muted">{body}</div>
            </li>
          ))}
        </ul>
      </Section>
      <ScanBand id="a11y-scan" />
    </div>
  );
}
