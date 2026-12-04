"use client";

import Link from "next/link";
import { TriangleAlert } from "lucide-react";

// The last safety net for the store pages: a plain message and a way forward. The error itself is never shown.
export default function VendorError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main id="main" className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center gap-3 px-6 text-center">
      <span aria-hidden="true" className="grid h-14 w-14 place-items-center rounded-full bg-[#FDEEEF] text-[#C33A48]">
        <TriangleAlert width={26} height={26} />
      </span>
      <h1 className="text-[22px] font-bold tracking-[-0.02em] text-[#0F172A]">Something went wrong</h1>
      <p className="text-[15px] leading-relaxed text-[#475569]">This page could not be shown. Try again. If it keeps happening, contact support.</p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        <button type="button" onClick={() => reset()} className="vw-press inline-flex min-h-[48px] items-center justify-center rounded-[10px] bg-[#0057FB] px-6 text-[15px] font-semibold text-white hover:bg-[#0046CC]">
          Try again
        </button>
        <Link href="/vendor/support" className="vw-press inline-flex min-h-[48px] items-center justify-center rounded-[10px] border border-[#CBD5E1] bg-white px-6 text-[15px] font-semibold text-[#0F1A33]">
          Contact support
        </Link>
      </div>
    </main>
  );
}
