"use client";

// Shared building blocks of every vendor order screen: state chip, header band, thumbnails, payment chip, countdown ring,
// five-step progress, vertical timeline, dispatch card and the decline sheet. Colours come from orderState.ts only.
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Bell, Bike, CheckCircle2, ChevronLeft, Clock, MapPin, Package, PackageCheck, Truck, Wallet, XCircle, type LucideProps } from "lucide-react";
import type { ComponentType } from "react";
import { Button } from "@/components/vendor-web/ui/Button";
import { Field, TextArea } from "@/components/vendor-web/ui/Field";
import { Notice } from "@/components/vendor-web/ui/Notice";
import { isVendorApiError } from "@/lib/vendor-web/errors";
import { declineOrder } from "@/lib/vendor-web/ops/api";
import { messageFor } from "@/lib/vendor-web/ops/copy";
import { DECLINE_LABELS, DECLINE_REASONS, declineBody, declineNoteError, type DeclineReason } from "@/lib/vendor-web/ops/decline";
import {
  ORDER_STATE_STYLE,
  TIMER_COLOURS,
  dispatchText,
  flowSteps,
  offerCountdown,
  orderStateOf,
  paymentLabel,
  type OrderStateKey,
  type PackTimer,
} from "@/lib/vendor-web/ops/orderState";
import { formatClock, formatDateTime, formatRupees, relativeTime } from "@/lib/vendor-web/ops/time";
import type { OpsOrder, OpsOrderItem } from "@/lib/vendor-web/ops/types";

type Icon = ComponentType<LucideProps>;
const ICONS: Record<string, Icon> = { bell: Bell, package: Package, "package-check": PackageCheck, bike: Bike, truck: Truck, "check-circle": CheckCircle2, "x-circle": XCircle, clock: Clock };

/** Ticks once a second (or `ms`), so countdowns move. */
export function useNow(ms = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(t);
  }, [ms]);
  return now;
}

/** State pill: icon and label in the state's colours. The label carries the meaning; colour backs it up. */
export function StateChip({ state }: { state: OrderStateKey }) {
  const s = ORDER_STATE_STYLE[state];
  const I = ICONS[s.icon];
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-[13px] font-semibold leading-5" style={{ backgroundColor: s.chipBg, color: s.chipText }}>
      <I aria-hidden="true" width={14} height={14} />
      {s.label}
    </span>
  );
}

/** Back link, title, state chip and a sub line on a band tinted for the state. Every order screen starts with this. */
export function FlowHeader({ back, backLabel, title, state, sub }: { back: string; backLabel: string; title: string; state: OrderStateKey; sub?: ReactNode }) {
  const s = ORDER_STATE_STYLE[state];
  return (
    <>
      <Link href={back} className="-ml-2 inline-flex min-h-[44px] items-center gap-1 self-start rounded-full px-2 text-[14px] font-semibold text-[#0057FB] hover:bg-[#EEF4FF]">
        <ChevronLeft aria-hidden="true" width={18} height={18} />
        {backLabel}
      </Link>
      <header className="rounded-[16px] border border-[#E2E7F0] px-4 py-4" style={{ backgroundColor: s.tint }}>
        <div className="flex items-start justify-between gap-3">
          <h1 className="min-w-0 text-[22px] font-bold leading-7 tracking-[-0.02em] text-[#10182C] sm:text-[24px]">{title}</h1>
          <StateChip state={state} />
        </div>
        {sub ? <div className="mt-1 text-[14px] leading-5 text-[#44506B]">{sub}</div> : null}
      </header>
    </>
  );
}

