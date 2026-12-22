import React from "react";
import { AlertCircle } from "lucide-react";

/** The three real steps of the flow. Nothing here moves on its own. */
export function Steps({ current }: { current: 1 | 2 | 3 }) {
  return (
    <ol className="flex flex-wrap items-center gap-x-2 gap-y-2" aria-label="Steps">
      {["Photo", "Details", "Report"].map((label, i) => {
        const n = i + 1;
        const on = n === current;
        return (
          <li key={label} aria-current={on ? "step" : undefined} className="flex items-center gap-2">
            {i > 0 && <span aria-hidden="true" className="gv-hairline h-px w-5 sm:w-10" />}
            <span aria-hidden="true" className={`inline-flex h-8 w-8 items-center justify-center rounded-full text-[13px] font-semibold ${on ? "bg-brand text-white gv-ring" : n < current ? "bg-brand/10 text-brand" : "bg-white text-ink-muted gv-ring-soft"}`}>
              {n}
            </span>
            <span className={`text-sm ${on ? "font-semibold text-ink" : "text-ink-muted"}`}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function AlertBadge() {
  return (
    <span aria-hidden="true" className="gv-ring-soft mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-white">
      <AlertCircle className="h-7 w-7 text-[#9B1C1C]" />
    </span>
  );
}

/** Tick ring and turning arc around the camera guide. Keeps clear of the face. Decorative only. */
export function LensRing({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 400 400" aria-hidden="true" focusable="false" fill="none">
      <circle cx="200" cy="200" r="168" stroke="#9DC1FF" strokeOpacity="0.55" strokeWidth="10" strokeDasharray="1.5 9.6" />
      <g className="gv-dial-spin">
        <path d="M200 40 A160 160 0 0 1 360 200" stroke="#9DC1FF" strokeWidth="3" strokeLinecap="round" />
        <circle cx="360" cy="200" r="5" fill="#9DC1FF" />
      </g>
    </svg>
  );
}

/** A score ring: the number in the middle, the arc is the share out of 100. */
export function ScoreRing({ value, size, stroke, big, onNight }: { value: number; size: number; stroke: number; big?: boolean; onNight?: boolean }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div aria-hidden="true" className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={onNight ? "rgba(157,193,255,0.22)" : "rgba(0,87,251,0.1)"} strokeWidth={stroke} />
        <circle
          className="fa-arc"
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={onNight ? "#9DC1FF" : "#0057FB"}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct / 100)}
          style={{ "--fa-c": c } as React.CSSProperties}
        />
      </svg>
      <span className={`absolute inset-0 flex items-center justify-center font-semibold tabular-nums ${big ? "text-[clamp(3.25rem,2.5rem+4vw,4.5rem)] tracking-[-0.05em] text-white" : "text-xl text-ink"}`}>{value}</span>
    </div>
  );
}
