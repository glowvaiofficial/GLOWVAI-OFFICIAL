import type { ReactNode } from "react";

/** Shown when a list or section has nothing yet. `action` is an optional button or link. */
export function EmptyState({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="rounded-[24px] border border-dashed border-[#0057FB]/25 bg-white/70 px-6 py-10 text-center">
      <span aria-hidden="true" className="gv-ring-soft mx-auto mb-4 grid h-12 w-12 place-items-center rounded-full bg-[#EEF4FF]">
        <span className="h-4 w-4 rounded-full border-2 border-[#0057FB]/60" />
      </span>
      <p className="text-[16px] font-semibold text-[#0F172A]">{title}</p>
      {body ? <p className="mx-auto mt-1.5 max-w-md text-[14px] leading-relaxed text-[#475569]">{body}</p> : null}
      {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
    </div>
  );
}
