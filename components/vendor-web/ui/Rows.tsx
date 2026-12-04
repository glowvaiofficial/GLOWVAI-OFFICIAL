import Link from "next/link";
import { ChevronLeft, ChevronRight, type LucideProps } from "lucide-react";
import type { ComponentType, ReactNode } from "react";

type Icon = ComponentType<LucideProps>;

/** Small uppercase label above a group of rows (the vendor app's section label). */
export function SectionLabel({ children }: { children: ReactNode }) {
  return <h2 className="px-1 pt-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-[#5D6882]">{children}</h2>;
}

/** Rows grouped in one white card, separated by hairlines. */
export function RowGroup({ children }: { children: ReactNode }) {
  return <div className="gp-card divide-y divide-[#E4E9F2] overflow-hidden">{children}</div>;
}

/** A tappable row: icon, label, optional detail, chevron. */
export function LinkRow({ href, label, detail, icon: Icon }: { href: string; label: string; detail?: string; icon: Icon }) {
  return (
    <Link href={href} className="flex min-h-[60px] items-center gap-4 px-4 py-2.5 transition-colors hover:bg-[#F4F6FA]">
      <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px] bg-[#EEF3FF] text-[#0057FB]">
        <Icon width={20} height={20} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold text-[#0F172A]">{label}</span>
        {detail ? <span className="mt-0.5 block truncate text-[13px] text-[#475569]">{detail}</span> : null}
      </span>
      <ChevronRight aria-hidden="true" width={18} height={18} className="shrink-0 text-[#64748B]" />
    </Link>
  );
}

/** A label and value line inside a RowGroup. `mono` is for codes and masked numbers (tabular numerals). */
export function InfoRow({ label, value, mono = false }: { label: string; value?: string | null; mono?: boolean }) {
  const has = !!value;
  return (
    <div className="flex flex-col gap-0.5 px-4 py-3 sm:flex-row sm:items-baseline sm:gap-4">
      <dt className="w-44 shrink-0 text-[14px] text-[#475569]">{label}</dt>
      <dd className={`min-w-0 flex-1 break-words text-[15px] font-medium ${has ? "text-[#0F172A]" : "text-[#64748B]"} ${mono ? "tabular-nums tracking-[0.02em]" : ""}`}>{has ? value : "Not added"}</dd>
    </div>
  );
}

/** Back link used on pages reached from a tab. */
export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="-ml-2 inline-flex min-h-[44px] items-center gap-1 self-start rounded-full px-2 text-[14px] font-semibold text-[#0057FB] hover:bg-[#EEF4FF]">
      <ChevronLeft aria-hidden="true" width={18} height={18} />
      {label}
    </Link>
  );
}

/** Honest empty or "coming later" card: icon, title, body and optional actions. */
export function StateCard({ icon: Icon, title, body, children }: { icon: Icon; title: string; body: string; children?: ReactNode }) {
  return (
    <section className="gp-card flex flex-col items-start gap-2.5 p-5">
      <span aria-hidden="true" className="gp-ring h-12 w-12 text-[#0057FB]">
        <Icon width={22} height={22} />
      </span>
      <h2 className="text-[16px] font-bold text-[#0F172A]">{title}</h2>
      <p className="max-w-xl text-[15px] leading-relaxed text-[#475569]">{body}</p>
      {children}
    </section>
  );
}
