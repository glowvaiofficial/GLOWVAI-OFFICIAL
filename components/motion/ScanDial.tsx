import React from "react";

/**
 * The Glow Ring as line art: concentric measuring circles with tick marks and one bright arc that turns slowly.
 * Decorative only. Plain SVG, no script; the turning stops with reduced motion (see globals.css).
 */
export function ScanDial({ className, tone = "dark" }: { className?: string; tone?: "dark" | "light" }) {
  const line = tone === "dark" ? "#9DC1FF" : "#0057FB";
  return (
    <svg className={className} viewBox="0 0 400 400" aria-hidden="true" focusable="false" fill="none">
      <circle cx="200" cy="200" r="190" stroke={line} strokeOpacity="0.14" />
      <circle cx="200" cy="200" r="150" stroke={line} strokeOpacity="0.22" />
      <circle cx="200" cy="200" r="104" stroke={line} strokeOpacity="0.3" />
      <circle cx="200" cy="200" r="170" stroke={line} strokeOpacity="0.35" strokeWidth="10" strokeDasharray="1.5 9.6" />
      <g className="gv-dial-spin">
        <path d="M200 50 A150 150 0 0 1 350 200" stroke={line} strokeWidth="3" strokeLinecap="round" />
        <circle cx="350" cy="200" r="6" fill={line} />
      </g>
      <g className="gv-dial-spin gv-dial-back">
        <path d="M96 200 A104 104 0 0 1 200 96" stroke={line} strokeOpacity="0.8" strokeWidth="2" strokeLinecap="round" />
        <circle cx="96" cy="200" r="4" fill={line} />
      </g>
    </svg>
  );
}
