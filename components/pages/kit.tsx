import React from "react";
import Link from "next/link";
import Image from "next/image";
import { cn, getAssetPath } from "@/lib/utils";
import { Section, focusRing, pillCta, pillGhost } from "@/components/home/shared";
import { ScanDial } from "@/components/motion/ScanDial";
import "@/app/pages-kit.css";
import "./inner-pages.css";

export { pillCta, pillGhost };

/** Field class for inputs on inner pages (rounded 16px, brand ring on focus). Defined in inner-pages.css. */
export const fieldClass = "gv-field";

/** A pill chip with a small glow ring dot: the label above a page title. */
export function Eyebrow({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <p
      className={cn(
        "gv-ring-soft inline-flex items-center gap-2.5 rounded-full bg-white/85 py-1.5 pl-2.5 pr-4 font-mono text-[11.5px] font-medium uppercase tracking-[0.13em] text-ink-muted",
        className
      )}
    >
      <span aria-hidden="true" className="gv-breathe block h-2.5 w-2.5 shrink-0 rounded-full border-[1.5px] border-brand bg-white" />
      {children}
    </p>
  );
}

export function Crumbs({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="mb-7 text-sm text-ink-muted">
      <ol className="flex flex-wrap items-center gap-x-2">
        {items.map((c, i) => (
          <React.Fragment key={c.label}>
            {i > 0 && (
              <li aria-hidden="true" className="text-ink/30">
                /
              </li>
            )}
            <li className={c.href ? "" : "font-medium text-ink"}>
              {c.href ? (
                <Link href={c.href} className={`gv-link-inline rounded underline decoration-ink/25 underline-offset-4 hover:decoration-brand ${focusRing}`}>
                  {c.label}
                </Link>
              ) : (
                c.label
              )}
            </li>
          </React.Fragment>
        ))}
      </ol>
    </nav>
  );
}

/** A round lens frame around a real picture. */
export function Lens({
  src,
  alt,
  sizes = "(max-width: 1024px) 80vw, 460px",
  priority = true,
  className,
}: {
  src: string;
  alt: string;
  sizes?: string;
  priority?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "gv-ring relative mx-auto aspect-square w-full max-w-[440px] overflow-hidden rounded-full bg-[radial-gradient(circle_at_30%_25%,#ffffff,#DCE5FF_70%)]",
        className
      )}
    >
      <Image src={getAssetPath(src)} alt={alt} fill priority={priority} sizes={sizes} className="object-cover" />
    </div>
  );
}

/**
 * The top of an inner page: crumbs, chip, the one h1, intro, actions and an optional round picture.
 * `title` may carry a <span className="text-brand"> accent.
 */
export function PageHero({
  id,
  eyebrow,
  title,
  intro,
  actions,
  art,
  crumbs,
  size = "md",
  children,
}: {
  id: string;
  eyebrow: string;
  title: React.ReactNode;
  intro?: React.ReactNode;
  actions?: React.ReactNode;
  art?: { src: string; alt: string };
  crumbs?: { label: string; href?: string }[];
  size?: "md" | "sm";
  children?: React.ReactNode;
}) {
  return (
    <Section pad={size === "sm" ? "tight" : "md"} labelledBy={id} className={cn("gv-hero gv-wash", size === "sm" && "!pb-2 sm:!pb-4")}>
      <ScanDial tone="light" className="gv-hero-dial" />
      {crumbs && <Crumbs items={crumbs} />}
      <div className={cn("grid grid-cols-1 items-center gap-x-12 gap-y-10", art && "lg:grid-cols-12")}>
        <div className={cn(art && "lg:col-span-7")}>
          <Eyebrow>{eyebrow}</Eyebrow>
          <h1
            id={id}
            className={cn(
              "gv-hero-in gv-hero-in-2 mt-5 font-display font-bold tracking-[-0.035em] text-ink",
              size === "sm" ? "text-[clamp(2.1rem,1.5rem+2.8vw,3.5rem)]" : "text-[clamp(2.25rem,1.5rem+3.6vw,4.25rem)]",
              "leading-[1.04]",
              art ? "max-w-[18ch]" : "max-w-[22ch]"
            )}
          >
            {title}
          </h1>
          {intro && <div className="mt-6 max-w-[56ch] text-[clamp(1.0625rem,1rem+0.4vw,1.25rem)] leading-[1.55] text-ink-muted">{intro}</div>}
          {actions && <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-4">{actions}</div>}
          {children}
        </div>
        {art && (
          <div className="gv-hero-in gv-hero-in-3 lg:col-span-5">
            <div className="gv-scanring mx-auto max-w-[440px] rounded-full" data-always="">
              <Lens src={art.src} alt={art.alt} />
            </div>
          </div>
        )}
      </div>
    </Section>
  );
}

/** A numbered ring node (the home page RingNode look) as a plain span, for step cards. */
export function StepNode({ children }: { children: React.ReactNode }) {
  return (
    <span
      aria-hidden="true"
      className="gv-ring-soft gv-breathe inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white font-mono text-xs font-medium text-brand"
    >
      {children}
    </span>
  );
}

export function StepCard({ n, title, children }: { n: string; title: string; children: React.ReactNode }) {
  return (
    <li className="gv-pg-card gv-lift gv-reveal space-y-3 p-6 sm:p-7">
      <StepNode>{n}</StepNode>
      <h3 className="font-display text-xl font-bold leading-tight text-ink">{title}</h3>
      <p className="text-[15px] leading-relaxed text-ink-muted">{children}</p>
    </li>
  );
}

/** A white card with the soft ring. */
export function Panel({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("gv-pg-card p-6 sm:p-8", className)}>{children}</div>;
}
