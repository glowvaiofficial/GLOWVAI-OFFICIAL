import React from "react";
import { AlertCircle } from "lucide-react";
import { Section } from "@/components/home/shared";
import { Crumbs, Eyebrow } from "./kit";
import { DocToc } from "./DocToc";

export function DocPage({
  id,
  eyebrow,
  title,
  updated,
  draft,
  sections,
  children,
}: {
  id: string;
  eyebrow: string;
  title: string;
  updated: string;
  draft?: boolean;
  sections: { id: string; title: string }[];
  children: React.ReactNode;
}) {
  return (
    <div className="bg-paper text-ink">
      <Section pad="tight" labelledBy={id} className="gv-pg-halo gv-wash">
        <Crumbs items={[{ label: "Home", href: "/" }, { label: eyebrow }]} />

        {draft && (
          <div role="note" className="gv-ring-soft mb-8 flex items-start gap-3 rounded-[20px] bg-white p-4 text-[15px]">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-brand" aria-hidden="true" />
            <p>
              <strong className="font-semibold">Draft for legal review.</strong> This text is not final until it has been approved by a lawyer.
            </p>
          </div>
        )}

        <Eyebrow>{eyebrow}</Eyebrow>
        <h1 id={id} className="mt-5 font-display text-[clamp(2.25rem,1.5rem+3.6vw,4rem)] font-bold leading-[1.04] tracking-[-0.035em]">
          {title}
        </h1>
        <p className="mt-4 text-[15px] text-ink-light">Last updated: {updated}</p>

        <div className="mt-12 grid grid-cols-1 items-start gap-x-12 gap-y-10 lg:grid-cols-12">
          <DocToc sections={sections} />
          <div className="max-w-[70ch] space-y-10 lg:col-span-8 lg:col-start-5">{children}</div>
        </div>
      </Section>
    </div>
  );
}

export function DocSection({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="gv-pg-card scroll-mt-28 space-y-4 p-6 text-[17px] leading-relaxed text-ink-muted sm:p-8">
      <h2 id={`${id}-h`} className="font-display text-2xl font-semibold leading-tight text-ink">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function DocList({ items }: { items: React.ReactNode[] }) {
  return (
    <ul className="space-y-2.5">
      {items.map((it, i) => (
        <li key={i} className="relative pl-5 before:absolute before:left-0 before:top-[0.72em] before:h-1.5 before:w-1.5 before:rounded-full before:bg-brand/60 before:content-['']">
          {it}
        </li>
      ))}
    </ul>
  );
}
