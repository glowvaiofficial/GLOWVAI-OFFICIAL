"use client";

import Link from "next/link";
import { Bike, PackageOpen } from "lucide-react";
import { EmptyState } from "@/components/vendor-web/ui/EmptyState";
import { Notice } from "@/components/vendor-web/ui/Notice";
import { Skeleton } from "@/components/vendor-web/ui/Skeleton";
import { StatusChip } from "@/components/vendor-web/ui/StatusChip";
import { BackLink } from "@/components/vendor-web/ui/Rows";
import { ordersInTab } from "@/lib/vendor-web/ops/merge";
import { formatRupees, minutesAgo } from "@/lib/vendor-web/ops/time";
import { useOrders } from "./OrdersProvider";
import { PickupPanel } from "./OrderExtras";

/** Packed orders waiting for GlowVai's delivery partner. Ready orders show their pickup code and the handover check. */
export function ReadyPickupScreen() {
  const { book, loaded, error, loading, refresh } = useOrders();
  const waiting = ordersInTab(book, "packed").sort((a, b) => (a.packedAt ?? a.updatedAt) - (b.packedAt ?? b.updatedAt));
  const now = Date.now();

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <BackLink href="/vendor/orders" label="Orders" />
      <div>
        <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.01em] text-[#0B1B3F] sm:text-[30px]">Ready for pickup</h1>
        {loaded ? <p className="mt-1 text-[14px] text-[#4F5B76]">{waiting.length} waiting</p> : null}
      </div>

      {error && loaded ? (
        <Notice tone="warning" onRetry={refresh} retrying={loading}>
          Couldn&apos;t refresh · {error}
        </Notice>
      ) : null}

      <section className="vw-card flex items-start gap-4 rounded-[24px] border border-[#0B1B3F]/[0.09] bg-white p-5">
        <span aria-hidden="true" className="gv-ring-soft grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#F1F6FF] text-[#0057FB]">
          <Bike width={22} height={22} />
        </span>
        <div className="min-w-0">
          <h2 className="text-[17px] font-semibold text-[#0B1B3F]">GlowVai assigns the delivery partner</h2>
          <p className="mt-1 text-[14px] leading-relaxed text-[#4F5B76]">
            Keep each packed order together with its reference on it. When the delivery partner arrives, match the reference and the pickup code before you hand it over.
          </p>
        </div>
      </section>

      {!loaded && !error ? <Skeleton lines={3} /> : null}
      {!loaded && error ? (
        <Notice tone="error" onRetry={refresh} retrying={loading}>
          {error}
        </Notice>
      ) : null}
      {loaded && waiting.length === 0 ? (
        <EmptyState title="No packed orders waiting" body="Orders you mark as packed wait here until GlowVai's delivery partner picks them up." />
      ) : null}

      {loaded
        ? waiting.map((o) => {
            const ready = o.status === "READY_FOR_PICKUP";
            return (
              <article key={o.orderId} className="flex flex-col gap-3">
                <div className="vw-card flex flex-wrap items-center justify-between gap-3 rounded-[24px] border border-[#0B1B3F]/[0.09] bg-white p-5">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-[16px] font-semibold text-[#0B1B3F]">
                      <PackageOpen aria-hidden="true" width={18} height={18} className="text-[#0057FB]" />
                      <span className="tabular-nums tracking-[0.02em]">Order {o.reference}</span>
                    </p>
                    <p className="mt-1 text-[13px] text-[#4F5B76]">
                      {o.itemCount} {o.itemCount === 1 ? "item" : "items"} · {formatRupees(o.itemsValue)}
                      {o.packedAt ? ` · packed ${minutesAgo(o.packedAt, now)} min ago` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusChip tone={ready ? "ok" : "warn"}>{ready ? "Ready for pickup" : "Packed"}</StatusChip>
                    {!ready ? (
                      <Link href={`/vendor/orders/${encodeURIComponent(o.orderId)}/pack`} className="inline-flex min-h-[48px] items-center rounded-full bg-[#0057FB] px-5 text-[14px] font-semibold text-white">
                        Mark ready
                      </Link>
                    ) : null}
                  </div>
                </div>
                {ready ? <PickupPanel orderId={o.orderId} /> : null}
              </article>
            );
          })
        : null}
    </div>
  );
}
