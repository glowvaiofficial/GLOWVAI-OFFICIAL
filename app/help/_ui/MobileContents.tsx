import React from "react";
import "./help.css";

/** The contents list of a long document for screens narrower than the sticky side list. */
export function MobileContents({ sections }: { sections: { id: string; title: string }[] }) {
  return (
    <details className="hx-toc gv-pg-card overflow-hidden lg:hidden">
      <summary className="flex min-h-[52px] items-center justify-between gap-4 px-6 font-display font-semibold">
        <span>On this page</span>
        <span aria-hidden="true" className="hx-toc-mark font-mono text-xl text-brand">+</span>
      </summary>
      <nav aria-label="On this page">
        <ol className="border-t border-ink/10 py-2">
          {sections.map((s) => (
            <li key={s.id}>
              <a href={`#${s.id}`} className="flex min-h-11 items-center px-6 text-[15px] text-ink-muted hover:text-brand">
                {s.title}
              </a>
            </li>
          ))}
        </ol>
      </nav>
    </details>
  );
}
