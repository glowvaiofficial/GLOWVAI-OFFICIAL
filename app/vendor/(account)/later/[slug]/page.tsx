"use client";

import Link from "next/link";
import { use } from "react";
import { notFound } from "next/navigation";
import { VendorShell } from "@/components/vendor-web/Shell";
import { BackLink, StateCard } from "@/components/vendor-web/ui/Rows";
import { LATER_ITEMS } from "@/lib/vendor-web/ops/later";

export default function ComingLaterPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const item = LATER_ITEMS.find((i) => i.slug === slug);
  if (!item) notFound();
  return (
    <VendorShell>
      <div className="mx-auto flex max-w-2xl flex-col gap-4">
        <BackLink href="/vendor/profile" label="Profile" />
        <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.01em] sm:text-[30px]">{item.title}</h1>
        <StateCard icon={item.icon} title={item.heading} body={item.body}>
          {item.alt ? (
            <Link href={item.alt.href} className="inline-flex min-h-[48px] items-center rounded-full border border-[#0057FB]/30 px-6 text-[15px] font-semibold text-[#0057FB] hover:bg-[#EAF2FF]">
              {item.alt.label}
            </Link>
          ) : null}
        </StateCard>
      </div>
    </VendorShell>
  );
}
