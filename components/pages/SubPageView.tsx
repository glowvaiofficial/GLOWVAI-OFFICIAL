import React from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Section, focusRing } from "@/components/home/shared";
import { InfoHero } from "./InfoPage";
import { pillCta, StepNode } from "./kit";
import { emailFor } from "@/config/emails";
import type { SubPageData } from "@/config/subpages";

export function SubPageView({ page, parent }: { page: SubPageData; parent: { label: string; href: string } }) {
  const mail = page.apply ? emailFor(page.apply.emailKey) : null;
  return (
    <div className="bg-paper text-ink">
      <InfoHero id={`${page.slug}-title`} eyebrow={page.eyebrow} title={page.title} intro={page.intro} />
      <Section pad="tight">
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {page.sections.map((s, i) => (
            <div key={s.title} className="gv-pg-card gv-lift p-6 sm:p-8">
              <StepNode>{String(i + 1).padStart(2, "0")}</StepNode>
              <h2 className="mt-4 font-display text-2xl font-semibold">{s.title}</h2>
              <ul className="mt-3 space-y-2 text-ink-muted">
                {s.items.map((it) => (
                  <li key={it} className="relative pl-5 before:absolute before:left-0 before:top-[0.72em] before:h-1.5 before:w-1.5 before:rounded-full before:bg-brand/60 before:content-['']">
                    {it}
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
          <Link href={parent.href} className={`gv-link-inline rounded font-medium underline decoration-ink/30 underline-offset-[5px] hover:decoration-brand ${focusRing}`}>
            Back to {parent.label}
          </Link>
        </div>
        {mail && <p className="mt-3 text-sm text-ink-muted">Or write to {mail}.</p>}
      </Section>
    </div>
  );
}