/** Item picture, or a neutral box when the product has none. */
export function Thumb({ item, size = 44 }: { item: Pick<OpsOrderItem, "imageUrl" | "title">; size?: number }) {
  const [failed, setFailed] = useState(false);
  const box = { width: size, height: size };
  if (!item.imageUrl || failed) {
    return (
      <span aria-hidden="true" style={box} className="grid shrink-0 place-items-center rounded-[10px] bg-[#EEF1F6] text-[#5D6680]">
        <Package width={Math.round(size * 0.45)} height={Math.round(size * 0.45)} />
      </span>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={item.imageUrl} alt="" style={box} loading="lazy" onError={() => setFailed(true)} className="shrink-0 rounded-[10px] bg-[#F1F5F9] object-cover" />;
}

/** Up to three item pictures and "+n" for the rest. */
export function ThumbStrip({ items, max = 3 }: { items: OpsOrderItem[]; max?: number }) {
  const shown = items.slice(0, max);
  const rest = items.length - shown.length;
  return (
    <div className="flex items-center gap-2" aria-hidden="true">
      {shown.map((it, i) => (
        <Thumb key={`${it.productId}-${i}`} item={it} />
      ))}
      {rest > 0 ? <span className="grid h-11 min-w-[44px] place-items-center rounded-[10px] bg-[#EEF1F6] px-2 text-[13px] font-semibold tabular-nums text-[#44506B]">+{rest}</span> : null}
    </div>
  );
}

/** COD or Prepaid. Cool colours: COD is slate, Prepaid is blue. */
export function PayChip({ order }: { order: Pick<OpsOrder, "paymentMethod"> }) {
  const prepaid = order.paymentMethod === "ONLINE";
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[13px] font-semibold leading-5 ${prepaid ? "bg-[#E8F1FF] text-[#0B3B8F]" : "bg-[#EEF1F6] text-[#334155]"}`}>
      <Wallet aria-hidden="true" width={12} height={12} />
      {paymentLabel(order)}
    </span>
  );
}

/** "Indiranagar · 560038 · 3.2 km". Empty parts are left out. */
export function placeLine(order: OpsOrder): string {
  const c = order.customer;
  const dist = typeof order.distanceKm === "number" ? `${order.distanceKm.toFixed(1)} km` : "";
  return [c?.area, c?.pincode, dist].filter(Boolean).join(" · ");
}

export function PlaceLine({ order }: { order: OpsOrder }) {
  const text = placeLine(order);
  if (!text) return null;
  return (
    <span className="inline-flex min-w-0 items-center gap-1 text-[13px] text-[#44506B]">
      <MapPin aria-hidden="true" width={14} height={14} className="shrink-0 text-[#5D6680]" />
      <span className="truncate">{text}</span>
    </span>
  );
}

const RED = "#B42318";
const BLUE = "#0057FB";

/** Small countdown pill for a card. Blue, red in the last 30 s and once overdue. */
export function CountdownChip({ expiresAt, now }: { expiresAt: number; now: number }) {
  const c = offerCountdown(expiresAt, now);
  const red = c.tone === "red";
  return (
    <span role="timer" aria-live="off" data-testid="offer-countdown" className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[13px] font-semibold tabular-nums leading-5 ${red ? "bg-[#FDE8E6] text-[#9B2418]" : "bg-[#E6EEFF] text-[#0B3B8F]"}`}>
      <Clock aria-hidden="true" width={12} height={12} />
      {c.overdue ? `Overdue ${c.text}` : `${c.text} left`}
    </span>
  );
}

/** Large ring for the offer screen: the arc is the share of the 10 minutes still left, the time is text. */
export function CountdownRing({ expiresAt, now }: { expiresAt: number; now: number }) {
  const c = offerCountdown(expiresAt, now);
  const r = 34;
  const len = 2 * Math.PI * r;
  const colour = c.tone === "red" ? RED : BLUE;
  return (
    <div role="timer" aria-live="off" data-testid="offer-countdown" aria-label={c.overdue ? `Offer overdue by ${c.text}` : `${c.text} left to respond`} className="relative grid h-[88px] w-[88px] shrink-0 place-items-center rounded-full bg-white">
      <svg viewBox="0 0 80 80" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="40" cy="40" r={r} fill="none" stroke="#E3EBFA" strokeWidth="6" />
        <circle cx="40" cy="40" r={r} fill="none" stroke={colour} strokeWidth="6" strokeLinecap="round" strokeDasharray={len} strokeDashoffset={len * (1 - c.fraction)} />
      </svg>
      <span aria-hidden="true" className="relative text-[20px] font-bold leading-none tabular-nums" style={{ color: c.tone === "red" ? RED : "#10182C" }}>
        {c.text}
      </span>
    </div>
  );
}

