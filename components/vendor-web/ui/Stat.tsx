/** A figure with its label, for summary rows. Numbers use tabular numerals so columns line up. */
export function Stat({ label, value, hint, tone = "plain" }: { label: string; value: string; hint?: string; tone?: "plain" | "tint" }) {
  return (
    <div className={tone === "tint" ? "rounded-[12px] bg-[#EEF3FF] p-4" : "gp-card p-4"}>
      <p className="text-[13px] leading-snug text-[#475569]">{label}</p>
      <p className="mt-1 text-[20px] font-bold leading-tight tracking-[-0.01em] tabular-nums text-[#0F172A]">{value}</p>
      {hint ? <p className="mt-0.5 text-[12px] leading-snug text-[#5D6882]">{hint}</p> : null}
    </div>
  );
}
