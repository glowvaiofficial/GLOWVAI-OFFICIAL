"use client";

import React, { useState } from "react";
import { focusRing } from "@/components/home/shared";
import "./help.css";

export type FaqGroup = { id: string; title: string; items: { question: string; answer: string }[] };

/** Grouped questions with a filter box. All questions and answers stay in the page; typing only hides the others. */
export function FaqList({ groups }: { groups: FaqGroup[] }) {
  const [query, setQuery] = useState("");
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const match = (text: string) => words.every((w) => text.toLowerCase().includes(w));
  const shown = groups.map((g) => g.items.filter((i) => match(`${g.title} ${i.question} ${i.answer}`)));
  const count = shown.reduce((n, list) => n + list.length, 0);

  return (
    <div className="mx-auto max-w-[860px]">
      <label htmlFor="faq-search" className="mb-2 block text-sm font-semibold">Search questions</label>
      <input
        id="faq-search"
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="For example: delivery, photo, refund"
        autoComplete="off"
        className="hx-search"
      />
      <p role="status" className="mt-2 min-h-6 text-sm text-ink-muted">
        {words.length === 0 ? "" : count === 0 ? "No question matches. Contact us below." : `${count} ${count === 1 ? "question" : "questions"} found`}
      </p>
      <div className="mt-6 space-y-10">
        {groups.map((g, gi) => (
          <div key={g.id} id={g.id} hidden={shown[gi].length === 0} className="scroll-mt-28">
            <h3 className="mb-4 font-display text-xl font-semibold">{g.title}</h3>
            <ul className="space-y-3">
              {g.items.map((item, i) => (
                <li key={item.question} hidden={!shown[gi].includes(item)}>
                  <details className="gv-acc group gv-card" open={gi === 0 && i === 0 ? true : undefined}>
                    <summary className={`flex cursor-pointer list-none items-center justify-between gap-5 rounded-[24px] p-5 font-display text-lg font-semibold ${focusRing}`}>
                      <span>{item.question}</span>
                      <span aria-hidden="true" className="gv-acc-icon inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand/[0.08] font-mono text-xl text-brand">+</span>
                    </summary>
                    <p className="max-w-[62ch] px-5 pb-6 text-[17px] leading-relaxed text-ink-muted">{item.answer}</p>
                  </details>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
