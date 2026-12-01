import type { ReactNode } from "react";

/** White card with a hairline border and a soft lift. `title` is an optional heading inside it. */
export function Card({ title, description, children, className = "", id }: { title?: string; description?: string; children: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={`vw-card rounded-[24px] border border-[#0B1B3F]/[0.09] bg-white p-5 sm:p-6 ${className}`.trim()}>
      {title ? <h2 className="text-[17px] font-semibold tracking-[-0.005em] text-[#0B1B3F]">{title}</h2> : null}
      {description ? <p className="mt-1 text-[14px] leading-relaxed text-[#4F5B76]">{description}</p> : null}
      <div className={title || description ? "mt-4" : ""}>{children}</div>
    </section>
  );
}

/** Page heading used by every store screen: one h1, an optional one-line subtitle and an optional right-hand slot. */
export function PageHeader({ title, subtitle, aside }: { title: string; subtitle?: string; aside?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.01em] text-[#0B1B3F] sm:text-[30px]">{title}</h1>
        {subtitle ? <p className="mt-1 text-[14px] leading-relaxed text-[#4F5B76]">{subtitle}</p> : null}
      </div>
      {aside ? <div className="shrink-0">{aside}</div> : null}
    </div>
  );
}
