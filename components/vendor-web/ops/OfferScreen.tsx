"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, X } from "lucide-react";
import { Button } from "@/components/vendor-web/ui/Button";
import { Card } from "@/components/vendor-web/ui/Card";
import { EmptyState } from "@/components/vendor-web/ui/EmptyState";
import { Notice } from "@/components/vendor-web/ui/Notice";
import { BackLink } from "@/components/vendor-web/ui/Rows";
import { Skeleton } from "@/components/vendor-web/ui/Skeleton";
import { isVendorApiError } from "@/lib/vendor-web/errors";
import { acceptOrder, fetchInventory } from "@/lib/vendor-web/ops/api";
import { ACCEPT_SUCCESS, DECLINE_SUCCESS, messageFor } from "@/lib/vendor-web/ops/copy";
import { describeGap, lineKey, parseMissing, stockGaps, type StockGap } from "@/lib/vendor-web/ops/stock";
import { orderStateOf } from "@/lib/vendor-web/ops/orderState";
import type { InventoryLine, OpsOrder } from "@/lib/vendor-web/ops/types";
import { formatDateTime, formatRupees } from "@/lib/vendor-web/ops/time";
import { useOrders } from "./OrdersProvider";
import { CountdownRing, DeclineSheet, DispatchCard, FlowHeader, OrderSummary, StickyBar, Steps5, Thumb, Timeline, placedSub, useNow } from "./FlowParts";

// Refusals after which the list is stale, so it is refreshed to show what is still available.
const LIST_STALE_CODES = new Set(["ORDER_ALREADY_ASSIGNED", "ORDER_CANCELLED", "NOT_ELIGIBLE", "NOT_FOUND"]);