/** A coloured pill for the pack-by timer. */
export function PackTimerPill({ timer }: { timer: PackTimer }) {
  const col = TIMER_COLOURS[timer.tone];
  return (
    <span role="timer" aria-live="off" data-testid="pack-timer" className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-semibold tabular-nums" style={{ backgroundColor: col.bg, color: col.text }}>
      <Clock aria-hidden="true" width={14} height={14} />
      {timer.text}
    </span>
  );
}

/** Five steps with their times. Done steps are solid, the current one is half-filled. The step names are text. */
export function Steps5({ order, now }: { order: OpsOrder; now?: number }) {
  void now;
  const steps = flowSteps(order);
  const accent = ORDER_STATE_STYLE[orderStateOf(order)].accent;
  return (
    <ol aria-label="Order progress" className="grid grid-cols-5 gap-1.5">
      {steps.map((s) => (
        <li key={s.label} className="flex min-w-0 flex-col gap-1.5" aria-current={s.current ? "step" : undefined}>
          <span className="h-1.5 rounded-full" style={{ backgroundColor: s.done ? accent : s.current ? `${accent}66` : "#E2E7F0" }} />
          <span className={`truncate text-[11px] font-semibold leading-4 ${s.done || s.current ? "text-[#10182C]" : "text-[#5D6680]"}`}>
            {s.label}
            <span className="sr-only">{s.done ? ", done" : s.current ? ", in progress" : ", not yet"}</span>
          </span>
          <span className="text-[11px] leading-4 tabular-nums text-[#5D6680]">{s.at ? formatClock(s.at) : " "}</span>
        </li>
      ))}
    </ol>
  );
}

interface TimelineRow {
  label: string;
  at: number | null;
  colour: string;
}

