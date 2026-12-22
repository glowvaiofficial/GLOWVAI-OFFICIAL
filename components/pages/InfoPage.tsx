import React from "react";
import Link from "next/link";
import { focusRing } from "@/components/home/shared";
import { PageHero } from "./kit";

export function InfoHero({ eyebrow, title, intro, id }: { eyebrow: string; title: string; intro: string; id: string }) {
  return (
    <PageHero
      id={id}
      size="sm"
      eyebrow={eyebrow}
      title={title}
      intro={intro}
      crumbs={[{ label: "Home", href: "/" }, { label: eyebrow }]}
    />
  );
}

export function RuledList({ items }: { items: { title: string; body: React.ReactNode; href?: string }[] }) {
  return (
    <ul className="grid grid-cols-1 gap-5 md:grid-cols-2">
      {items.map((it) => (
        <li key={it.title} className="gv-pg-card gv-lift gv-reveal p-6">
          <h3 className="font-display text-xl font-semibold text-ink">
            {it.href ? (
              <Link href={it.href} className={`gv-link-inline rounded underline decoration-ink/30 underline-offset-4 hover:decoration-brand ${focusRing}`}>
                {it.title}
              </Link>
            ) : (
              it.title
            )}
          </h3>
          <div className="mt-1.5 text-ink-muted">{it.body}</div>
        </li>
      ))}
    </ul>
  );
}
