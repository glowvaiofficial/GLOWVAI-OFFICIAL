import React from "react";
import Image from "next/image";
import { cn, getAssetPath } from "@/lib/utils";
import type { ArtSlotConfig } from "@/config/hero-art";

type Tone = "paper" | "deep" | "ink";
type Pad = "tight" | "md" | "open";

export function Section({
  id,
  tone = "paper",
  pad = "md",
  className,
  children,
  labelledBy,
  bleed = false,
}: {
  id?: string;
  tone?: Tone;
  pad?: Pad;
  className?: string;
  children: React.ReactNode;
  labelledBy?: string;
  bleed?: boolean;
}) {
  return (
    <section
      id={id}
      aria-labelledby={labelledBy}
      className={cn(
        "scroll-mt-20",
        pad === "tight" && "py-12 sm:py-16 lg:py-20",
        pad === "md" && "py-16 sm:py-20 lg:py-28",
        pad === "open" && "py-24 sm:py-32 lg:py-44",
        tone === "paper" && "gv-tone-paper",
        tone === "deep" && "gv-tone-deep",
        tone === "ink" && "gv-tone-ink",
        className
      )}
    >
      {bleed ? children : <div className="gv-page">{children}</div>}
    </section>
  );
}

// Small mono label. Used on two sections only.
export function Eyebrow({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <p className={cn("font-mono text-xs uppercase tracking-[0.12em] text-ink-muted", className)}>{children}</p>
  );
}

export function SectionTitle({
  id,
  children,
  className,
  tone = "light",
}: {
  id: string;
  children: React.ReactNode;
  className?: string;
  tone?: "light" | "dark";
}) {
  return (
    <h2
      id={id}
      className={cn(
        "font-display font-semibold text-[clamp(1.875rem,1.3rem+2.4vw,3rem)] leading-[1.08] tracking-[-0.02em]",
        tone === "dark" ? "text-white" : "text-ink",
        className
      )}
    >
      {children}
    </h2>
  );
}

export const focusRing =
  "focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-brand";

/**
 * A picture slot with a calm fallback. When `art.src` is null the frame shows a soft blue glow, so a missing image never leaves a hole.
 * The frame (radius, size) comes from `className`; the picture fills it.
 */
export function ArtSlot({
  art,
  sizes,
  className,
  imgClassName,
  priority = false,
}: {
  art: ArtSlotConfig;
  sizes: string;
  className?: string;
  imgClassName?: string;
  priority?: boolean;
}) {
  return (
    <div className={cn("relative overflow-hidden bg-[radial-gradient(circle_at_30%_25%,#ffffff,#DCE5FF_70%)]", className)}>
      {art.src ? (
        <Image
          src={getAssetPath(art.src)}
          alt={art.alt}
          fill
          sizes={sizes}
          priority={priority}
          style={{ objectPosition: art.position }}
          className={cn("object-cover", imgClassName)}
        />
      ) : (
        <span role="img" aria-label={art.alt} className="absolute inset-0" />
      )}
    </div>
  );
}

/** A thin glowing ring with a number in it: the node of the page's story thread. */
export function RingNode({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white font-mono text-xs font-medium text-brand gv-ring-soft gv-breathe [font-feature-settings:'tnum']",
        className
      )}
    >
      {children}
    </span>
  );
}

/**
 * Chapter marker for the story the page tells: scan, understand, routine, doorstep.
 * A thread comes down into the ring from the section above, then a hairline runs off to the right.
 */
export function ChapterMark({ n, label, className }: { n: string; label: string; className?: string }) {
  return (
    <div className={cn("relative mb-8 sm:mb-10 flex items-center gap-3", className)}>
      <span aria-hidden="true" className="gv-thread absolute left-[18px] -top-12 h-12 w-px sm:-top-16 sm:h-16" />
      <RingNode>{n}</RingNode>
      <p className="font-mono text-xs uppercase tracking-[0.14em] text-ink-muted">
        <span className="sr-only">Step {n}: </span>
        {label}
      </p>
      <span aria-hidden="true" className="gv-hairline h-px flex-1 max-w-[220px]" />
    </div>
  );
}

export const pillCta =
  "inline-flex min-h-[52px] items-center justify-center gap-2.5 rounded-full bg-brand px-7 text-[1.0625rem] font-semibold text-white transition-colors duration-200 hover:bg-brand-dark active:translate-y-px focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-[3px] focus-visible:outline-brand";
export const pillGhost =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-ink/15 bg-white/80 px-5 text-[0.9375rem] font-medium text-ink transition-colors duration-200 hover:border-brand hover:text-brand focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-brand";
export const chipClass =
  "inline-flex items-center rounded-full bg-brand/[0.07] px-3 py-1 text-[13px] font-medium text-ink";
