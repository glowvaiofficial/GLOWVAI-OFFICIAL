import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { SITE_URL } from "@/lib/site-url";
import { Section, focusRing } from "@/components/home/shared";
import { PageHero, ScanBand, SectionHead } from "@/components/pages/PageKit";
import { Download } from "lucide-react";
import { emailFor } from "@/config/emails";

const DESC = "GLOW VAI logo files, colours and fonts for press and partners.";

export const metadata: Metadata = {
  title: "Brand Kit",
  description: DESC,
  alternates: { canonical: `${SITE_URL}/press/brand-kit` },
  openGraph: {
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "GLOW VAI skincare" }], title: "Brand Kit | GLOW VAI", description: DESC, url: `${SITE_URL}/press/brand-kit` },
};

const colours = [
  { name: "Brand blue", hex: "#1447E6" },
  { name: "Ink", hex: "#12161F" },
  { name: "Paper", hex: "#F6F3EE" },
  { name: "Paper deep", hex: "#ECE7DF" },
];

export default function BrandKitPage() {
  const link = `gv-link-inline underline underline-offset-4 rounded ${focusRing}`;
  const dl = `inline-flex min-h-11 items-center gap-2 rounded-full bg-brand/[0.08] px-4 text-[15px] font-medium text-brand hover:bg-brand/[0.14] ${focusRing}`;
  return (
    <div className="bg-paper text-ink">
      <PageHero
        id="kit-title"
        n="01"
        label="Press"
        title="Brand kit."
        intro="Use these files when you write about GLOW VAI. Please do not change the logo colours or shape."
        crumbs={[{ label: "Press", href: "/press" }, { label: "Brand kit" }]}
      />
      <Section pad="tight" labelledBy="kit-files">
        <h2 id="kit-files" className="sr-only">Logo and colours</h2>
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="gv-card p-6 sm:p-8">
            <h3 className="font-display text-2xl font-semibold">Logo</h3>
            <div className="relative mt-5 h-44 rounded-[20px] bg-[radial-gradient(circle_at_30%_25%,#ffffff,#DCE5FF_75%)] gv-ring-soft">
              <Image src="/brand/glowvai-logo-full.png" alt="GLOW VAI logo" fill sizes="400px" className="object-contain p-8" />
            </div>
            <p className="mt-5 flex flex-wrap gap-3">
              <a className={dl} href="/brand/glowvai-wordmark-white.png" download><Download className="h-4 w-4" aria-hidden="true" />Download white PNG</a>
              <a className={dl} href="/brand/icon-512.png" download><Download className="h-4 w-4" aria-hidden="true" />Download icon PNG</a>
            </p>
          </div>
          <div className="gv-card p-6 sm:p-8">
            <h3 className="font-display text-2xl font-semibold">Colours</h3>
            <ul className="mt-5 grid grid-cols-2 gap-4">
              {colours.map((c) => (
                <li key={c.hex}>
                  <div className="h-20 rounded-[18px] ring-1 ring-ink/10" style={{ backgroundColor: c.hex }} />
                  <p className="mt-2 text-sm">
                    <span className="font-semibold">{c.name}</span>
                    <br />
                    <span className="font-mono text-ink-muted">{c.hex}</span>
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Section>
      <Section tone="deep" pad="tight" labelledBy="kit-type">
        <SectionHead n="02" label="Type" id="kit-type" title="Fonts and contact" className="mb-6" />
        <p className="max-w-[60ch] text-ink-muted">
          Headings use Familjen Grotesk. Body text uses Inter. Both are free under the SIL Open Font License.
        </p>
        <p className="mt-4 text-ink-muted">
          Questions: <a className={link} href={`mailto:${emailFor("press")}`}>{emailFor("press")}</a>.{" "}
          <Link href="/press" className={link}>Back to press</Link>
        </p>
      </Section>
      <ScanBand id="kit-scan" />
    </div>
  );
}