/** One order: the offer to accept or decline, or the read-only detail of an order already accepted, delivered or cancelled. */
export function OfferScreen({ orderId }: { orderId: string }) {
  const router = useRouter();
  const { book, loaded, loading, error: listError, refresh, putOrder, dropOrderLocal } = useOrders();
  const order = book[orderId];
  const now = useNow(1000);

  const [inv, setInv] = useState<{ status: "loading" | "ok" | "error"; lines: InventoryLine[]; error: string | null }>({ status: "loading", lines: [], error: null });
  const loadInventory = useCallback(async () => {
    setInv((s) => ({ ...s, status: "loading", error: null }));
    try {
      const res = await fetchInventory();
      setInv({ status: "ok", lines: res.items, error: null });
    } catch (err) {
      setInv({ status: "error", lines: [], error: messageFor(err) });
    }
  }, []);
  const wantsStock = order?.isOffer === true;
  useEffect(() => {
    if (wantsStock) void loadInventory();
  }, [wantsStock, loadInventory]);

  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [shortages, setShortages] = useState<StockGap[]>([]);
  const [acceptedNote, setAcceptedNote] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);
  const [declined, setDeclined] = useState(false);

  if (!loaded) {
    return (
      <div className="flex flex-col gap-3">
        <BackLink href="/vendor/orders" label="Orders" />
        {listError ? (
          <Notice tone="error" onRetry={refresh} retrying={loading}>
            {listError}
          </Notice>
        ) : (
          <Skeleton lines={3} />
        )}
      </div>
    );
  }

  if (declined) {
    return (
      <div className="flex flex-col gap-3">
        <BackLink href="/vendor/orders" label="Orders" />
        <Notice tone="success">{DECLINE_SUCCESS}</Notice>
        <Button variant="secondary" onClick={() => router.replace("/vendor/orders")}>
          Back to orders
        </Button>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="flex flex-col gap-3">
        <BackLink href="/vendor/orders" label="Orders" />
        <EmptyState
          title="This order is no longer available"
          body="Another store may have taken it, or it was cancelled."
          action={
            <Link href="/vendor/orders" className="font-semibold text-[#0057FB]">
              Back to orders
            </Link>
          }
        />
      </div>
    );
  }

  const o: OpsOrder = order;
  const gaps = inv.status === "ok" ? stockGaps(o.items, inv.lines) : [];
  const gapKeys = new Set(gaps.map((g) => g.key));
  const state = orderStateOf(o);

  async function accept() {
    setBusy(true);
    setActionError(null);
    setShortages([]);
    try {
      const res = await acceptOrder(orderId);
      putOrder(res.order);
      setAcceptedNote(ACCEPT_SUCCESS);
    } catch (err) {
      const code = isVendorApiError(err) ? err.code : "";
      if (code === "OUT_OF_STOCK") setShortages(parseMissing(isVendorApiError(err) ? err.details : undefined));
      setActionError(messageFor(err));
      if (LIST_STALE_CODES.has(code)) refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <FlowHeader
        back="/vendor/orders"
        backLabel="Orders"
        title={`Order ${o.reference}`}
        state={state}
        sub={o.isOffer ? placedSub(o, now) : `${o.itemCount} ${o.itemCount === 1 ? "item" : "items"} · ${formatRupees(o.itemsValue)}${o.customer?.firstName ? ` · For ${o.customer.firstName}` : ""}`}
      />

      {o.isOffer && o.offerExpiresAt ? (
        <section className="flex items-center gap-4 rounded-[16px] border border-[#E4E9F2] bg-white p-4">
          <CountdownRing expiresAt={o.offerExpiresAt} now={now} />
          <div className="min-w-0">
            <h2 className="text-[16px] font-bold leading-6 text-[#0F1A33]">{o.offerExpiresAt - now > 0 ? "Respond within" : "Offer overdue"}</h2>
            <p className="text-[14px] leading-5 text-[#475569]">{o.offerExpiresAt - now > 0 ? "Accept to reserve the stock and start packing." : "Accept or decline now. Another store may take it."}</p>
          </div>
        </section>
      ) : null}

      {!o.isOffer && !o.cancelled ? (
        <section className="rounded-[16px] border border-[#E4E9F2] bg-white p-4">
          <Steps5 order={o} />
        </section>
      ) : null}

      {!o.isOffer && !o.cancelled && o.status !== "DELIVERED" && o.dispatch && o.dispatch.state !== "NOT_STARTED" ? <DispatchCard order={o} /> : null}

      <OrderSummary order={o} />

      <Card title="Items">
        <ul className="divide-y divide-[#EEF1F7]">
          {o.items.map((it, i) => {
            const key = lineKey(it.productId, it.variantId);
            const showStock = o.isOffer && inv.status === "ok";
            const ok = !gapKeys.has(key);
            return (
              <li key={`${it.productId}-${i}`} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                <Thumb item={it} size={56} />
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold leading-5 text-[#0F172A]">{it.title}</p>
                  <p className="text-[13px] leading-5 text-[#475569]">{[it.brand, it.variantLabel].filter(Boolean).join(" · ")}</p>
                  <p className="text-[13px] leading-5 tabular-nums text-[#475569]">
                    {it.quantity} × {formatRupees(it.unitPrice)}
                  </p>
                </div>
                {showStock ? (
                  <span role="img" aria-label={ok ? "In stock" : "Not enough stock"} className={`grid h-6 w-6 shrink-0 place-items-center rounded-full ${ok ? "bg-[#E7F7EE] text-[#136C3A]" : "bg-[#FDE8E6] text-[#9B2418]"}`}>
                    {ok ? <Check width={14} height={14} strokeWidth={3} /> : <X width={14} height={14} strokeWidth={3} />}
                  </span>
                ) : null}
                <p className="w-[64px] shrink-0 text-right text-[15px] font-semibold leading-5 tabular-nums text-[#0F172A]">{formatRupees(it.quantity * it.unitPrice)}</p>
              </li>
            );
          })}
        </ul>
        <div className="mt-3 flex items-center justify-between gap-3 border-t border-[#E2E8F0] pt-3">
          <span className="text-[14px] text-[#475569]">
            {o.itemCount} {o.itemCount === 1 ? "item" : "items"}
          </span>
          <span className="text-[16px] font-bold tabular-nums text-[#0F172A]">{formatRupees(o.itemsValue)}</span>
        </div>
        {o.isOffer ? (
          <div className="mt-3 text-[14px] leading-5">
            {inv.status === "loading" ? <span className="text-[#475569]">Checking your stock...</span> : null}
            {inv.status === "error" ? (
              <Notice tone="warning" onRetry={() => void loadInventory()}>
                Couldn&apos;t load your stock. {inv.error}
              </Notice>
            ) : null}
            {inv.status === "ok" && gaps.length === 0 ? <span className="font-semibold text-[#136C3A]">You have enough stock for every item.</span> : null}
            {inv.status === "ok" && gaps.length > 0 ? (
              <ul className="flex flex-col gap-1 text-[#9B2418]">
                {gaps.map((g) => (
                  <li key={g.key}>{describeGap(g)}</li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </Card>

      {o.isOffer ? (
        <>
          {actionError ? (
            <Notice tone="error" title="Could not complete that">
              {actionError}
              {shortages.length > 0 ? (
                <ul className="mt-2 list-disc pl-5">
                  {shortages.map((s) => (
                    <li key={s.key}>{describeGap(s)}</li>
                  ))}
                </ul>
              ) : null}
            </Notice>
          ) : null}
          {acceptedNote ? <Notice tone="success">{acceptedNote}</Notice> : null}
          <StickyBar>
            <Button loading={busy} disabled={sheet} onClick={() => void accept()} className="!min-h-[52px] flex-[2] text-[16px]">
              Accept order
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => setSheet(true)} className="!min-h-[52px] flex-1">
              Decline
            </Button>
          </StickyBar>
        </>
      ) : (
        <>
          {o.cancelled && o.cancellationReason ? (
            <Notice tone="error" title="Why it was cancelled">
              {o.cancellationReason}
            </Notice>
          ) : null}
          <Card title="Timeline">
            <Timeline order={o} />
            {o.stageTimes?.deliveredAt ? <p className="mt-3 border-t border-[#E2E8F0] pt-3 text-[14px] text-[#475569]">Completed {formatDateTime(o.stageTimes.deliveredAt)}</p> : null}
          </Card>
          {(state === "PREPARING" || state === "PACKED" || state === "READY" || state === "RIDER_ASSIGNED") && !o.cancelled ? (
            <StickyBar>
              <Link href={`/vendor/orders/${encodeURIComponent(orderId)}/pack`} className="vw-press inline-flex min-h-[52px] flex-1 items-center justify-center rounded-[10px] bg-[#0057FB] px-5 text-[16px] font-semibold text-white hover:bg-[#0046CC]">
                {state === "PREPARING" ? "Pack this order" : state === "PACKED" ? "Mark ready for pickup" : "Show pickup code"}
              </Link>
            </StickyBar>
          ) : null}
        </>
      )}

      {sheet ? (
        <DeclineSheet
          orderId={orderId}
          reference={o.reference}
          onClose={() => setSheet(false)}
          onStale={refresh}
          onDeclined={() => {
            dropOrderLocal(orderId);
            setSheet(false);
            setDeclined(true);
          }}
        />
      ) : null}
    </div>
  );
}
