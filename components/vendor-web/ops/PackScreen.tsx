"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/vendor-web/ui/Button";
import { Card } from "@/components/vendor-web/ui/Card";
import { EmptyState } from "@/components/vendor-web/ui/EmptyState";
import { Notice } from "@/components/vendor-web/ui/Notice";
import { Skeleton } from "@/components/vendor-web/ui/Skeleton";
import { Check } from "lucide-react";
import { OrderSteps } from "@/components/vendor-web/ui/OrderSteps";
import { StatusChip } from "@/components/vendor-web/ui/StatusChip";
import { isVendorApiError } from "@/lib/vendor-web/errors";
import { markPacked, markReady } from "@/lib/vendor-web/ops/api";
import { useRouter } from "next/navigation";
import { GiveBackPanel, PickupPanel } from "./OrderExtras";
import { PACKED_SUCCESS, READY_NOTE, READY_SUCCESS, SUBSTITUTION_COPY, messageFor } from "@/lib/vendor-web/ops/copy";
import { allTicked, checkedProductIds, packLines } from "@/lib/vendor-web/ops/pack";
import { formatRupees } from "@/lib/vendor-web/ops/time";
import { useOrders } from "./OrdersProvider";

export function PackScreen({ orderId }: { orderId: string }) {
  const router = useRouter();
  const { book, loaded, loading, error: listError, refresh, putOrder } = useOrders();
  const order = book[orderId];
  const lines = useMemo(() => (order ? packLines(order.items) : []), [order]);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  if (!loaded) {
    return (
      <div className="flex flex-col gap-4">
        <BackLink orderId={orderId} />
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
      <div className="flex flex-col gap-4">
        <BackLink orderId={orderId} />
        <EmptyState title="This order is not in your packing list" body="Only orders your store has accepted can be packed here." />
      </div>
    );
  }

  const isReady = order.status === "READY_FOR_PICKUP";
  const packed = order.status === "PACKED" || isReady || order.packedAt !== undefined;
  const waiting = order.status === "VENDOR_ACCEPTED";
  const ready = waiting && allTicked(lines, ticked);
  const substitution = order.substitutionPreference ? SUBSTITUTION_COPY[order.substitutionPreference] : null;

  function toggle(key: string) {
    setTicked((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  async function submit() {
    if (!ready) return;
    setBusy(true);
    setActionError(null);
    try {
      const res = await markPacked(orderId, checkedProductIds(lines));
      putOrder(res.order);
      setSuccess(PACKED_SUCCESS);
    } catch (err) {
      setActionError(messageFor(err));
      if (isVendorApiError(err) && (err.code === "ORDER_CANCELLED" || err.code === "NOT_FOUND" || err.code === "INVALID_STATE")) refresh();
    } finally {
      setBusy(false);
    }
  }

  async function submitReady() {
    setBusy(true);
    setActionError(null);
    try {
      const res = await markReady(orderId);
      putOrder(res.order);
      setSuccess(READY_SUCCESS);
    } catch (err) {
      setActionError(messageFor(err));
      if (isVendorApiError(err) && (err.code === "ORDER_CANCELLED" || err.code === "NOT_FOUND" || err.code === "INVALID_STATE")) refresh();
    } finally {
      setBusy(false);
    }
  }

  const doneCount = packed ? lines.length : lines.filter((l) => ticked.has(l.key)).length;

  return (
    <div className="flex flex-col gap-5">
      <BackLink orderId={orderId} />
      <div className="flex items-center gap-4">
        <ProgressRing done={doneCount} total={lines.length} />
        <div className="min-w-0 flex-1">
          <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.01em] text-[#0B1B3F] sm:text-[28px]">Pack order {order.reference}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {isReady ? <StatusChip tone="ok">Ready for pickup</StatusChip> : packed ? <StatusChip tone="ok">Packed</StatusChip> : order.cancelled ? <StatusChip tone="bad">Cancelled</StatusChip> : <StatusChip tone="warn">To pack</StatusChip>}
            {order.customerFirstName ? <span className="text-[14px] text-[#4F5B76]">For {order.customerFirstName}</span> : null}
          </div>
        </div>
      </div>

      <OrderSteps order={order} />

      {!waiting && !packed ? <Notice tone="warning">This order cannot be packed right now.</Notice> : null}
      {success ? <Notice tone="success">{success}</Notice> : null}
      {actionError ? <Notice tone="error">{actionError}</Notice> : null}

      <section aria-labelledby="pack-items-title">
        <h2 id="pack-items-title" className="text-[17px] font-semibold text-[#0B1B3F]">Items</h2>
        <p className="mt-1 text-[14px] text-[#4F5B76]">Tick each item once you have put it in the bag.</p>
        <ul className="mt-3 flex flex-col gap-2.5">
          {lines.map((l) => {
            const id = `pack-${l.key}`;
            const checked = packed || ticked.has(l.key);
            return (
              <li key={l.key}>
                <label
                  htmlFor={id}
                  className={`vw-tick flex min-h-[68px] cursor-pointer items-center gap-4 rounded-[22px] border px-4 py-3 ${
                    checked ? "border-[#0057FB]/35 bg-[#EAF2FF]" : "border-[#0B1B3F]/[0.09] bg-white"
                  } ${!waiting || busy ? "cursor-default" : ""}`}
                >
                  <input id={id} type="checkbox" className="peer sr-only" checked={checked} disabled={!waiting || busy} onChange={() => toggle(l.key)} />
                  <span
                    aria-hidden="true"
                    className={`vw-tick grid h-9 w-9 shrink-0 place-items-center rounded-full border-2 peer-focus-visible:ring-2 peer-focus-visible:ring-[#0057FB] peer-focus-visible:ring-offset-2 ${
                      checked ? "border-[#0057FB] bg-[#0057FB] text-white" : "border-[#0B1B3F]/25 bg-white text-transparent"
                    }`}
                  >
                    <Check width={20} height={20} strokeWidth={3} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[16px] font-semibold leading-snug text-[#0B1B3F]">{l.title}</span>
                    <span className="block text-[13px] text-[#4F5B76]">
                      Qty {l.quantity}
                      {l.variantLabel ? ` · ${l.variantLabel}` : ""}
                    </span>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      </section>

      {waiting ? (
        <div className="sticky bottom-[76px] z-20 rounded-[26px] border border-[#0B1B3F]/[0.09] bg-white/95 p-3 shadow-[0_18px_40px_-20px_rgba(20,71,230,0.5)] backdrop-blur md:bottom-4">
          <Button fullWidth className="!min-h-[56px] text-[16px]" disabled={!ready || busy} loading={busy} onClick={() => void submit()}>
            Mark packed
          </Button>
          {!ready ? <p className="mt-2 text-center text-[13px] text-[#4F5B76]">Tick every item to enable Mark packed.</p> : null}
        </div>
      ) : null}

      {packed && !order.cancelled ? (
        <Card title="Pickup" description={READY_NOTE}>
          {isReady ? (
            <p className="text-[15px] font-semibold text-[#0B1B3F]">Ready for pickup</p>
          ) : (
            <Button fullWidth className="!min-h-[56px] text-[16px]" disabled={busy} loading={busy} aria-label="Mark this order ready for pickup" onClick={() => void submitReady()}>
              Mark ready for pickup
            </Button>
          )}
        </Card>
      ) : null}

      {isReady && !order.cancelled ? <PickupPanel orderId={orderId} /> : null}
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

      <Card title="Progress">
        {order.timeline.length === 0 ? (
          <p className="text-[14px] text-ink-muted">Nothing to show yet.</p>
        ) : (
          <ol className="flex flex-col gap-2">
            {order.timeline.map((step) => (
              <li key={step.label} className="flex items-center justify-between gap-3 text-[15px] text-ink">
                <span>{step.label}</span>
                <span className="text-[13px] text-ink-muted">{step.at ? new Date(step.at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : ""}</span>
              </li>
            ))}
          </ol>
        )}
        <p className="mt-3 text-[13px] text-ink-muted">Items: {formatRupees(order.itemsValue)}</p>
      </Card>
    </div>
  );
}

function BackLink({ orderId }: { orderId: string }) {
  return (
    <Link href={`/vendor/orders/${encodeURIComponent(orderId)}`} className="inline-flex min-h-[48px] w-fit items-center rounded-full px-1 text-[14px] font-semibold text-[#0057FB]">
      ← Order
    </Link>
  );
}

/** Round progress meter: how many lines are in the bag. The number is text, the arc is decoration. */
function ProgressRing({ done, total }: { done: number; total: number }) {
  const r = 30;
  const c = 2 * Math.PI * r;
  const frac = total > 0 ? done / total : 0;
  return (
    <div role="img" aria-label={`${done} of ${total} items packed`} className="gv-ring-soft relative grid h-[76px] w-[76px] shrink-0 place-items-center rounded-full bg-white">
      <svg viewBox="0 0 72 72" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="36" cy="36" r={r} fill="none" stroke="#E3EBFA" strokeWidth="6" />
        <circle className="vw-ring-arc" cx="36" cy="36" r={r} fill="none" stroke="#0057FB" strokeWidth="6" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - frac)} />
      </svg>
      <span aria-hidden="true" className="relative text-[18px] font-semibold leading-none text-[#0B1B3F]">
        {done}
        <span className="text-[12px] font-medium text-[#4F5B76]">/{total}</span>
      </span>
    </div>
  );
}
