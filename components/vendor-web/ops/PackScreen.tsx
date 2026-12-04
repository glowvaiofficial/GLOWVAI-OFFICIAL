"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { Button } from "@/components/vendor-web/ui/Button";
import { Card } from "@/components/vendor-web/ui/Card";
import { EmptyState } from "@/components/vendor-web/ui/EmptyState";
import { Notice } from "@/components/vendor-web/ui/Notice";
import { BackLink } from "@/components/vendor-web/ui/Rows";
import { Skeleton } from "@/components/vendor-web/ui/Skeleton";
import { isVendorApiError } from "@/lib/vendor-web/errors";
import { markPacked, markReady } from "@/lib/vendor-web/ops/api";
import { PACKED_SUCCESS, READY_NOTE, READY_SUCCESS, SUBSTITUTION_COPY, messageFor } from "@/lib/vendor-web/ops/copy";
import { allTicked, checkedProductIds, packLines } from "@/lib/vendor-web/ops/pack";
import { orderStateOf, packTimer } from "@/lib/vendor-web/ops/orderState";
import { formatRupees } from "@/lib/vendor-web/ops/time";
import { GiveBackPanel } from "./OrderExtras";
import { useOrders } from "./OrdersProvider";
import { DispatchCard, FlowHeader, PackTimerPill, StickyBar, Steps5, Thumb, useNow } from "./FlowParts";
import { HandoverChecklist, PickupCodeCard } from "./PickupCard";

