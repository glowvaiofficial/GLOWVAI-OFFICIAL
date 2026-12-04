import { Inbox, type LucideProps } from "lucide-react";
import type { ComponentType, ReactNode } from "react";

/**
 * Shown when a list or section has nothing yet: an icon, one line of text and the next action.
 * `title` is the line; `body` is optional detail; `action` is a button or link.
 */
export function EmptyState({ title, body, action, icon: Icon = Inbox }: { title: string; body?: string; action?: ReactNode; icon?: ComponentType<LucideProps> }) {
  return (
    <div className="flex flex-col items-center rounded-[16px] border border-dashed border-[#C7D8FF] bg-white px-6 py-9 text-center">
      <span aria-hidden="true" className="mb-3 grid h-12 w-12 place-items-center rounded-full bg-[#EEF3FF] text-[#0057FB]">
        <Icon width={22} height={22} />
      </span>
      <p className="text-[16px] font-semibold text-[#0F172A]">{title}</p>
      {body ? <p className="mx-auto mt-1 max-w-md text-[14px] leading-relaxed text-[#475569]">{body}</p> : null}
      {action ? <div className="mt-4 flex justify-center">{action}</div> : null}
    </div>
  );
}
