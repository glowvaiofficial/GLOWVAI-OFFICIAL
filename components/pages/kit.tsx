import React from "react";
import Link from "next/link";
import { Brush } from "@/components/art/art";
import { cn } from "@/lib/utils";
import { pillCta, pillGhost } from "@/components/home/shared";
import "@/app/pages-kit.css";
import "./inner-pages.css";

export { pillCta, pillGhost };

/** Field class for inputs on inner pages. Defined in inner-pages.css. */
export const fieldClass = "gv-field";

/** A small grey line above a title. */
export const Eyebrow = ({ children, className }: { children: React.ReactNode; className?: string }) => <p className={cn("a-small a-grey", className)}>{children}</p>;

export function Crumbs({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="a-small mb-6">
      <ol className="flex flex-wrap items-center gap-x-2">
        {items.map((c, i) => (
          <li key={c.label} className="flex items-center gap-x-2">
            {i > 0 && <span aria-hidden="true">/</span>}
            {c.href ? <Link href={c.href} className="a-link">{c.label}</Link> : c.label}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** The top of a help page: its title, a short intro and buttons. */
export function PageHero({ id, title, intro, actions, children }: { id: string; eyebrow?: string; title: React.ReactNode; intro?: React.ReactNode; actions?: React.ReactNode; art?: { src: string; alt: string }; crumbs?: { label: string; href?: string }[]; size?: "md" | "sm"; children?: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="a-sec-tight">
      <div className="gv-page">
        <h1 id={id} className="a-h1 max-w-[18ch]">{title}</h1>
        <Brush />
        {intro && <div className="a-lead mt-7">{intro}</div>}
        {actions && <div className="a-actions">{actions}</div>}
        {children}
      </div>
    </section>
  );
}

export const StepNode = ({ children }: { children: React.ReactNode }) => <span aria-hidden="true" className="a-note a-blue">{children}</span>;

export function StepCard({ n, title, children }: { n: string; title: string; children: React.ReactNode }) {
  return (
    <li className="gv-pg-card space-y-3 p-6">
      <StepNode>{n}</StepNode>
      <h3 className="a-h3">{title}</h3>
      <p>{children}</p>
    </li>
  );
}

export const Panel = ({ className, children }: { className?: string; children: React.ReactNode }) => <div className={cn("gv-pg-card p-6 sm:p-8", className)}>{children}</div>;
