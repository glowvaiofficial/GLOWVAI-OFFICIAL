import React from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { SITE_URL } from "@/lib/site-url";
import { JsonLd } from "@/components/seo/JsonLd";
import { journalArticles } from "@/config/journal";
import { ORG_ID, WEBSITE_ID } from "@/lib/seo/entity-graph";
import { Section, focusRing, RingNode, pillCta, pillGhost } from "@/components/home/shared";
import { Crumbs, ScanBand } from "@/components/pages/PageKit";
import { getAssetPath } from "@/lib/utils";
import Image from "next/image";
import { JournalCover } from "@/components/journal/JournalCover";
import { ScanDial } from "@/components/motion/ScanDial";
import { renderInline, stripInline } from "@/lib/journal-text";

interface Props {
  params: Promise<{ slug: string }>;
}

// "2026-11-28" reads as "28 November 2026". UTC, so the day does not shift with the server's time zone.
const readableDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export async function generateStaticParams() {
  return journalArticles
    .filter((a) => a.status === "published")
    .map((article) => ({
      slug: article.slug,
    }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const article = journalArticles.find((a) => a.slug === slug);

  if (!article) {
    return {
      title: "Article Not Found",
    };
  }

  const fullUrl = `${SITE_URL}/journal/${article.slug}`;

  return {
    title: article.title,
    description: article.description,
    alternates: {
      canonical: fullUrl,
    },
    openGraph: {
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "GLOW VAI skincare" }],
      title: article.title,
      description: article.description,
      url: fullUrl,
      type: "article",
      publishedTime: article.datePublished,
      modifiedTime: article.dateModified,
      authors: [article.author.name],
    },
  };
}

