"use client";

import Link from "next/link";
import { use } from "react";
import { notFound } from "next/navigation";
import { VendorShell } from "@/components/vendor-web/Shell";
import { PageHeader } from "@/components/vendor-web/ui/Card";
import { BackLink, StateCard } from "@/components/vendor-web/ui/Rows";
import { StatusChip } from "@/components/vendor-web/ui/StatusChip";
import { LATER_ITEMS } from "@/lib/vendor-web/ops/later";

export default function ComingLaterPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const item = LATER_ITEMS.find((i) => i.slug === slug);
  if (!item) notFound();
  return (
    <VendorShell>
      <div className="flex flex-col gap-4">
        <BackLink href="/vendor/profile" label="Profile" />
        <PageHeader title={item.title} aside={<StatusChip tone="neutral">Not available yet</StatusChip>} />
        <StateCard icon={item.icon} title={item.heading} body={item.body}>
          {item.alt ? (
            <Link href={item.alt.href} className="vw-press mt-1 inline-flex min-h-[48px] items-center rounded-[10px] border border-[#CBD5E1] bg-white px-5 text-[15px] font-semibold text-[#0057FB] hover:bg-[#EEF4FF]">
              {item.alt.label}
            </Link>
          ) : null}
        </StateCard>
      </div>
    </VendorShell>
  );
}
