import type { ReactNode } from "react";

/** White card with a hairline border and a soft lift. `title` is an optional heading inside it. */
export function Card({ title, description, children, className = "", id }: { title?: string; description?: string; children: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={`gp-card p-4 sm:p-5 ${className}`.trim()}>
      {title ? <h2 className="text-[16px] font-bold tracking-[-0.01em] text-[var(--gp-ink)]">{title}</h2> : null}
      {description ? <p className="mt-0.5 text-[13px] leading-snug text-[var(--gp-muted)]">{description}</p> : null}
      <div className={title || description ? "mt-4" : ""}>{children}</div>
    </section>
  );
}

/** Page heading used by every store screen: one h1, an optional one-line subtitle and an optional right-hand slot. */
export function PageHeader({ title, subtitle, aside }: { title: string; subtitle?: string; aside?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-[22px] font-bold leading-tight tracking-[-0.02em] text-[var(--gp-ink)] sm:text-[26px]">{title}</h1>
        {subtitle ? <p className="mt-0.5 text-[13px] leading-snug text-[var(--gp-muted)]">{subtitle}</p> : null}
      </div>
      {aside ? <div className="shrink-0">{aside}</div> : null}
    </div>
  );
}
