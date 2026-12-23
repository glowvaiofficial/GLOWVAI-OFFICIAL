"use client";

import { memo, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { EmptyState } from "@/components/vendor-web/ui/EmptyState";
import { Notice } from "@/components/vendor-web/ui/Notice";
import { ErrorState } from "@/components/vendor-web/ui/ErrorState";
import { Skeleton } from "@/components/vendor-web/ui/Skeleton";
import { Button } from "@/components/vendor-web/ui/Button";
import { PageHeader } from "@/components/vendor-web/ui/Card";
import { isVendorApiError } from "@/lib/vendor-web/errors";
import { useVendorMe } from "@/lib/vendor-web/session";
import { acceptOrder } from "@/lib/vendor-web/ops/api";
import { SCREEN_TABS, ordersInScreenTab, screenTabCounts, type ScreenOrderTab } from "@/lib/vendor-web/ops/merge";
import { ORDER_STATE_STYLE, orderStateOf } from "@/lib/vendor-web/ops/orderState";
import { formatRupees, relativeTime } from "@/lib/vendor-web/ops/time";
import type { OpsOrder } from "@/lib/vendor-web/ops/types";
import { useOrders } from "./OrdersProvider";
import { CountdownChip, DeclineSheet, PayChip, PlaceLine, StateChip, ThumbStrip, useNow } from "./FlowParts";
// Returns are only opened from their own view, so the panel loads on demand.
const ReturnsPanel = dynamic(() => import("./ReturnsPanel").then((m) => m.ReturnsPanel), { loading: () => <Skeleton rows={2} /> });

const TAB_TEXT: Record<ScreenOrderTab, string> = { offers: "Offers", preparing: "Preparing", packed: "Packed", completed: "Completed" };

const EMPTY_COPY: Record<ScreenOrderTab, { title: string; body: string }> = {
  offers: { title: "No offers right now", body: "This page rings only while it is open." },
  preparing: { title: "Nothing to prepare", body: "Orders you accept show here until you mark them packed." },
  packed: { title: "No packed orders", body: "Packed orders show here until a rider collects them." },
  completed: { title: "No completed orders yet", body: "Delivered and cancelled orders show here." },
};

const LIST_STALE_CODES = new Set(["ORDER_ALREADY_ASSIGNED", "ORDER_CANCELLED", "NOT_ELIGIBLE", "NOT_FOUND"]);

export function OrdersScreen() {
  const { me } = useVendorMe();
  const { book, loaded, error, loading, refresh, putOrder, dropOrderLocal } = useOrders();
  const [tab, setTab] = useState<ScreenOrderTab>("offers");
  const [showReturns, setShowReturns] = useState(false);
  const [search, setSearch] = useState("");
  const [declining, setDeclining] = useState<OpsOrder | null>(null);
  const [accepting, setAccepting] = useState<string | null>(null);
  const now = useNow(1000);
  const counts = screenTabCounts(book);
  const q = search.trim().toLowerCase();
  const all = ordersInScreenTab(book, tab);
  const rows = q
    ? all.filter((o) => o.reference.toLowerCase().includes(q) || (o.customerFirstName ?? "").toLowerCase().includes(q) || (o.customer?.area ?? "").toLowerCase().includes(q) || o.items.some((i) => i.title.toLowerCase().includes(q) || i.brand.toLowerCase().includes(q)))
    : all;
  const online = me?.isOnline === true;

  // Arrow keys, Home and End move between tabs (roving focus), as a tab list should.
  const onTabKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const i = SCREEN_TABS.indexOf(tab);
    const n = SCREEN_TABS.length;
    const next = e.key === "ArrowRight" ? (i + 1) % n : e.key === "ArrowLeft" ? (i - 1 + n) % n : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : -1;
    if (next < 0) return;
    e.preventDefault();
    setTab(SCREEN_TABS[next]);
    document.getElementById(`tab-${SCREEN_TABS[next]}`)?.focus();
  };

  async function accept(order: OpsOrder) {
    setAccepting(order.orderId);
    try {
      const res = await acceptOrder(order.orderId);
      putOrder(res.order);
    } catch (err) {
      if (isVendorApiError(err) && LIST_STALE_CODES.has(err.code)) refresh();
    } finally {
      setAccepting(null);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <PageHeader
        title={showReturns ? "Returns" : "Orders"}
        aside={
          <Button variant="secondary" className="!min-h-[44px] !px-4" onClick={() => setShowReturns((v) => !v)}>
            {showReturns ? "Back to orders" : "Returns"}
          </Button>
        }
      />

      {error && loaded ? (
        <Notice tone="warning" onRetry={refresh} retrying={loading}>
          Couldn&apos;t refresh · {error}
        </Notice>
      ) : null}

      {showReturns ? (
        <ReturnsPanel />
      ) : (
        <>
          {!online && me ? <p className="text-[14px] leading-5 text-[#44506B]">You are offline, so new offers are not shown. Orders you already accepted still are.</p> : null}

          <div role="tablist" aria-label="Order status" onKeyDown={onTabKey} className="grid grid-cols-4 gap-1.5 rounded-[14px] bg-[#EEF1F7] p-1">
            {SCREEN_TABS.map((t) => {
              const on = tab === t;
              return (
                <button
                  key={t}
                  role="tab"
                  type="button"
                  id={`tab-${t}`}
                  aria-selected={on}
                  tabIndex={on ? 0 : -1}
                  aria-controls="orders-panel"
                  onClick={() => setTab(t)}
                  className={`vw-press flex min-h-[56px] min-w-0 flex-col items-center justify-center gap-1 rounded-[11px] px-1 text-[13px] font-semibold leading-4 ${on ? "bg-white text-[#0B3B8F] shadow-[0_1px_3px_rgba(15,26,51,0.12)]" : "text-[#44506B]"}`}
                >
                  <span className="max-w-full truncate">{TAB_TEXT[t]}</span>
                  {loaded ? (
                    <span className={`min-w-[22px] rounded-full px-1.5 text-[12px] font-bold leading-5 tabular-nums ${on ? "bg-[#0057FB] text-white" : "bg-[#D9E0EC] text-[#334155]"}`}>{counts[t]}</span>
                  ) : (
                    <span className="h-5" />
                  )}
                </button>
              );
            })}
          </div>

          {tab === "packed" ? (
            <Link href="/vendor/orders/ready" className="vw-row-link flex min-h-[52px] items-center justify-between gap-3 rounded-[16px] border border-[#CFE3E2] bg-[#E8F7F6] px-4 text-[15px] font-semibold text-[#0F5F5C]">
              <span>Ready for pickup: codes and handover</span>
              <span aria-hidden="true">&rarr;</span>
            </Link>
          ) : null}

          <input
            type="search"
            aria-label="Search orders"
            placeholder="Search orders or products"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="min-h-[52px] w-full rounded-[12px] border border-[#CBD5E1] bg-white px-4 text-[16px] placeholder:text-[#5D6680]"
          />

          <div id="orders-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="flex flex-col gap-3">
            {!loaded && !error ? <OrderSkeletons /> : null}
            {!loaded && error ? <ErrorState message={error} onRetry={refresh} retrying={loading} /> : null}
            {loaded && rows.length === 0 ? <EmptyState title={q ? "No orders match" : EMPTY_COPY[tab].title} body={q ? "Try the order number, an area or a product name." : EMPTY_COPY[tab].body} /> : null}
            {loaded ? rows.map((o) => <OrderCard key={o.orderId} order={o} now={o.isOffer ? now : Math.floor(now / 60_000) * 60_000} busy={accepting === o.orderId} onAccept={accept} onDecline={setDeclining} />) : null}
          </div>
        </>
      )}

      {declining ? (
        <DeclineSheet
          orderId={declining.orderId}
          reference={declining.reference}
          onClose={() => setDeclining(null)}
          onStale={refresh}
          onDeclined={() => {
            dropOrderLocal(declining.orderId);
            setDeclining(null);
          }}
        />
      ) : null}
    </div>
  );
}

function OrderSkeletons() {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-3">
      <span className="sr-only">Loading orders</span>
      {[0, 1, 2].map((i) => (
        <div key={i} aria-hidden="true" className="flex flex-col gap-3 rounded-[16px] border border-[#E2E7F0] bg-white p-4">
          <div className="flex items-center justify-between">
            <span className="vw-shimmer h-4 w-28 rounded-full" />
            <span className="vw-shimmer h-6 w-24 rounded-full" />
          </div>
          <div className="flex gap-2">
            {[0, 1, 2].map((j) => (
              <span key={j} className="vw-shimmer h-11 w-11 rounded-[10px]" />
            ))}
          </div>
          <span className="vw-shimmer h-3.5 w-2/3 rounded-full" />
          <span className="vw-shimmer h-12 w-full rounded-[12px]" />
        </div>
      ))}
    </div>
  );
}

