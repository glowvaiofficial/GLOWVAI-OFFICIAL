"use client";

import React, { useEffect, useState } from "react";
import { focusRing } from "@/components/home/shared";

/** Sticky table of contents for long reading pages. The section being read is marked with aria-current. */
export function DocToc({ sections }: { sections: { id: string; title: string }[] }) {
  const [active, setActive] = useState<string>(sections[0]?.id ?? "");

  useEffect(() => {
    const els = sections.map((s) => document.getElementById(s.id)).filter((e): e is HTMLElement => !!e);
    if (!els.length || typeof IntersectionObserver === "undefined") return;
    const seen = new Map<string, number>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target.id, e.isIntersecting ? e.boundingClientRect.top : Infinity);
        let best = "";
        let bestTop = Infinity;
        seen.forEach((top, id) => {
          if (top !== Infinity && top < bestTop) {
            best = id;
            bestTop = top;
          }
        });
        if (best) setActive(best);
      },
      { rootMargin: "-100px 0px -60% 0px" }
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [sections]);

  return (
    <nav aria-label="On this page" className="gv-toc hidden lg:sticky lg:top-[96px] lg:col-span-3 lg:block lg:max-h-[calc(100vh-112px)] lg:overflow-y-auto lg:px-1.5 lg:py-1">
      <p className="mb-3 font-mono text-xs uppercase tracking-[0.12em] text-ink-muted">On this page</p>
      <ol className="-ml-px space-y-1 border-l border-brand/20">
        {sections.map((s) => (
          <li key={s.id}>
            <a
              href={`#${s.id}`}
              aria-current={active === s.id ? "true" : undefined}
              className={`-ml-px flex min-h-11 items-center rounded-r border-l-2 border-transparent py-1.5 pl-4 text-[15px] leading-snug text-ink-muted transition-colors duration-200 hover:text-ink ${focusRing}`}
            >
              {s.title}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
