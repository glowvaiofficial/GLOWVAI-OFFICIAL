import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { JournalCover } from "@/components/journal/JournalCover";
import { SITE_URL } from "@/lib/site-url";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildWebPageSchema } from "@/lib/seo/schema/webpage";
import { journalArticles } from "@/config/journal";
import { ArrowRight } from "lucide-react";
import { Section, focusRing } from "@/components/home/shared";
import { PageHero, ScanBand, SectionHead, EmptyState } from "@/components/pages/PageKit";

export const metadata: Metadata = {
  title: "Skincare Basics & Routine Guides",
  description: "Plain-language skincare guides from the GLOW VAI team in India: product safety, fake and unsafe creams, sunscreen, pimples and how to read a label.",
  robots: {
    index: journalArticles.filter((a) => a.status === "published").length >= 3,
    follow: true,
  },
  alternates: {
    canonical: `${SITE_URL}/journal`,
  },
  openGraph: {
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "GLOW VAI skincare" }],
    title: "GLOW VAI Journal | Skincare Basics & Routine Guides",
    description: "Plain-language skincare guides from the GLOW VAI team in India: product safety, fake and unsafe creams, sunscreen, pimples and how to read a label.",
    url: `${SITE_URL}/journal`,
  },
};

export default function JournalPage() {
  const publishedArticles = journalArticles.filter((a) => a.status === "published");
  const upcomingArticles = journalArticles.filter((a) => a.status === "draft");

  const pageSchema = {
    "@context": "https://schema.org",
    ...buildWebPageSchema(
      "/journal",
      "GLOW VAI Journal | Skincare Basics & Routine Guides",
      "Plain-language skincare guides from the GLOW VAI team in India: product safety, fake and unsafe creams, sunscreen, pimples and how to read a label."
    ),
  };

  return (
    <div className="bg-paper text-ink">
      <JsonLd data={pageSchema} />

      <PageHero
        id="journal-title"
        n="01"
        label="GLOW VAI journal"
        title="Skin basics, written plainly."
        intro="Practical breakdowns of ingredient lists, active percentages and simple daily routines for Indian weather."
        crumbs={[{ label: "Journal" }]}
      />

      <Section pad="tight" labelledBy="published-title">
        <div className="mb-8 flex items-baseline justify-between gap-4">
          <SectionHead id="published-title" title="Guides" className="mb-0" />
          <p className="shrink-0 rounded-full bg-white px-3 py-1 text-[14px] text-ink-muted gv-ring-soft">{publishedArticles.length} available</p>
        </div>

        {publishedArticles.length === 0 ? (
          <EmptyState title="Guides are on their way" body="We are writing the first skin guides now. Meanwhile, the free face scan gives an estimated skin report in about 30 seconds.">
            <Link href="/face-analysis" className={`mt-2 font-semibold text-brand underline underline-offset-4 rounded ${focusRing}`}>Scan my face, free</Link>
          </EmptyState>
        ) : (
        <ul className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {publishedArticles.map((article, i) => (
            <li key={article.id} className={i === 0 && publishedArticles.length > 2 ? "gv-reveal md:col-span-2" : "gv-reveal"}>
              <Link href={`/journal/${article.slug}`} className={`gv-card gv-card-link group grid h-full overflow-hidden ${i === 0 && publishedArticles.length > 2 ? "lg:grid-cols-2" : ""} ${focusRing}`}>
                <div className="relative aspect-[16/10] w-full overflow-hidden bg-[radial-gradient(circle_at_30%_25%,#ffffff,#DCE5FF_70%)] lg:aspect-auto lg:min-h-[260px]">
                  <JournalCover article={article} sizes="(max-width: 768px) 100vw, 600px" />
                </div>
                <div className="flex flex-col p-6 sm:p-8">
                  <div className="mb-3 flex items-center gap-3 font-mono text-xs uppercase tracking-[0.12em] text-brand">
                    <span>{article.category}</span>
                    <span>&middot;</span>
                    <span className="text-ink-muted">{article.readTime}</span>
                  </div>
                  <h2 className="font-display text-[clamp(1.375rem,1.1rem+1.2vw,2rem)] font-bold leading-tight">{article.title}</h2>
                  <p className="mt-3 max-w-[62ch] text-[16px] leading-relaxed text-ink-muted">{article.excerpt}</p>
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-5">
                    <p className="text-[14px] text-ink-light">
                      By {article.author.name}, {article.author.role}
                    </p>
                    <span className="inline-flex items-center gap-2 font-semibold text-brand">
                      Read the guide <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
                    </span>
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
        )}
      </Section>

      {upcomingArticles.length > 0 && (
        <Section tone="deep" pad="tight" labelledBy="upcoming-title">
          <SectionHead n="02" label="In the works" id="upcoming-title" title="Coming soon" />
          <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2">
            {upcomingArticles.map((article) => (
              <li key={article.id} className="gv-card gv-reveal space-y-3 p-6">
                <p className="font-mono text-xs uppercase tracking-[0.12em] text-ink-muted">{article.category}</p>
                <h3 className="font-display text-xl font-semibold leading-snug">{article.title}</h3>
                <p className="text-[15px] leading-relaxed text-ink-muted">{article.excerpt}</p>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <ScanBand id="journal-cta" />
    </div>
  );
}
