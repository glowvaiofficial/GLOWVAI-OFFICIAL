import React from "react";
import Link from "next/link";
import { PageHero, ScanBand, textLink } from "./PageKit";
import { emailFor } from "@/config/emails";
import type { SubPageData } from "@/config/subpages";

export function SubPageView({ page, parent }: { page: SubPageData; parent: { label: string; href: string } }) {
  const mail = page.apply ? emailFor(page.apply.emailKey) : null;
  return (
    <>
      <PageHero id={`${page.slug}-title`} label={page.eyebrow} title={page.title} intro={page.intro} crumbs={[]} />
      <section className="a-sec-tight a-mist">
        <div className="gv-page grid gap-x-16 gap-y-12 md:grid-cols-2">
          {page.sections.map((s) => (
            <div key={s.title}>
              <h2 className="a-h3">{s.title}</h2>
              <ul className="a-list mt-5">{s.items.map((it) => <li key={it}>{it}</li>)}</ul>
            </div>
          ))}
          <div className="a-actions !mt-0 md:col-span-2">
            {page.apply && mail && <a href={`mailto:${mail}?subject=${encodeURIComponent(page.apply.subject)}`} className="a-btn">{page.apply.label}</a>}
            <Link href={parent.href} className={textLink}>Back to {parent.label}</Link>
          </div>
        </div>
      </section>
      <ScanBand id={`${page.slug}-scan`} />
    </>
  );
}
