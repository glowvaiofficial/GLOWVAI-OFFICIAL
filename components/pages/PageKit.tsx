import "@/app/pages-kit.css";
import React from "react";
import Link from "next/link";
import { ArrowRight, ScanLine } from "lucide-react";
import { Section, RingNode, focusRing, pillCta, SectionTitle } from "@/components/home/shared";
import { ScanDial } from "@/components/motion/ScanDial";
import { cn } from "@/lib/utils";
import { GET_APP_HREF } from "@/config/app";

export type Crumb = { label: string; href?: string };

/** The breadcrumb as a small pill. The last crumb is the current page. */
export function Crumbs({ items }: { items: Crumb[] }) {
  const all: Crumb[] = [{ label: "Home", href: "/" }, ...items];
  return (
    <nav aria-label="Breadcrumb" className="mb-8 sm:mb-10">
      <ol className="gv-crumb flex-wrap gap-x-2 gap-y-1 !rounded-[18px] !py-1.5 text-sm text-ink-muted">
        {all.map((c, i) => (
          <React.Fragment key={`${c.label}-${i}`}>
            {i > 0 && (
              <li aria-hidden="true" className="text-ink/30">
                /
              </li>
            )}
            <li className={i === all.length - 1 ? "font-medium text-ink" : undefined}>
              {c.href && i < all.length - 1 ? (
                <Link href={c.href} className={`gv-link-inline rounded hover:text-brand ${focusRing}`}>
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

/**
 * The header of an inner page: breadcrumb, a glow ring with the chapter number, the page title (the one h1), a short intro,
 * actions, and an optional aside (a picture or a facts card). A lens of rings sits behind it.
 */
export function PageHero({
  id,
  n = "00",
  label,
  title,
  intro,
  crumbs,
  actions,
  aside,
  size = "lg",
}: {
  id: string;
  n?: string;
  label: string;
  title: React.ReactNode;
  intro?: React.ReactNode;
  crumbs: Crumb[];
  actions?: React.ReactNode;
  aside?: React.ReactNode;
  size?: "lg" | "md";
}) {
  return (
    <header className="gv-hero gv-wash" aria-labelledby={id}>
      <ScanDial tone="light" className="gv-hero-dial" />
      <div className="gv-page pt-8 pb-14 sm:pt-12 sm:pb-20 lg:pb-24">
        <Crumbs items={crumbs} />
        <div className={cn("grid grid-cols-1 items-center gap-x-12 gap-y-10", aside && "lg:grid-cols-12")}>
          <div className={cn(aside && "lg:col-span-7")}>
            <div className="gv-hero-in mb-6 flex items-center gap-3">
              <RingNode>{n}</RingNode>
              <p className="font-mono text-xs uppercase tracking-[0.14em] text-ink-muted">{label}</p>
              <span aria-hidden="true" className="gv-hairline h-px w-16 sm:w-28" />
            </div>
            <h1
              id={id}
              className={cn(
                "gv-hero-in gv-hero-in-2 max-w-[20ch] font-display font-bold tracking-[-0.035em]",
                size === "lg" ? "text-[clamp(2.375rem,1.5rem+4.4vw,4.75rem)] leading-[1.02]" : "text-[clamp(2.125rem,1.5rem+3.2vw,3.75rem)] leading-[1.04]"
              )}
            >
              {title}
            </h1>
            {intro && (
              <p className="gv-hero-in gv-hero-in-3 mt-6 max-w-[54ch] text-[clamp(1.0625rem,1rem+0.4vw,1.3125rem)] leading-[1.55] text-ink-muted">{intro}</p>
            )}
            {actions && <div className="gv-hero-in gv-hero-in-3 mt-8 flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-center">{actions}</div>}
          </div>
          {aside && <div className="gv-hero-in gv-hero-in-3 min-w-0 lg:col-span-5">{aside}</div>}
        </div>
      </div>
    </header>
  );
}

export const textLink = `inline-flex min-h-11 items-center gap-2 rounded font-medium text-ink underline decoration-ink/30 underline-offset-[5px] hover:text-brand hover:decoration-brand ${focusRing}`;

/** The primary pill that sends people to the app's skin scan. */
export function ScanButton({ className, label = "Get the app" }: { className?: string; label?: string }) {
  return (
    <Link href={GET_APP_HREF} className={cn(pillCta, "gv-scanring", className)}>
      <ScanLine className="h-5 w-5" aria-hidden="true" />
      <span>{label}</span>
    </Link>
  );
}

/** The closing band on every inner page: the app's skin scan, in the deep blue of the home page. */
export function ScanBand({
  id,
  title = "Shop and scan in the GlowVai app.",
  body = "Your orders, tracking and skin scan are all in the app.",
  secondary = { href: "/help", label: "Help center" },
}: {
  id: string;
  title?: string;
  body?: string;
  secondary?: { href: string; label: string };
}) {
  return (
    <Section tone="ink" pad="md" labelledBy={id} bleed className="relative isolate overflow-hidden">
      <ScanDial className="gv-band-dial" />
      <div className="gv-page grid grid-cols-1 items-center gap-8 md:grid-cols-12">
        <div className="flex items-start gap-5 md:col-span-8">
          <span aria-hidden="true" className="hidden h-14 w-14 shrink-0 items-center justify-center rounded-full bg-white/10 gv-ring-light sm:flex">
            <ScanLine className="h-6 w-6 text-white" />
          </span>
          <div>
            <SectionTitle id={id} tone="dark" className="max-w-[22ch]">
              {title}
            </SectionTitle>
            <p className="mt-4 max-w-[52ch] text-white/80">{body}</p>
          </div>
        </div>
        <div className="flex flex-col gap-3 md:col-span-4">
          <Link
            href={GET_APP_HREF}
            className="gv-scanring inline-flex min-h-[52px] items-center justify-center gap-2.5 rounded-full bg-white px-7 text-[1.0625rem] font-semibold text-ink transition-colors duration-200 hover:bg-paper focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-[3px] focus-visible:outline-white"
          >
            <ScanLine className="h-5 w-5" aria-hidden="true" />
            Get the app
          </Link>
          <Link
            href={secondary.href}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full font-medium text-white underline underline-offset-[5px] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            {secondary.label}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </Section>
  );
}

/** A heading block for a section: ring number, label, title. */
export function SectionHead({ n, label, id, title, intro, className }: { n?: string; label?: string; id: string; title: React.ReactNode; intro?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("mb-10 max-w-[720px]", className)}>
      {n && label && (
        <div className="mb-5 flex items-center gap-3">
          <RingNode>{n}</RingNode>
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-ink-muted">{label}</p>
          <span aria-hidden="true" className="gv-hairline h-px w-20" />
        </div>
      )}
      <SectionTitle id={id}>{title}</SectionTitle>
      {intro && <p className="mt-4 max-w-[56ch] text-lg text-ink-muted">{intro}</p>}
    </div>
  );
}

/** A friendly empty state, for a list that has nothing in it yet. */
export function EmptyState({ title, body, children }: { title: string; body: string; children?: React.ReactNode }) {
  return (
    <div className="gv-card flex flex-col items-center gap-3 px-6 py-12 text-center">
      <span aria-hidden="true" className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-white text-brand gv-ring-soft gv-breathe">
        <ScanLine className="h-5 w-5" />
      </span>
      <h3 className="font-display text-xl font-semibold">{title}</h3>
      <p className="max-w-[44ch] text-ink-muted">{body}</p>
      {children}
    </div>
  );
}
