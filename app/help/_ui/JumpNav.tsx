import React from "react";
import "./help.css";

/** Short contents list under a page header: plain anchor chips, no script. */
export function JumpNav({ items }: { items: { id: string; title: string }[] }) {
  return (
    <nav aria-label="On this page" className="gv-page pb-2">
      <ul className="hx-jump">
        {items.map((s) => (
          <li key={s.id}>
            <a href={`#${s.id}`}>{s.title}</a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