/** Preparing: tick every item, then Mark packed. Packed and ready: the pickup code, the rider and the handover. */
export function PackScreen({ orderId }: { orderId: string }) {
  const router = useRouter();
  const { book, loaded, loading, error: listError, refresh, putOrder } = useOrders();
  const order = book[orderId];
  const lines = useMemo(() => (order ? packLines(order.items) : []), [order]);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const now = useNow(1000);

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

  if (!order || order.isOffer) {
    return (
      <div className="flex flex-col gap-3">
        <BackLink href="/vendor/orders" label="Orders" />
        <EmptyState title="This order is not in your packing list" body="Only orders your store has accepted can be packed here." />
      </div>
    );
  }

  const state = orderStateOf(order);
  const isReady = order.status === "READY_FOR_PICKUP";
  const packed = order.status === "PACKED" || isReady || order.packedAt !== undefined;
  const waiting = order.status === "VENDOR_ACCEPTED";
  const ready = waiting && allTicked(lines, ticked);
  const substitution = order.substitutionPreference ? SUBSTITUTION_COPY[order.substitutionPreference] : null;
  const timer = waiting ? packTimer(order.sla?.packBy, now) : null;
  const doneCount = packed ? lines.length : lines.filter((l) => ticked.has(l.key)).length;
  const itemFor = (key: string) => order.items.find((i) => `${i.productId}${i.variantId ? `::${i.variantId}` : ""}` === key) ?? order.items[0];

  function toggle(key: string) {
    setTicked((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  async function run(action: () => Promise<{ order: typeof order & object }>, ok: string) {
    setBusy(true);
    setActionError(null);
    try {
      const res = await action();
      putOrder(res.order);
      setSuccess(ok);
    } catch (err) {
      setActionError(messageFor(err));
      if (isVendorApiError(err) && (err.code === "ORDER_CANCELLED" || err.code === "NOT_FOUND" || err.code === "INVALID_STATE")) refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <FlowHeader
        back="/vendor/orders"
        backLabel="Orders"
        title={waiting ? `Pack order ${order.reference}` : `Order ${order.reference}`}
        state={state}
        sub={
          <>
            {order.itemCount} {order.itemCount === 1 ? "item" : "items"} · {formatRupees(order.itemsValue)}
            {order.customer?.firstName ? ` · For ${order.customer.firstName}` : ""}
          </>
        }
      />

      <section className="flex flex-col gap-3 rounded-[16px] border border-[#E4E9F2] bg-white p-4">
        <Steps5 order={order} />
        {timer ? (
          <div className="flex items-center justify-between gap-3 border-t border-[#EEF1F7] pt-3">
            <span className="text-[14px] text-[#475569]">Pack by {order.sla?.packMinutes ?? 10} min after accepting</span>
            <PackTimerPill timer={timer} />
          </div>
        ) : null}
      </section>

      {!waiting && !packed ? <Notice tone="warning">This order cannot be packed right now.</Notice> : null}
      {success ? <Notice tone="success">{success}</Notice> : null}
      {actionError ? <Notice tone="error">{actionError}</Notice> : null}

      {packed && !order.cancelled && state !== "OUT" && state !== "DELIVERED" ? <DispatchCard order={order} /> : null}
      {isReady && !order.cancelled ? <PickupCodeCard orderId={orderId} reference={order.reference} /> : null}
      {isReady && !order.cancelled ? <HandoverChecklist reference={order.reference} /> : null}

      <section aria-labelledby="pack-items-title" className="rounded-[16px] border border-[#E4E9F2] bg-white p-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="pack-items-title" className="text-[16px] font-bold leading-6 text-[#0F1A33]">
            Items
          </h2>
          <span className="text-[13px] font-semibold tabular-nums text-[#475569]">
            {doneCount} of {lines.length} packed
          </span>
        </div>
        {waiting ? <p className="mt-0.5 text-[13px] leading-5 text-[#475569]">Tick each item once you have put it in the bag.</p> : null}
        <ul className="mt-2 divide-y divide-[#EEF1F7]">
          {lines.map((l) => {
            const id = `pack-${l.key}`;
            const checked = packed || ticked.has(l.key);
            const item = itemFor(l.key);
            return (
              <li key={l.key} className="flex flex-col py-2">
                <label htmlFor={id} className={`flex min-h-[56px] min-w-0 flex-1 items-center gap-3 ${waiting && !busy ? "cursor-pointer" : "cursor-default"}`}>
                  <input id={id} type="checkbox" className="peer sr-only" checked={checked} disabled={!waiting || busy} onChange={() => toggle(l.key)} />
                  <span
                    aria-hidden="true"
                    className={`vw-tick grid h-[56px] w-[56px] shrink-0 place-items-center rounded-[14px] peer-focus-visible:ring-2 peer-focus-visible:ring-[#0057FB] peer-focus-visible:ring-offset-2 ${checked ? "bg-[#EEF0FF]" : "bg-[#F1F5F9]"}`}
                  >
                    <span className={`grid h-9 w-9 place-items-center rounded-full border-2 ${checked ? "border-[#4F46E5] bg-[#4F46E5] text-white" : "border-[#94A3B8] bg-white text-transparent"}`}>
                      <Check width={20} height={20} strokeWidth={3} />
                    </span>
                  </span>
                  <Thumb item={item} size={48} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold leading-5 text-[#0F172A]">{l.title}</span>
                    <span className="block text-[13px] leading-5 tabular-nums text-[#475569]">
                      Qty {l.quantity}
                      {l.variantLabel ? ` · ${l.variantLabel}` : ""}
                    </span>
                  </span>
                </label>
                {waiting ? (
                  <Link href={`/vendor/support?order=${encodeURIComponent(order.reference)}`} className="ml-[124px] inline-flex min-h-[36px] items-center self-start rounded-full px-2 text-[13px] font-semibold leading-4 text-[#0057FB] hover:bg-[#EEF4FF]">
                    Report an issue
                  </Link>
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>

      {waiting && !order.cancelled ? (
        <StickyBar>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Button fullWidth className="!min-h-[52px] text-[16px]" disabled={!ready || busy} loading={busy} onClick={() => void run(() => markPacked(orderId, checkedProductIds(lines)), PACKED_SUCCESS)}>
              Mark packed
            </Button>
            {!ready ? <p className="text-center text-[13px] leading-4 text-[#475569]">Tick every item to enable Mark packed.</p> : null}
          </div>
        </StickyBar>
      ) : null}

      {order.status === "PACKED" && !order.cancelled ? (
        <Card title="Next: ready for pickup" description={READY_NOTE}>
          <Button fullWidth className="!min-h-[52px] text-[16px]" disabled={busy} loading={busy} aria-label="Mark this order ready for pickup" onClick={() => void run(() => markReady(orderId), READY_SUCCESS)}>
            Mark ready for pickup
          </Button>
        </Card>
      ) : null}

      {(waiting || order.status === "PACKED") && !order.cancelled ? <GiveBackPanel orderId={orderId} onDone={() => router.push("/vendor/orders")} /> : null}

      <Card title="Substitution preference" description="Set by the customer. You cannot change it.">
        {substitution ? (
          <>
            <p className="text-[15px] font-semibold text-ink">{substitution.label}</p>
            <p className="mt-1 text-[14px] text-ink-muted">{substitution.hint}</p>
          </>
        ) : (
          <p className="text-[14px] text-ink-muted">No preference was recorded for this order.</p>
        )}
      </Card>
    </div>
  );
}