export default async function JournalArticlePage({ params }: Props) {
  const { slug } = await params;
  const article = journalArticles.find((a) => a.slug === slug);

  if (!article) {
    notFound();
  }

  const fullUrl = `${SITE_URL}/journal/${article.slug}`;

  const articleSchema = {
    "@context": "https://schema.org",
    "@type": "Article",
    "@id": `${fullUrl}#article`,
    "isPartOf": { "@id": WEBSITE_ID },
    "headline": article.title,
    "description": article.description,
    "inLanguage": "en-IN",
    "mainEntityOfPage": fullUrl,
    "datePublished": article.datePublished,
    "dateModified": article.dateModified,
    "author": article.author.name === "GLOW VAI Editorial Team"
      ? { "@id": ORG_ID }
      : { "@type": "Person", "name": article.author.name, "jobTitle": article.author.role },
    "publisher": { "@id": ORG_ID },
    ...(article.keywords?.length ? { "keywords": article.keywords.join(", ") } : {}),
    ...(article.sources?.length ? { "citation": article.sources.map((x) => x.url) } : {}),
  };

  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "itemListElement": [
      { "@type": "ListItem", "position": 1, "name": "Home", "item": SITE_URL },
      { "@type": "ListItem", "position": 2, "name": "Journal", "item": `${SITE_URL}/journal` },
      { "@type": "ListItem", "position": 3, "name": article.title, "item": fullUrl },
    ],
  };

  const faqSchema = article.faq?.length
    ? {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        "mainEntity": article.faq.map((f) => ({
          "@type": "Question",
          "name": f.q,
          "acceptedAnswer": { "@type": "Answer", "text": stripInline(f.a) },
        })),
      }
    : null;

  const related = (article.related ?? [])
    .map((slugName) => journalArticles.find((a) => a.slug === slugName && a.status === "published"))
    .filter((a): a is NonNullable<typeof a> => Boolean(a));

  const link = `gv-link-inline underline underline-offset-4 decoration-ink/30 hover:decoration-ink rounded ${focusRing}`;

  return (
    <article className="bg-paper text-ink">
      <JsonLd data={articleSchema} />
      <JsonLd data={breadcrumbSchema} />
      {faqSchema ? <JsonLd data={faqSchema} /> : null}

      <div className="gv-hero gv-wash">
        <ScanDial tone="light" className="gv-hero-dial" />
        <Section pad="tight" labelledBy="article-title">
        <div className="max-w-[68ch] mx-auto"><Crumbs items={[{ label: "Journal", href: "/journal" }, { label: article.category }]} /></div>

        <div className="max-w-[68ch] mx-auto">
          <div className="gv-hero-in mb-6 flex items-center gap-3">
            <RingNode>01</RingNode>
            <p className="font-mono text-xs uppercase tracking-[0.14em] text-ink-muted">{article.category} · {article.readTime}</p>
          </div>
          <h1 id="article-title" className="gv-hero-in gv-hero-in-2 font-display font-bold text-[clamp(2.125rem,1.5rem+3.4vw,3.75rem)] leading-[1.04] tracking-[-0.03em]">
            {article.title}
          </h1>
          <p className="gv-hero-in gv-hero-in-3 mt-6 text-[clamp(1.0625rem,1rem+0.4vw,1.25rem)] leading-[1.55] text-ink-muted">{article.description}</p>
          <p className="mt-6 pb-6 border-b border-ink/15 text-[15px] text-ink-muted">
            By <span className="font-semibold text-ink">{article.author.name}</span>, {article.author.role}. Published <time dateTime={article.datePublished}>{readableDate(article.datePublished)}</time>, updated <time dateTime={article.dateModified}>{readableDate(article.dateModified)}</time>.
          </p>

          <div className="mt-8 relative aspect-[16/9] w-full rounded-[28px] overflow-hidden gv-ring">
            <JournalCover article={article} priority sizes="(max-width: 768px) 100vw, 680px" />
          </div>
        </div>

        <div className="gv-card max-w-[68ch] mx-auto mt-8 p-5 sm:p-6 text-[15px] text-ink-muted">
          <p className="font-semibold text-ink">Cosmetic insights, not medical advice.</p>
          <p className="mt-1">This guide does not replace a doctor. For persistent dermatitis, severe acne or allergies, see a dermatologist.</p>
        </div>

        {article.summary && (
          <div className="max-w-[68ch] mx-auto mt-8 rounded-[24px] bg-brand/[0.06] p-6 sm:p-7">
            <p className="font-mono text-xs uppercase tracking-[0.12em] text-ink-muted">Quick takeaway</p>
            <p className="mt-2 text-[19px] leading-snug text-ink">{article.summary}</p>
          </div>
        )}

        <div className="max-w-[68ch] mx-auto mt-12 space-y-12">
          {article.sections.map((sec, idx) => (
            <section key={idx} className="space-y-4 border-t border-ink/15 pt-8">
              <h2 className="font-display font-bold text-[clamp(1.5rem,1.2rem+1.2vw,2rem)] leading-tight">{sec.heading}</h2>

              {sec.paragraphs.map((p, pIdx) => (
                <p key={pIdx} className="text-[17px] leading-relaxed text-ink-muted">
                  {renderInline(p, link)}
                </p>
              ))}

              {sec.listItems && sec.listItems.length > 0 && (
                <ul className="space-y-2 pt-1">
                  {sec.listItems.map((item, lIdx) => (
                    <li key={lIdx} className="pl-5 relative text-[17px] leading-relaxed text-ink-muted before:content-[''] before:absolute before:left-0 before:top-[0.7em] before:w-2 before:h-px before:bg-brand">
                      {renderInline(item, link)}
                    </li>
                  ))}
                </ul>
              )}

              {sec.figure && (
                <figure className="pt-2">
                  <div className="relative aspect-[16/10] w-full max-w-[520px] rounded-[24px] overflow-hidden bg-white gv-ring-soft">
                    <Image src={getAssetPath(sec.figure.src)} alt={sec.figure.alt} fill sizes="(max-width: 768px) 100vw, 520px" className="object-contain p-4" />
                  </div>
                  <figcaption className="mt-2 text-[14px] text-ink-muted">{sec.figure.caption}</figcaption>
                </figure>
              )}

              {sec.table && (
                <div className="gv-card mt-2 overflow-x-auto p-2 sm:p-3">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="font-mono text-xs uppercase tracking-[0.12em] text-ink-muted">
                        {sec.table.headers.map((h, hIdx) => (
                          <th key={hIdx} scope="col" className="py-3 pl-3 pr-4 font-normal">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {sec.table.rows.map((row, rIdx) => (
                        <tr key={rIdx} className="border-t border-ink/10 align-top">
                          <th scope="row" className="py-3 pl-3 pr-4 font-semibold text-ink">{row[0]}</th>
                          <td className="py-3 pr-3 text-ink-muted">{row[1]}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ))}
        </div>

        {article.faq && article.faq.length > 0 && (
          <section className="max-w-[68ch] mx-auto mt-14 border-t border-ink/15 pt-8" aria-labelledby="faq-title">
            <h2 id="faq-title" className="font-display font-bold text-[clamp(1.5rem,1.2rem+1.2vw,2rem)] leading-tight">Common questions</h2>
            <dl className="mt-6 space-y-4">
              {article.faq.map((f, i) => (
                <div key={i} className="gv-card p-5 sm:p-6">
                  <dt className="font-semibold text-ink text-[18px]">{f.q}</dt>
                  <dd className="mt-1.5 text-[17px] leading-relaxed text-ink-muted">{renderInline(f.a, link)}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        {article.sources && article.sources.length > 0 && (
          <section className="max-w-[68ch] mx-auto mt-14 border-t border-ink/15 pt-8" aria-labelledby="sources-title">
            <h2 id="sources-title" className="font-display font-bold text-[clamp(1.25rem,1.1rem+0.8vw,1.5rem)] leading-tight">Sources</h2>
            <p className="mt-2 text-[15px] text-ink-muted">We read these pages when we wrote this article. Rules and advice can change, so check the originals.</p>
            <ol className="mt-4 list-decimal pl-5 space-y-2 text-[15px] leading-relaxed text-ink-muted">
              {article.sources.map((src) => (
                <li key={src.url}>
                  <a href={src.url} target="_blank" rel="noopener noreferrer" className={link}>{src.label}</a>
                </li>
              ))}
            </ol>
          </section>
        )}

        {related.length > 0 && (
          <section className="max-w-[68ch] mx-auto mt-14 border-t border-ink/15 pt-8" aria-labelledby="related-title">
            <h2 id="related-title" className="font-display font-bold text-[clamp(1.25rem,1.1rem+0.8vw,1.5rem)] leading-tight">Keep reading</h2>
            <ul className="mt-4 space-y-3">
              {related.map((r) => (
                <li key={r.slug}>
                  <Link href={`/journal/${r.slug}`} className={`gv-card gv-card-link block p-5 ${focusRing}`}><span className="font-semibold">{r.title}</span><span className="mt-1 block text-[15px] text-ink-muted">{r.description}</span></Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="max-w-[68ch] mx-auto mt-14 border-t border-ink/20 pt-6 text-[15px] text-ink-muted space-y-1">
          <p className="font-semibold text-ink">Retail disclosure</p>
          <p>GLOW VAI is an independent skincare retailer in India. We do not manufacture these products.</p>
        </div>

        <p className="max-w-[68ch] mx-auto mt-10">
          <Link href="/journal" className={`font-semibold ${link}`}>← Back to the journal</Link>
        </p>
        </Section>
      </div>
      <ScanBand id="article-scan" title="Curious about the skin scan?" body="It is in the GlowVai app. See what it checks and how your photo is handled." />
    </article>
  );
}
