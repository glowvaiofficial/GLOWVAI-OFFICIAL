import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight } from "lucide-react";
import { SITE_URL } from "@/lib/site-url";
import { Section, focusRing } from "@/components/home/shared";
import { PageHero, ScanBand, textLink, EmptyState } from "@/components/pages/PageKit";
import { concernPages } from "@/config/concerns";

export const metadata: Metadata = {
  title: "Shop by skin concern",
  description: "Pick the skin concern you want to work on and see simple, general guidance and matching products.",
  alternates: { canonical: `${SITE_URL}/concerns` },
};

// The index behind /concerns: one card per concern page, listed from the same config the footer and the pages use.
export default function ConcernsIndexPage() {
  return (
    <div className="bg-paper text-ink">
      <PageHero
        id="concerns-title"
        n="01"
        label="Shop by concern"
        title="What would you like to work on?"
        crumbs={[{ label: "Concerns" }]}
      />
      <Section pad="tight" labelledBy="concerns-list">
        <h2 id="concerns-list" className="sr-only">Skin concerns</h2>
        {concernPages.length === 0 ? (
          <EmptyState title="Concern guides are coming" body="Browse the whole shop in the meantime." />
        ) : (
        <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {concernPages.map((c) => (
            <li key={c.slug} className="gv-reveal">
              <Link href={`/concerns/${c.slug}`} className={`gv-card gv-card-link group block h-full overflow-hidden ${focusRing}`}>
                <div className="relative aspect-[4/3] bg-[radial-gradient(circle_at_30%_25%,#ffffff,#DCE5FF_70%)]">
                  <Image src={c.image} alt={c.imageAlt} fill sizes="(max-width: 640px) 90vw, 360px" className="object-cover" />
                </div>
                <div className="p-6">
                  <h3 className="font-display text-xl font-bold">{c.name}</h3>
                  <p className="mt-2 text-ink-muted">{c.intro}</p>
                  <span className="mt-4 inline-flex items-center gap-2 font-medium text-brand">
                    See guidance <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
        )}
        <p className="mt-10">
          <Link href="/shop" className={textLink}>
            Or browse the whole shop <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </p>
      </Section>
      <ScanBand id="concerns-scan" title="Not sure which one is yours?" body="Take the free face scan for an estimated skin report. Photos are stored privately." />
    </div>
  );
}
