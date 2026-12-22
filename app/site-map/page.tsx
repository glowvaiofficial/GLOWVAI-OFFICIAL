import type { Metadata } from "next";
import Link from "next/link";
import { SITE_URL } from "@/lib/site-url";
import { Section, focusRing } from "@/components/home/shared";
import { PageHero, ScanBand } from "@/components/pages/PageKit";
import { footerLinks } from "@/config/nav";
import { careerAreas, helpTopics, partnerKinds } from "@/config/subpages";
import { JumpNav } from "../help/_ui/JumpNav";

const DESC = "Every page on GLOW VAI in one list.";

export const metadata: Metadata = {
  title: "Site Map",
  description: DESC,
  alternates: { canonical: `${SITE_URL}/site-map` },
  openGraph: {
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "GLOW VAI skincare" }], title: "Site Map | GLOW VAI", description: DESC, url: `${SITE_URL}/site-map` },
};

export default function SiteMapPage() {
  const groups = [
    { title: "Shop", links: footerLinks.shop },
    { title: "Company", links: [...footerLinks.company, ...careerAreas.map((c) => ({ title: c.title, href: `/careers/${c.slug}` })), { title: "Brand kit", href: "/press/brand-kit" }] },
    { title: "Help", links: [...footerLinks.help, ...helpTopics.map((h) => ({ title: h.title, href: `/help/${h.slug}` }))] },
    { title: "Partners", links: [...footerLinks.partners, ...partnerKinds.map((p) => ({ title: p.title, href: `/partners/${p.slug}` }))] },
    { title: "Policies", links: footerLinks.legal },
  ];
  return (
    <div className="bg-paper text-ink">
      <PageHero id="map-title" n="01" label="Site map" title="Every page, one list." intro="Find anything on GLOW VAI from here." crumbs={[{ label: "Site map" }]} />
      <JumpNav items={groups.map((g) => ({ id: g.title.toLowerCase(), title: g.title }))} />
      <Section pad="tight">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {groups.map((g, gi) => {
            const seen = new Set<string>();
            return (
              <nav key={g.title} id={g.title.toLowerCase()} aria-label={g.title} className="gv-card scroll-mt-28 p-6 sm:p-7">
                <h2 className="flex items-center gap-3 font-display text-2xl font-semibold">
                  <span aria-hidden="true" className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white font-mono text-xs font-medium text-brand gv-ring-soft">{String(gi + 1).padStart(2, "0")}</span>
                  {g.title}
                </h2>
                <ul className="mt-4 divide-y divide-ink/10">
                  {g.links
                    .filter((l) => (seen.has(l.href) ? false : (seen.add(l.href), true)))
                    .map((l) => (
                      <li key={l.href}>
                        <Link href={l.href} className={`flex items-center min-h-11 w-full text-ink-muted hover:text-brand rounded ${focusRing}`}>
                          {l.title}
                        </Link>
                      </li>
                    ))}
                </ul>
              </nav>
            );
          })}
        </div>
      </Section>
      <ScanBand id="map-scan" />
    </div>
  );
}
