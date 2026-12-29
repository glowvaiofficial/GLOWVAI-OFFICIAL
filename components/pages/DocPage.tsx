import React from "react";

/** A long text: a short contents list, then the text in one quiet column. */
export function DocPage({ id, title, updated, draft, sections, children }: { id: string; eyebrow?: string; title: string; updated: string; draft?: boolean; sections: { id: string; title: string }[]; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="a-sec-tight">
      <div className="gv-page">
        <h1 id={id} className="a-h1 max-w-[16ch]">{title}</h1>
        <p className="a-grey mt-5">Last updated: {updated}</p>
        {draft && <p role="note" className="mt-5 max-w-[40em]"><strong>Draft for legal review.</strong> This text is not final until a lawyer has approved it.</p>}
        <div className="a-doc">
          <nav aria-label="On this page">
            <ol>{sections.map((s) => <li key={s.id}><a href={`#${s.id}`}>{s.title}</a></li>)}</ol>
          </nav>
          <div>{children}</div>
        </div>
      </div>
    </section>
  );
}

export function DocSection({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="a-doc-part a-stack">
      <h2 id={`${id}-h`} className="a-h3">{title}</h2>
      {children}
    </section>
  );
}

export function DocList({ items }: { items: React.ReactNode[] }) {
  return <ul className="a-list">{items.map((it, i) => <li key={i}>{it}</li>)}</ul>;
}
