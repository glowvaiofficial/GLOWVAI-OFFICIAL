"use client";

import React, { useEffect, useState } from "react";

/**
 * Phone-only bar that appears once the block with id `watchId` has scrolled above the screen.
 * While it is off screen it is inert, so nothing inside it can be focused.
 */
export function StickyActionBar({ watchId, children }: { watchId: string; children: React.ReactNode }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const target = document.getElementById(watchId);
    if (!target || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => {
      // Show the bar once the block is above the screen, not while it is still below.
      setVisible(!entry.isIntersecting && entry.boundingClientRect.top < 0);
    });
    io.observe(target);
    return () => io.disconnect();
  }, [watchId]);

  return (
    <div
      aria-hidden={!visible}
      ref={(el) => {
        if (el) el.inert = !visible;
      }}
      className={`fixed inset-x-0 bottom-0 z-[60] rounded-t-[24px] border-t border-brand/15 bg-white/95 shadow-[0_-10px_28px_-12px_rgba(20,40,110,0.25)] backdrop-blur transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none md:hidden ${
        visible ? "translate-y-0" : "translate-y-full"
      }`}
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="flex min-h-[72px] items-center justify-between gap-4 px-[var(--gv-gutter)]">{children}</div>
    </div>
  );
}
