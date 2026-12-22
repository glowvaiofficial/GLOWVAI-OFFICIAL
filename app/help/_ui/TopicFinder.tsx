"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { focusRing } from "@/components/home/shared";
import "./help.css";

export type TopicGroup = { title: string; topics: { title: string; href: string; body: string }[] };

/** Grouped help topics with a filter box. Every link is in the page from the start; typing only hides the others. */
export function TopicFinder({ groups }: { groups: TopicGroup[] }) {
  const [query, setQuery] = useState("");
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const match = (text: string) => words.every((w) => text.toLowerCase().includes(w));
  const shown = groups.map((g) => g.topics.filter((t) => match(`${g.title} ${t.title} ${t.body}`)));
  const count = shown.reduce((n, list) => n + list.length, 0);

  return (
    <>
      <div className="mb-10 max-w-[560px]">
        <label htmlFor="help-search" className="mb-2 block text-sm font-semibold">Search help topics</label>
        <input
          id="help-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="For example: refund, delivery, photo"
          autoComplete="off"
          className="hx-search"
        />
        <p role="status" className="mt-2 min-h-6 text-sm text-ink-muted">
          {words.length === 0 ? "" : count === 0 ? "No topic matches. Write to us below." : `${count} ${count === 1 ? "topic" : "topics"} found`}
        </p>
      </div>
      <div className="space-y-10">
        {groups.map((g, gi) => (
          <div key={g.title} hidden={shown[gi].length === 0}>
            <h3 className="mb-4 font-mono text-xs uppercase tracking-[0.14em] text-ink-muted">{g.title}</h3>
            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {g.topics.map((t) => (
                <li key={t.href} hidden={!shown[gi].includes(t)}>
                  <Link href={t.href} className={`gv-card gv-card-link group flex h-full items-start justify-between gap-4 p-5 ${focusRing}`}>
                    <span>
                      <span className="block font-display text-lg font-semibold">{t.title}</span>
                      <span className="mt-1 block text-ink-muted">{t.body}</span>
                    </span>
                    <ArrowUpRight className="mt-1 h-5 w-5 shrink-0 text-ink-muted transition-colors group-hover:text-brand" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </>
  );
}
