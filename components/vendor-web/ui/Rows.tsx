import Link from "next/link";
import { ChevronLeft, ChevronRight, type LucideProps } from "lucide-react";
import type { ComponentType, ReactNode } from "react";

type Icon = ComponentType<LucideProps>;

/** Small uppercase label above a group of rows (the vendor app's section label). */
export function SectionLabel({ children }: { children: ReactNode }) {
  return <h2 className="px-1 pt-2 text-[12px] font-semibold uppercase tracking-[0.14em] text-[#6B7690]">{children}</h2>;
}

/** Rows grouped in one white card, separated by hairlines. */
export function RowGroup({ children }: { children: ReactNode }) {
  return <div className="vw-card divide-y divide-[#0B1B3F]/[0.08] overflow-hidden rounded-[24px] border border-[#0B1B3F]/[0.09] bg-white">{children}</div>;
}

/** A tappable row: icon, label, optional detail, chevron. */
export function LinkRow({ href, label, detail, icon: Icon }: { href: string; label: string; detail?: string; icon: Icon }) {
  return (
    <Link href={href} className="flex min-h-[60px] items-center gap-4 px-5 py-3 transition-colors hover:bg-[#F4F8FF]">
      <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#F1F6FF] text-[#0057FB]">
        <Icon width={20} height={20} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold text-[#0B1B3F]">{label}</span>
        {detail ? <span className="mt-0.5 block truncate text-[13px] text-[#4F5B76]">{detail}</span> : null}
      </span>
      <ChevronRight aria-hidden="true" width={18} height={18} className="shrink-0 text-[#8A94AB]" />
    </Link>
  );
}

/** A label and value line inside a RowGroup. `mono` is for codes and masked numbers (tabular numerals). */
export function InfoRow({ label, value, mono = false }: { label: string; value?: string | null; mono?: boolean }) {
  const has = !!value;
  return (
    <div className="flex flex-col gap-0.5 px-5 py-3.5 sm:flex-row sm:items-baseline sm:gap-4">
      <dt className="w-44 shrink-0 text-[14px] text-[#4F5B76]">{label}</dt>
      <dd className={`min-w-0 flex-1 break-words text-[15px] font-medium ${has ? "text-[#0B1B3F]" : "text-[#8A94AB]"} ${mono ? "tabular-nums tracking-[0.02em]" : ""}`}>{has ? value : "Not added"}</dd>
    </div>
  );
}

/** Back link used on pages reached from a tab. */
export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="-ml-2 inline-flex min-h-[44px] items-center gap-1 self-start rounded-full px-2 text-[14px] font-semibold text-[#0057FB] hover:bg-[#EAF2FF]">
      <ChevronLeft aria-hidden="true" width={18} height={18} />
      {label}
    </Link>
  );
}

/** Honest empty or "coming later" card: icon, title, body and optional actions. */
export function StateCard({ icon: Icon, title, body, children }: { icon: Icon; title: string; body: string; children?: ReactNode }) {
  return (
    <section className="vw-card flex flex-col items-start gap-3 rounded-[24px] border border-[#0B1B3F]/[0.09] bg-white p-6">
      <span aria-hidden="true" className="gv-ring-soft grid h-12 w-12 place-items-center rounded-full bg-[#F1F6FF] text-[#0057FB]">
        <Icon width={22} height={22} />
      </span>
      <h2 className="text-[18px] font-semibold text-[#0B1B3F]">{title}</h2>
      <p className="max-w-xl text-[15px] leading-relaxed text-[#4F5B76]">{body}</p>
      {children}
    </section>
  );
}
