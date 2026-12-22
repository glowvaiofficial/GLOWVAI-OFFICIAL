/** A figure with its label, for summary rows. Numbers use tabular numerals so columns line up. */
export function Stat({ label, value, hint, tone = "plain" }: { label: string; value: string; hint?: string; tone?: "plain" | "tint" }) {
  return (
    <div className={tone === "tint" ? "rounded-[12px] bg-[#EEF3FF] p-4" : "gp-card p-4"}>
      <p className="text-[13px] leading-snug text-[#44506B]">{label}</p>
      <p className="mt-1 text-[20px] font-bold leading-tight tracking-[-0.01em] tabular-nums text-[#10182C]">{value}</p>
      {hint ? <p className="mt-0.5 text-[12px] leading-snug text-[#5D6680]">{hint}</p> : null}
    </div>
  );
}