const detailHref = (o: OpsOrder) => `/vendor/orders/${encodeURIComponent(o.orderId)}`;
const packHref = (o: OpsOrder) => `${detailHref(o)}/pack`;

const OrderCard = memo(function OrderCard({ order, now, busy, onAccept, onDecline }: { order: OpsOrder; now: number; busy: boolean; onAccept: (o: OpsOrder) => void; onDecline: (o: OpsOrder) => void }) {
  const state = orderStateOf(order);
  const open = order.status === "VENDOR_ACCEPTED" || order.status === "PACKED" || order.status === "READY_FOR_PICKUP";
  return (
    <article data-testid="order-card" data-state={state} style={{ borderLeftColor: ORDER_STATE_STYLE[state].accent }} className="flex flex-col gap-3 rounded-[16px] border border-l-4 border-[#E2E7F0] bg-white p-4 shadow-[0_1px_2px_rgba(15,26,51,0.05)]">
      <Link href={open && !order.isOffer ? packHref(order) : detailHref(order)} className="flex flex-col gap-3" aria-label={`Order ${order.reference}, ${order.itemCount} items`}>
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-[16px] font-bold leading-6 tracking-[0.01em] text-[#10182C]">{order.reference}</p>
            <p className="text-[13px] leading-5 text-[#5D6680]">{relativeTime(order.placedAt, now)}</p>
          </div>
          <StateChip state={state} />
        </div>
        <div className="flex items-center justify-between gap-3">
          <ThumbStrip items={order.items} />
          <p className="shrink-0 text-right text-[15px] font-semibold leading-5 tabular-nums text-[#10182C]">
            {order.itemCount} {order.itemCount === 1 ? "item" : "items"} · {formatRupees(order.itemsValue)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <PayChip order={order} />
          <PlaceLine order={order} />
          {order.isOffer && order.offerExpiresAt ? <CountdownChip expiresAt={order.offerExpiresAt} now={now} /> : null}
        </div>
      </Link>
      {order.isOffer ? (
        <div className="flex gap-3">
          <Button loading={busy} className="!min-h-[56px] flex-[3]" onClick={() => onAccept(order)}>
            Accept
          </Button>
          <Button variant="secondary" disabled={busy} className="!min-h-[56px] flex-[2]" onClick={() => onDecline(order)}>
            Decline
          </Button>
        </div>
      ) : state === "PREPARING" ? (
        <ActionLink href={packHref(order)}>Pack</ActionLink>
      ) : state === "PACKED" ? (
        <ActionLink href={packHref(order)}>Mark ready for pickup</ActionLink>
      ) : state === "READY" || state === "RIDER_ASSIGNED" ? (
        <ActionLink href={packHref(order)}>Show pickup code</ActionLink>
      ) : null}
    </article>
  );
});

function ActionLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="vw-press inline-flex min-h-[52px] items-center justify-center rounded-[10px] bg-[#0057FB] px-5 text-[16px] font-semibold text-white hover:bg-[#0046CC]">
      {children}
    </Link>
  );
}