/** Read-only vertical timeline built from the order's stage times. Missing stages are left out. */
export function Timeline({ order }: { order: OpsOrder }) {
  const t = order.stageTimes;
  const s = ORDER_STATE_STYLE;
  const rows: TimelineRow[] = [
    { label: "Order placed", at: t?.placedAt ?? order.placedAt ?? null, colour: s.OFFER.accent },
    { label: "Accepted by you", at: t?.acceptedAt ?? order.acceptedAt ?? null, colour: s.PREPARING.accent },
    { label: "Packed", at: t?.packedAt ?? order.packedAt ?? null, colour: s.PACKED.accent },
    { label: "Ready for pickup", at: t?.readyAt ?? order.readyAt ?? null, colour: s.READY.accent },
    { label: order.rider ? `Rider assigned: ${order.rider.firstName}` : "Rider assigned", at: t?.riderAssignedAt ?? null, colour: s.RIDER_ASSIGNED.accent },
    { label: "Picked up by the rider", at: t?.pickedUpAt ?? null, colour: s.OUT.accent },
    { label: "Delivered", at: t?.deliveredAt ?? null, colour: s.DELIVERED.accent },
    { label: "Cancelled", at: t?.cancelledAt ?? null, colour: s.CANCELLED.accent },
  ];
  const shown = rows.filter((r) => r.at);
  if (shown.length === 0) return <p className="text-[14px] text-[#44506B]">Nothing to show yet.</p>;
  return (
    <ol className="flex flex-col">
      {shown.map((r, i) => (
        <li key={r.label} className="relative flex gap-3 pb-4 last:pb-0">
          {i < shown.length - 1 ? <span aria-hidden="true" className="absolute left-[7px] top-5 h-[calc(100%-12px)] w-0.5 bg-[#E2E7F0]" /> : null}
          <span aria-hidden="true" className="relative mt-1 h-4 w-4 shrink-0 rounded-full border-[3px] border-white ring-2" style={{ backgroundColor: r.colour, ["--tw-ring-color" as string]: r.colour }} />
          <div className="flex min-w-0 flex-1 items-baseline justify-between gap-3">
            <span className="text-[15px] font-medium leading-6 text-[#10182C]">{r.label}</span>
            <span className="shrink-0 text-[13px] tabular-nums text-[#44506B]">{formatDateTime(r.at)}</span>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** What the delivery side is doing now, from dispatch.state. */
export function DispatchCard({ order }: { order: OpsOrder }) {
  const d = dispatchText(order);
  const state = order.dispatch?.state ?? "NOT_STARTED";
  const looking = state === "FINDING_RIDER" || state === "EXHAUSTED";
  const style = looking ? ORDER_STATE_STYLE.READY : state === "PICKED_UP" ? ORDER_STATE_STYLE.OUT : ORDER_STATE_STYLE.RIDER_ASSIGNED;
  return (
    <section aria-label="Delivery" data-testid="dispatch-card" data-state={state} className="flex items-start gap-3 rounded-[16px] border border-[#E2E7F0] bg-white p-4">
      <span aria-hidden="true" className="grid h-11 w-11 shrink-0 place-items-center rounded-full" style={{ backgroundColor: style.chipBg === "#0057FB" ? "#DCEBFF" : style.chipBg, color: style.chipBg === "#0057FB" ? "#0057FB" : style.chipText }}>
        <Bike width={22} height={22} className={state === "FINDING_RIDER" ? "animate-pulse" : ""} />
      </span>
      <div className="min-w-0">
        <h2 className="text-[16px] font-bold leading-6 text-[#10182C]">{d.title}</h2>
        <p className="mt-0.5 text-[14px] leading-5 text-[#44506B]">{d.body}</p>
      </div>
    </section>
  );
}

/** One label and value line. The value is right-aligned with tabular numbers. */
export function SummaryRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <dt className="text-[14px] text-[#44506B]">{label}</dt>
      <dd className="min-w-0 text-right text-[15px] font-semibold tabular-nums text-[#10182C]">{children}</dd>
    </div>
  );
}

/** Customer area, payment and money lines shared by the offer and detail screens. */
export function OrderSummary({ order }: { order: OpsOrder }) {
  const area = [order.customer?.area, order.customer?.pincode].filter(Boolean).join(" · ");
  const e = order.earnings;
  const net = e && e.net !== null ? e.net : null;
  return (
    <section aria-label="Order summary" className="rounded-[16px] border border-[#E2E7F0] bg-white px-4">
      <dl className="divide-y divide-[#EEF1F7]">
        <SummaryRow label="Payment">
          <PayChip order={order} />
        </SummaryRow>
        {order.customer?.firstName ? <SummaryRow label="Customer">{order.customer.firstName}</SummaryRow> : null}
        {area ? <SummaryRow label="Deliver to">{area}</SummaryRow> : null}
        {typeof order.distanceKm === "number" ? <SummaryRow label="Distance">{order.distanceKm.toFixed(1)} km</SummaryRow> : null}
        <SummaryRow label="Order value">{formatRupees(order.itemsValue)}</SummaryRow>
        <SummaryRow label={net !== null ? `Your earnings (after ${e?.commissionPct}% fee)` : "Estimated earnings"}>
          <span className="text-[#136C3A]">{formatRupees(net !== null ? net : order.itemsValue)}</span>
        </SummaryRow>
      </dl>
    </section>
  );
}

/** Time since the order was placed, for the header sub line. */
export const placedSub = (order: OpsOrder, now: number) => `Placed ${relativeTime(order.placedAt, now)} · ${order.itemCount} ${order.itemCount === 1 ? "item" : "items"} · ${formatRupees(order.itemsValue)}`;

/** Sticky bar with the screen's actions. Sits above the bottom navigation on a phone. */
export function StickyBar({ children }: { children: ReactNode }) {
  return <div className="sticky bottom-[calc(76px+env(safe-area-inset-bottom))] z-20 -mx-1 flex gap-3 rounded-[16px] border border-[#E2E7F0] bg-white/95 p-3 shadow-[0_18px_40px_-20px_rgba(0,87,251,0.5)] backdrop-blur lg:bottom-4">{children}</div>;
}

const LIST_STALE_CODES = new Set(["ORDER_ALREADY_ASSIGNED", "ORDER_CANCELLED", "NOT_ELIGIBLE", "NOT_FOUND"]);

/** Bottom sheet with the five reasons as selectable rows and "Confirm decline". Closes with Escape or the backdrop. */
export function DeclineSheet({ orderId, reference, onClose, onDeclined, onStale }: { orderId: string; reference: string; onClose: () => void; onDeclined: () => void; onStale?: () => void }) {
  const [reason, setReason] = useState<DeclineReason | null>(null);
  const [note, setNote] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const noteError = reason ? declineNoteError(reason, note) : null;

  useEffect(() => {
    sheet.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  async function confirm() {
    if (!reason) return;
    if (noteError) {
      setTouched(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await declineOrder(orderId, declineBody(reason, note));
      onDeclined();
    } catch (err) {
      setError(messageFor(err));
      if (isVendorApiError(err) && LIST_STALE_CODES.has(err.code)) onStale?.();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center" data-testid="decline-sheet">
      <button type="button" aria-label="Close" tabIndex={-1} onClick={() => (busy ? undefined : onClose())} className="absolute inset-0 bg-[#10182C]/45" />
      <div ref={sheet} role="dialog" aria-modal="true" aria-labelledby="decline-title" tabIndex={-1} className="relative flex max-h-[92vh] w-full max-w-md flex-col gap-3 overflow-y-auto rounded-t-[24px] bg-white px-4 pb-4 pt-3 shadow-2xl outline-none md:rounded-[24px]">
        <span aria-hidden="true" className="mx-auto h-1.5 w-10 rounded-full bg-[#CBD5E1] md:hidden" />
        <div>
          <h2 id="decline-title" className="text-[20px] font-bold leading-7 text-[#10182C]">
            Decline order {reference}?
          </h2>
          <p className="text-[14px] leading-5 text-[#44506B]">The order stays open for other stores. Choose a reason.</p>
        </div>
        <div role="radiogroup" aria-label="Reason" className="flex flex-col gap-2">
          {DECLINE_REASONS.map((r) => {
            const on = reason === r;
            return (
              <button
                key={r}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={busy}
                onClick={() => setReason(r)}
                className={`flex min-h-[52px] items-center justify-between gap-3 rounded-[12px] border px-4 text-left text-[15px] font-semibold ${on ? "border-[#0057FB] bg-[#EEF4FF] text-[#0B3B8F]" : "border-[#E2E7F0] bg-white text-[#10182C]"}`}
              >
                {DECLINE_LABELS[r]}
                <span aria-hidden="true" className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 ${on ? "border-[#0057FB]" : "border-[#94A3B8]"}`}>
                  {on ? <span className="h-2.5 w-2.5 rounded-full bg-[#0057FB]" /> : null}
                </span>
              </button>
            );
          })}
        </div>
        {reason === "OTHER" ? (
          <Field id="decline-note" label="Note" error={touched ? noteError : null} hint="3 to 200 characters">
            <TextArea id="decline-note" rows={3} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => setTouched(true)} placeholder="Tell us briefly why" invalid={touched && !!noteError} error={touched ? noteError : null} />
          </Field>
        ) : null}
        {error ? <Notice tone="error">{error}</Notice> : null}
        <div className="flex gap-3">
          <Button variant="secondary" disabled={busy} onClick={onClose} className="!min-h-[52px] flex-1">
            Keep order
          </Button>
          <Button variant="danger" loading={busy} disabled={!reason} onClick={() => void confirm()} className="!min-h-[52px] flex-1">
            Confirm decline
          </Button>
        </div>
      </div>
    </div>
  );
}
