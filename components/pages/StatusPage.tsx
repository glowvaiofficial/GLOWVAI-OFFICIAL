import React from "react";
import Link from "next/link";
import { Art } from "@/components/art/art";
import "@/app/pages-kit.css";

/** "Not found" and error pages. */
export function StatusPage({ id, title, body, children }: { id: string; eyebrow: string; mark: string; title: string; body: string; children?: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="a-sec">
      <div className="gv-page a-pair">
        <div>
          <h1 id={id} className="a-h1">{title}</h1>
          <p className="a-lead mt-6">{body}</p>
          <div className="a-actions">
            {children}
            <Link href="/" className="a-btn">Back to home</Link>
            <Link href="/help" className="a-link">Help</Link>
          </div>
        </div>
        <Art name="sprig" decorative />
      </div>
    </section>
  );
}
