import type { ChipTone } from "@/lib/vendor-web/copy";

const TONE: Record<ChipTone, { box: string; dot: string }> = {
  ok: { box: "bg-[#E7F7EE] text-[#136C3A]", dot: "bg-[#1E9E57]" },
  warn: { box: "bg-[#EEF3FF] text-[#1E3A8A] ring-1 ring-inset ring-[#0057FB]/20", dot: "bg-[#0057FB]" },
  bad: { box: "bg-[#FDE8E6] text-[#9B2418]", dot: "bg-[#D92D20]" },
  info: { box: "bg-[#EEF4FF] text-[#0B3B8F]", dot: "bg-[#0057FB]" },
  neutral: { box: "bg-[#EEF1F6] text-[#475569]", dot: "bg-[#64748B]" },
};

/** A small status pill. The text carries the meaning; the dot and colour only back it up. */
export function StatusChip({ tone = "neutral", children }: { tone?: ChipTone; children: React.ReactNode }) {
  const t = TONE[tone];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${t.box}`}>
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${t.dot}`} />
      {children}
    </span>
  );
}
