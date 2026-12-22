import React from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Section, SectionTitle, ArtSlot, chipClass, focusRing } from "./shared";
import { filterProducts } from "@/lib/catalog";
import { concernCards } from "@/config/home-content";
import { concernPages } from "@/config/concerns";
import { HOME_ART } from "@/config/hero-art";

const fallbackArt = { src: null, alt: "" };
const ease = "[transition-timing-function:cubic-bezier(0.22,1,0.36,1)]";

// Six round lenses, one per concern. Counts come from the real catalogue.
export function ShopByConcernSection() {
  return (
    <Section id="concerns" tone="deep" labelledBy="concern-title" pad="md">
      <div className="mb-10 flex flex-col gap-5 md:flex-row md:items-end md:justify-between lg:mb-14">
        <div>
          <SectionTitle id="concern-title">What is your skin fussing about?</SectionTitle>
          <p className="mt-4 max-w-[44ch] text-ink-muted">Pick a concern and we&rsquo;ll show what helps.</p>
        </div>
        <Link
          href="/face-analysis"
          data-track="scan_cta_click"
          data-track-location="concerns_link"
          className={`inline-flex min-h-11 items-center gap-2 self-start rounded-full border-2 border-brand bg-transparent px-5 font-medium text-brand transition-colors hover:bg-brand/10 md:shrink-0 md:self-auto md:whitespace-nowrap ${focusRing}`}
        >
          <span>Not sure? Take the 30-second scan</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>

      <ul className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3 lg:gap-x-8 lg:gap-y-14">
        {concernCards.map((c) => {
          const count = filterProducts({ concern: c.slug }).length;
          const art = HOME_ART.concerns[c.slug] ?? fallbackArt;
          const page = concernPages.find((p) => p.key === c.slug);
          return (
            <li key={c.slug} className="group relative flex flex-col items-center text-center">
              <ArtSlot
                art={art}
                sizes="(max-width: 768px) 44vw, 280px"
                className={`gv-ring aspect-square w-full max-w-[280px] rounded-full transition-transform duration-500 ${ease} group-hover:-translate-y-1.5 group-focus-within:-translate-y-1.5 motion-reduce:transition-none motion-reduce:group-hover:translate-y-0`}
                imgClassName={`transition-transform duration-700 ${ease} group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100`}
              />
              <h3 className="mt-5 font-display text-[clamp(1.125rem,1rem+0.6vw,1.5rem)] font-semibold leading-tight tracking-[-0.01em] text-ink transition-colors group-hover:text-brand">
                <Link
                  href={page ? `/concerns/${page.slug}` : `/shop?concern=${c.slug}`}
                  data-track="concern_card_click"
                  data-track-concern_slug={c.slug}
                  className="after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:rounded-[28px] focus-visible:after:outline focus-visible:after:outline-[3px] focus-visible:after:outline-offset-2 focus-visible:after:outline-brand"
                >
                  {c.title}
                </Link>
              </h3>
              <p className="mt-1.5 max-w-[26ch] text-[15px] leading-snug text-ink-muted">{c.line}</p>
              {count > 0 && (
                <p className={`${chipClass} mt-3`}>
                  {count} {count === 1 ? "formula" : "formulas"}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
