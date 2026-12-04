"use client";

import Link from "next/link";
import { PackageOpen } from "lucide-react";
import { EmptyState } from "@/components/vendor-web/ui/EmptyState";
import { Notice } from "@/components/vendor-web/ui/Notice";
import { Skeleton } from "@/components/vendor-web/ui/Skeleton";
import { BackLink } from "@/components/vendor-web/ui/Rows";
import { ordersInTab } from "@/lib/vendor-web/ops/merge";
import { orderStateOf } from "@/lib/vendor-web/ops/orderState";
import { formatRupees, minutesAgo } from "@/lib/vendor-web/ops/time";
import { useOrders } from "./OrdersProvider";
import { DispatchCard, PayChip, PlaceLine, StateChip, ThumbStrip } from "./FlowParts";
import { PickupCodeCard } from "./PickupCard";

/** Packed orders waiting for a rider. Each one is a real card: items, rider status and, once ready, the pickup code. */
export function ReadyPickupScreen() {
  const { book, loaded, error, loading, refresh } = useOrders();
  const waiting = ordersInTab(book, "packed").sort((a, b) => (a.packedAt ?? a.updatedAt) - (b.packedAt ?? b.updatedAt));
  const now = Date.now();

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-3">
      <BackLink href="/vendor/orders" label="Orders" />
      <div>
        <h1 className="text-[22px] font-bold leading-7 tracking-[-0.02em] text-[#0F1A33] sm:text-[26px]">Ready for pickup</h1>
        {loaded ? (
          <p className="text-[14px] leading-5 text-[#475569]">
            {waiting.length} {waiting.length === 1 ? "order" : "orders"} waiting for a rider
          </p>
        ) : null}
      </div>

      {error && loaded ? (
        <Notice tone="warning" onRetry={refresh} retrying={loading}>
          Couldn&apos;t refresh · {error}
        </Notice>
      ) : null}

      {!loaded && !error ? <Skeleton rows={3} /> : null}
      {!loaded && error ? (
        <Notice tone="error" onRetry={refresh} retrying={loading}>
          {error}
        </Notice>
      ) : null}
      {loaded && waiting.length === 0 ? <EmptyState title="No packed orders waiting" body="Orders you mark as packed wait here until a rider picks them up." /> : null}

      {loaded
        ? waiting.map((o) => {
            const ready = o.status === "READY_FOR_PICKUP";
            return (
              <article key={o.orderId} data-testid="ready-card" className="flex flex-col gap-3">
                <div className="flex flex-col gap-3 rounded-[16px] border border-[#E4E9F2] bg-white p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 text-[16px] font-bold leading-6 tabular-nums text-[#0F172A]">
                        <PackageOpen aria-hidden="true" width={18} height={18} className="shrink-0 text-[#0F8B87]" />
                        {o.reference}
                      </p>
                      <p className="text-[13px] leading-5 text-[#64748B]">{o.packedAt ? `Packed ${minutesAgo(o.packedAt, now)} min ago` : "Packed"}</p>
                    </div>
                    <StateChip state={orderStateOf(o)} />
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <ThumbStrip items={o.items} />
                    <p className="shrink-0 text-right text-[15px] font-semibold leading-5 tabular-nums text-[#0F172A]">
                      {o.itemCount} {o.itemCount === 1 ? "item" : "items"} · {formatRupees(o.itemsValue)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    <PayChip order={o} />
                    <PlaceLine order={o} />
                  </div>
                  {!ready ? (
                    <Link href={`/vendor/orders/${encodeURIComponent(o.orderId)}/pack`} className="vw-press inline-flex min-h-[48px] items-center justify-center rounded-[10px] bg-[#0057FB] px-5 text-[15px] font-semibold text-white hover:bg-[#0046CC]">
                      Mark ready for pickup
                    </Link>
                  ) : null}
                </div>
                {ready ? <DispatchCard order={o} /> : null}
                {ready ? <PickupCodeCard orderId={o.orderId} reference={o.reference} /> : null}
              </article>
            );
          })
        : null}
    </div>
  );
}
