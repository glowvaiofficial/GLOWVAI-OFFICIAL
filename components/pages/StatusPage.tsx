import React from "react";
import Link from "next/link";
import { focusRing, pillCta, pillGhost } from "@/components/home/shared";

/** Calm ring graphic: three concentric glow rings around a round lens with a short mark inside. */
export function StatusRings({ mark }: { mark: string }) {
  return (
    <div aria-hidden="true" className="relative mx-auto flex h-[220px] w-[220px] items-center justify-center sm:h-[260px] sm:w-[260px]">
      <span className="absolute inset-0 rounded-full border border-brand/10" />
      <span className="absolute inset-[22px] rounded-full border border-brand/20 bg-[radial-gradient(circle,rgba(20,71,230,0.07),rgba(20,71,230,0)_70%)]" />
      <span className="gv-ring gv-breathe relative flex h-[132px] w-[132px] items-center justify-center rounded-full bg-white sm:h-[152px] sm:w-[152px]">
        <span className="font-display text-[2.25rem] font-semibold tracking-[-0.04em] text-brand sm:text-[2.6rem] [font-feature-settings:'tnum']">{mark}</span>
      </span>
    </div>
  );
}

const links = [
  { href: "/face-analysis", label: "Free face scan" },
  { href: "/shop", label: "Shop" },
  { href: "/help", label: "Help" },
];

export function StatusPage({
  id,
  eyebrow,
  mark,
  title,
  body,
  children,
}: {
  id: string;
  eyebrow: string;
  mark: string;
  title: string;
  body: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="gv-hero bg-paper text-ink">
      <span aria-hidden="true" className="gv-lens" />
      <section aria-labelledby={id} className="mx-auto flex min-h-[70vh] max-w-[720px] flex-col items-center justify-center px-5 py-14 text-center sm:py-20">
        <StatusRings mark={mark} />
        <p className="mt-8 font-mono text-xs uppercase tracking-[0.14em] text-ink-muted">{eyebrow}</p>
        <h1 id={id} className="mt-3 font-display text-[clamp(2rem,1.4rem+3vw,3.25rem)] font-semibold leading-[1.05] tracking-[-0.03em]">
          {title}
        </h1>
        <p className="mt-4 max-w-[46ch] text-[clamp(1rem,0.95rem+0.3vw,1.1875rem)] leading-[1.55] text-ink-muted">{body}</p>
        <div className="mt-8 flex w-full flex-col items-stretch justify-center gap-3 sm:w-auto sm:flex-row">
          {children}
          <Link href="/" className={children ? pillGhost + " min-h-[52px] px-7" : pillCta}>
            Back to home
          </Link>
        </div>
        <ul className="mt-8 flex flex-wrap items-center justify-center gap-2">
          {links.map((l) => (
            <li key={l.href}>
              <Link href={l.href} className={`inline-flex min-h-11 items-center rounded-full bg-brand/[0.07] px-4 text-[0.9375rem] font-medium text-ink hover:bg-brand/[0.12] ${focusRing}`}>
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
