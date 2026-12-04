"use client";

import { useState } from "react";
import Link from "next/link";
import { EmptyState } from "@/components/vendor-web/ui/EmptyState";
import { Notice } from "@/components/vendor-web/ui/Notice";
import { Skeleton } from "@/components/vendor-web/ui/Skeleton";
import { StatusChip } from "@/components/vendor-web/ui/StatusChip";
import { PageHeader } from "@/components/vendor-web/ui/Card";
import { OrderSteps } from "@/components/vendor-web/ui/OrderSteps";
import { useVendorMe } from "@/lib/vendor-web/session";
import { ORDER_TABS, TAB_LABELS, ordersInTab, tabCounts, type OrderTab } from "@/lib/vendor-web/ops/merge";
import { formatRupees, placedAgoLabel } from "@/lib/vendor-web/ops/time";
import type { OpsOrder } from "@/lib/vendor-web/ops/types";
import { useOrders } from "./OrdersProvider";
import { PickupCodeLine } from "./OrderExtras";
import { ReturnsPanel } from "./ReturnsPanel";

type ScreenTab = OrderTab | "returns";

const EMPTY_COPY: Record<OrderTab, { title: string; body: string }> = {
  offers: { title: "No offers right now", body: "New orders in your area appear here while you are online." },
  preparing: { title: "Nothing to prepare", body: "Orders you accept show here until you mark them packed." },
  packed: { title: "No packed orders", body: "Packed orders show here until you mark them ready for pickup and they are collected." },
  completed: { title: "No completed orders yet", body: "Orders collected for delivery show here." },
  cancelled: { title: "No cancelled orders", body: "Orders cancelled by the customer or GlowVai show here." },
};

export function OrdersScreen() {
  const { me } = useVendorMe();
  const { book, loaded, error, loading, refresh } = useOrders();
  const [tab, setTab] = useState<ScreenTab>("offers");
  const counts = tabCounts(book);
  const [search, setSearch] = useState("");
  const q = search.trim().toLowerCase();
  const all = tab === "returns" ? [] : ordersInTab(book, tab);
  const rows = q
    ? all.filter((o) => o.reference.toLowerCase().includes(q) || (o.customerFirstName ?? "").toLowerCase().includes(q) || o.items.some((i) => i.title.toLowerCase().includes(q) || i.brand.toLowerCase().includes(q)))
    : all;
  const now = Date.now();
  const online = me?.isOnline === true;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Orders" />

      {error && loaded ? (
        <Notice tone="warning" onRetry={refresh} retrying={loading}>
          Couldn&apos;t refresh · {error}
        </Notice>
      ) : null}

      {!online && me ? (
        <p className="text-[14px] text-ink-muted">You are offline, so new offers are not shown. Orders you already accepted still are.</p>
      ) : null}

      <div role="tablist" aria-label="Order status and returns" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {([...ORDER_TABS, "returns"] as ScreenTab[]).map((t) => (
          <button
            key={t}
            role="tab"
            type="button"
            id={`tab-${t}`}
            aria-selected={tab === t}
            aria-controls="orders-panel"
            onClick={() => setTab(t)}
            className={`vw-press min-h-[48px] shrink-0 rounded-full px-5 text-[14px] font-semibold ${
              tab === t ? "bg-[#0057FB] text-white shadow-[0_10px_22px_-12px_rgba(0,87,251,0.7)]" : "border border-[#0F172A]/10 bg-white text-[#0F172A] hover:bg-[#EEF4FF]"
            }`}
          >
            {t === "returns" ? "Returns" : TAB_LABELS[t]}
            {loaded && t !== "returns" ? <span className="ml-2 rounded-full bg-current/15 px-2 py-0.5 text-[12px]">{counts[t]}</span> : null}
          </button>
        ))}
      </div>

      {tab === "packed" ? (
        <Link href="/vendor/orders/ready" className="vw-row-link vw-card flex min-h-[56px] items-center justify-between gap-3 rounded-[20px] border border-[#E2E8F0] bg-white px-5 py-3 text-[15px] font-semibold text-[#0057FB]">
          <span>Ready for pickup: show the pickup code and confirm the handover</span>
          <span aria-hidden="true">&rarr;</span>
        </Link>
      ) : null}

      {tab !== "returns" ? (
        <input
          type="search"
          aria-label="Search orders"
          placeholder="Search by order number, customer name or product"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="min-h-[48px] w-full rounded-xl border border-[#E2E8F0] bg-white px-4 text-[15px]"
        />
      ) : null}

      <div id="orders-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="flex flex-col gap-3">
        {tab === "returns" ? <ReturnsPanel /> : null}
        {tab !== "returns" && !loaded && !error ? <Skeleton lines={3} /> : null}
        {tab !== "returns" && !loaded && error ? (
          <Notice tone="error" onRetry={refresh} retrying={loading}>
            {error}
          </Notice>
        ) : null}
        {tab !== "returns" && loaded && rows.length === 0 ? <EmptyState title={q ? "No orders match" : EMPTY_COPY[tab].title} body={q ? "Try the order number or a product name." : EMPTY_COPY[tab].body} /> : null}
        {tab !== "returns" && loaded
          ? rows.map((o) => <OrderRow key={o.orderId} order={o} tab={tab} now={now} />)
          : null}
      </div>
    </div>
  );
}

function hrefFor(order: OpsOrder, tab: ScreenTab): string {
  if ((tab === "preparing" || tab === "packed") && !order.isOffer) return `/vendor/orders/${encodeURIComponent(order.orderId)}/pack`;
  return `/vendor/orders/${encodeURIComponent(order.orderId)}`;
}

function OrderRow({ order, tab, now }: { order: OpsOrder; tab: ScreenTab; now: number }) {
  const chip =
    tab === "offers" ? (
      <StatusChip tone="info">New offer</StatusChip>
    ) : tab === "preparing" ? (
      <StatusChip tone="warn">Preparing</StatusChip>
    ) : tab === "packed" ? (
      <StatusChip tone="ok">{order.status === "READY_FOR_PICKUP" ? "Ready for pickup" : "Packed"}</StatusChip>
    ) : tab === "cancelled" ? (
      <StatusChip tone="bad">Cancelled</StatusChip>
    ) : (
      <StatusChip>{order.status.replace(/_/g, " ").toLowerCase()}</StatusChip>
    );

  const showCode = tab === "packed" && order.status === "READY_FOR_PICKUP" && !order.isOffer;
  return (
    <div className="flex flex-col gap-2">
    <Link
      href={hrefFor(order, tab)}
      className="vw-row-link vw-card flex flex-col gap-3 rounded-[24px] border border-[#E2E8F0] bg-white p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[16px] font-semibold text-[#0F172A]">
          {order.itemCount} {order.itemCount === 1 ? "item" : "items"} · {formatRupees(order.itemsValue)}
        </span>
        {chip}
      </div>
      <p className="text-[13px] text-[#475569]">
        {tab === "offers" ? placedAgoLabel(order.placedAt, now) : `Order ${order.reference}`}
        {order.customerFirstName ? ` · For ${order.customerFirstName}` : ""}
      </p>
      {tab !== "offers" && tab !== "cancelled" ? <OrderSteps order={order} /> : null}
    </Link>
    {showCode ? <PickupCodeLine orderId={order.orderId} /> : null}
    </div>
  );
}
