"use client";

import { useEffect } from "react";

export function ClientRedirect({ href, label }: { href: string; label: string }) {
  useEffect(() => {
    window.location.replace(href);
  }, [href]);

  return (
    <main className="flex min-h-[60vh] flex-col items-center justify-center gap-6 p-8 text-center text-ink-muted">
      <span aria-hidden="true" className="gv-ring gv-breathe block h-14 w-14 rounded-full border-[1.5px] border-brand bg-white" />
      <p className="text-[17px]">
        This page moved.{" "}
        <a className="gv-link-inline rounded font-semibold text-brand underline underline-offset-4 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-brand" href={href}>
          {label}
        </a>
        .
      </p>
    </main>
  );
}
