import React from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { Section, pillCta } from "@/components/home/shared";
import { PageHero, ScanBand, textLink } from "./PageKit";
import { emailFor } from "@/config/emails";
import type { SubPageData } from "@/config/subpages";

export function SubPageView({ page, parent }: { page: SubPageData; parent: { label: string; href: string } }) {
  const mail = page.apply ? emailFor(page.apply.emailKey) : null;
  return (
    <div className="bg-paper text-ink">
      <PageHero
        id={`${page.slug}-title`}
        n="01"
        label={page.eyebrow}
        title={page.title}
        intro={page.intro}
        size="md"
        crumbs={[{ label: parent.label.charAt(0).toUpperCase() + parent.label.slice(1), href: parent.href }, { label: page.title }]}
      />
      <Section pad="tight">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {page.sections.map((s, i) => (
            <div key={s.title} className="gv-card gv-reveal p-6 sm:p-8">
              <p aria-hidden="true" className="mb-3 font-mono text-xs tracking-[0.14em] text-brand">{String(i + 1).padStart(2, "0")}</p>
              <h2 className="font-display text-2xl font-bold">{s.title}</h2>
              <ul className="mt-5 space-y-3 text-ink-muted">
                {s.items.map((it) => (
                  <li key={it} className="flex items-start gap-3">
                    <span aria-hidden="true" className="mt-[3px] inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand/10 text-brand">
                      <Check className="h-3 w-3" strokeWidth={3} />
                    </span>
                    <span>{it}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-10 flex flex-col gap-5 sm:flex-row sm:items-center">
          {page.apply && mail && (
            <a href={`mailto:${mail}?subject=${encodeURIComponent(page.apply.subject)}`} className={pillCta}>
              {page.apply.label}
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </a>
          )}
          <Link href={parent.href} className={textLink}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to {parent.label}
          </Link>
        </div>
        {mail && <p className="mt-3 text-sm text-ink-muted">Or write to {mail}.</p>}
      </Section>
      <ScanBand id={`${page.slug}-scan`} />
    </div>
  );
}
