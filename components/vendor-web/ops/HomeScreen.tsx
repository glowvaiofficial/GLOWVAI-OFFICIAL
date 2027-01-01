"use client";

import { showToast } from "@/lib/vendor-web/toast";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, BellRing, ChevronRight, PackageOpen, Zap } from "lucide-react";
import { Button } from "@/components/vendor-web/ui/Button";
import { Notice } from "@/components/vendor-web/ui/Notice";
import { Skeleton } from "@/components/vendor-web/ui/Skeleton";
import { setVendorMe, useVendorMe } from "@/lib/vendor-web/session";
import { fetchInventory, setOnline } from "@/lib/vendor-web/ops/api";
import { bannerCopy, messageFor } from "@/lib/vendor-web/ops/copy";
import { ordersInTab, tabCounts } from "@/lib/vendor-web/ops/merge";
import { isLowStock } from "@/lib/vendor-web/ops/inventory";
import { formatDate, formatRupees, istDayStart, placedAgoLabel } from "@/lib/vendor-web/ops/time";
import { OfferCountdown } from "./OrderExtras";
import { useOrders } from "./OrdersProvider";

interface LowStockState {
  status: "loading" | "ok" | "error";
  count: number;
  error: string | null;
}

export function HomeScreen() {
  const { me, refresh: refreshMe, loading: meLoading, error: meError } = useVendorMe();
  const { book, loaded, error: ordersError, loading: ordersLoading, refresh: refreshOrders } = useOrders();
  const [switchBusy, setSwitchBusy] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const [lowStock, setLowStock] = useState<LowStockState>({ status: "loading", count: 0, error: null });

  const loadLowStock = useCallback(async () => {
    setLowStock((s) => ({ ...s, status: "loading", error: null }));
    try {
      const res = await fetchInventory();
      setLowStock({ status: "ok", count: res.items.filter((l) => isLowStock(l.stock)).length, error: null });
    } catch (err) {
      setLowStock({ status: "error", count: 0, error: messageFor(err) });
    }
  }, []);

  // Loaded once when the screen opens. Stock is not polled.
  useEffect(() => {
    void loadLowStock();
  }, [loadLowStock]);

  const [pauseOpen, setPauseOpen] = useState(false);
  const [pauseReason, setPauseReason] = useState("Short break");

  if (meLoading && !me) return <Skeleton lines={4} />;
  if (!me) {
    return (
      <Notice tone="error" title="We could not load your store" onRetry={() => void refreshMe()} retrying={meLoading}>
        {meError ?? "Please try again."}
      </Notice>
    );
  }

  const online = me.isOnline === true;
  const canGoOnline = me.canOperate === true;

  async function toggleOnline() {
    if (!me) return;
    setSwitchBusy(true);
    setSwitchError(null);
    try {
      const res = await setOnline(!online, online ? (pauseReason === "Other" ? "Closed by the store" : pauseReason) : undefined);
      setPauseOpen(false);
      setVendorMe({ ...me, isOnline: res.isOnline, lastSeenAt: res.lastSeenAt });
      showToast(res.isOnline ? "Your store is open. It stays open until your closing time, or until you switch it off." : "Your store is closed for new orders.");
    } catch (err) {
      setSwitchError(messageFor(err));
      showToast(messageFor(err), "error");
    } finally {
      setSwitchBusy(false);
    }
  }

  const counts = tabCounts(book);
  const dayStart = istDayStart(Date.now());
  const today = Object.values(book).filter((o) => !o.isOffer && !o.cancelled && o.placedAt >= dayStart);
  const todayValue = today.reduce((sum, o) => sum + o.itemsValue, 0);
  const offers = ordersInTab(book, "offers").sort((a, b) => a.placedAt - b.placedAt);
  const nextUp = [...ordersInTab(book, "preparing"), ...ordersInTab(book, "packed")].sort((a, b) => a.placedAt - b.placedAt).slice(0, 3);

  const banner = bannerCopy(me.state, online);
  const dateLabel = formatDate(Date.now());
  const activeOrders = [...ordersInTab(book, "preparing"), ...ordersInTab(book, "packed")];

  return (
    <div className="flex flex-col gap-3">
      <h1 className="sr-only">Home</h1>

      {loaded && online && offers.length > 0 ? (
        <Link href={`/vendor/orders/${encodeURIComponent(offers[0].orderId)}`} className="vw-row-link flex flex-col gap-1.5 rounded-[16px] border border-[#0057FB]/35 bg-[#EEF3FF] p-4" data-testid="offer-banner">
          <span className="flex items-center gap-2 text-[15px] font-bold text-[#10182C]">
            <BellRing aria-hidden="true" width={18} height={18} className="text-[#0057FB]" />
            {offers.length === 1 ? "New order offer" : `${offers.length} new order offers`}
            <ChevronRight aria-hidden="true" width={18} height={18} className="ml-auto text-[#0057FB]" />
          </span>
          <span className="text-[13px] text-[#44506B]">
            {offers[0].itemCount} {offers[0].itemCount === 1 ? "item" : "items"} · {formatRupees(offers[0].itemsValue)} · {placedAgoLabel(offers[0].placedAt, Date.now())}
          </span>
          {offers[0].offerExpiresAt ? <OfferCountdown expiresAt={offers[0].offerExpiresAt} /> : null}
        </Link>
      ) : null}

      <section className={`gp-state ${online ? "on" : ""}`} aria-label="Store status">
        <div className="gp-state-head">
          <span aria-hidden="true" className={`gp-dot ${online ? "on" : ""}`} />
          <p className="gp-state-title">{banner.title}</p>
          <button
            type="button"
            className="gp-switch"
            role="switch"
            aria-checked={online}
            aria-label={online ? "Store is online. Go offline" : "Store is offline. Go online"}
            aria-busy={switchBusy || undefined}
            disabled={!me || switchBusy || (!online && !canGoOnline)}
            onClick={() => (online && !pauseOpen ? setPauseOpen(true) : void toggleOnline())}
          />
        </div>
        <p className="gp-cap">{me.reason && !online ? me.reason : online && me.state === "APPROVED_ACTIVE" ? "Open until your closing time, or until you switch it off. New orders ring the GlowVai Store phone app, even when closed, if notifications are on and the phone is not on silent. This page rings only while it is open. Switch off if you cannot take orders." : banner.caption}</p>
        {online && pauseOpen ? (
          <div className="mt-2 flex flex-col gap-2 border-t border-[#BFE6D1] pt-3">
            <p className="gp-cap">While your store is off, you get no new orders. Your products still show to customers, marked unavailable near you if no other store can send them.</p>
            <label htmlFor="pause-reason" className="gp-label">Closing reason</label>
            <select id="pause-reason" value={pauseReason} onChange={(e) => setPauseReason(e.target.value)} className="min-h-[52px] rounded-[10px] border border-[#CBD5E1] bg-white px-3 text-[16px]">
              {["Short break", "Out of stock", "Closing for the day", "Holiday", "Other"].map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setPauseOpen(false)}>Stay online</Button>
              <Button loading={switchBusy} onClick={() => void toggleOnline()}>Confirm, go offline</Button>
            </div>
          </div>
        ) : null}
        {switchError ? (
          <div className="mt-1">
            <Notice tone="error">{switchError}</Notice>
          </div>
        ) : null}
        {meError ? (
          <div className="mt-1">
            <Notice tone="warning" onRetry={() => void refreshMe()} retrying={meLoading}>
              {meError}
            </Notice>
          </div>
        ) : null}
      </section>

      {!loaded && !ordersError ? <Skeleton lines={3} /> : null}
      {ordersError ? (
        <Notice tone="warning" onRetry={refreshOrders} retrying={ordersLoading}>
          Couldn&apos;t refresh · {ordersError}
        </Notice>
      ) : null}

      {loaded ? (
        <>
          <section className="gp-card p-4" aria-labelledby="home-today">
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="home-today" className="text-[16px] font-bold tracking-[-0.01em]">Today</h2>
              <span className="text-[12px] text-[#5D6680]">{dateLabel}</span>
            </div>
            <div className="mt-3 grid grid-cols-3 divide-x divide-[#E2E7F0]">
              <PerfCell label="Orders" value={String(today.length)} />
              <PerfCell label="Items value" value={formatRupees(todayValue).replace(/\.00$/, "")} />
              <PerfCell label="Offers" value={String(counts.offers)} accent />
            </div>
            <p className="gp-cap mt-3">Order value, not your earnings.</p>
          </section>

          <div className="grid grid-cols-2 gap-3">
            <Tile href="/vendor/orders" label="Preparing" value={String(counts.preparing)} caption="Accepted, not packed" />
            <Tile href="/vendor/orders/ready" label="Packed" value={String(counts.packed)} caption="Waiting for pickup" />
            <div className="col-span-2">
              {lowStock.status === "loading" ? <Skeleton lines={1} /> : null}
              {lowStock.status === "error" ? (
                <Notice tone="warning" onRetry={() => void loadLowStock()} retrying={false}>
                  Couldn&apos;t load stock. {lowStock.error}
                </Notice>
              ) : null}
              {lowStock.status === "ok" ? (
                <Tile
                  href="/vendor/inventory"
                  label="Low stock"
                  value={`${lowStock.count} ${lowStock.count === 1 ? "SKU" : "SKUs"}`}
                  caption={lowStock.count === 0 ? "Nothing at 3 units or fewer" : "At 3 units or fewer. Open inventory"}
                  bar={lowStock.count > 0 ? Math.min(100, lowStock.count * 20) : 0}
                />
              ) : null}
            </div>
          </div>

          <section className="gp-card p-4" aria-labelledby="home-queue">
            <div className="flex items-center justify-between gap-3">
              <h2 id="home-queue" className="text-[16px] font-bold tracking-[-0.01em]">Active orders ({activeOrders.length})</h2>
              <Link href="/vendor/orders" className="gp-link inline-flex min-h-[44px] items-center gap-1">
                View all
                <ArrowRight aria-hidden="true" width={15} height={15} />
              </Link>
            </div>
            {nextUp.length === 0 ? (
              <div className="mt-1 flex flex-col items-center gap-1.5 rounded-[12px] bg-[#F6F8FC] px-4 py-6 text-center">
                <span aria-hidden="true" className="gp-ring h-11 w-11"><PackageOpen width={20} height={20} /></span>
                <p className="mt-1 text-[15px] font-bold">No active orders</p>
                <p className="gp-cap max-w-[260px]">{online ? "New offers show here and ring while this page is open." : "Go live to receive offers."}</p>
              </div>
            ) : (
              <ul className="mt-1 flex flex-col divide-y divide-[#E2E7F0]">
                {nextUp.map((o) => (
                  <li key={o.orderId}>
                    <Link href={`/vendor/orders/${encodeURIComponent(o.orderId)}/pack`} className="flex min-h-[64px] items-center gap-3 py-2">
                      <PackageOpen aria-hidden="true" width={20} height={20} className="shrink-0 text-[#0057FB]" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-semibold tabular-nums">Order {o.reference}</span>
                        <span className="block text-[13px] text-[#5D6680]">{o.itemCount} {o.itemCount === 1 ? "item" : "items"} · {o.status === "VENDOR_ACCEPTED" ? "To pack" : o.status === "READY_FOR_PICKUP" ? "Ready for pickup" : "Packed"}</span>
                      </span>
                      <ChevronRight aria-hidden="true" width={18} height={18} className="shrink-0 text-[#5D6680]" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      ) : null}

      <Link href="/vendor/inventory" className="gp-fab">
        <Zap aria-hidden="true" width={18} height={18} />
        Adjust stock
      </Link>

      {ordersLoading ? <span className="sr-only">Refreshing orders</span> : null}
    </div>
  );
}

function PerfCell({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="px-2 text-center first:pl-0 last:pr-0">
      <p className="gp-label">{label}</p>
      <p className={`mt-1.5 text-[24px] font-bold tracking-[-0.02em] ${accent ? "text-[#0057FB]" : ""}`}>{value}</p>
    </div>
  );
}

function Tile({ href, label, value, caption, bar }: { href: string; label: string; value: string; caption: string; bar?: number }) {
  return (
    <Link href={href} className="vw-row-link gp-card flex flex-col gap-1 p-4">
      <span className="gp-label">{label}</span>
      <span className="gp-metric">{value}</span>
      {bar !== undefined ? <span className="gp-bar mt-1"><i style={{ width: `${bar}%` }} /></span> : null}
      <span className="gp-cap">{caption}</span>
    </Link>
  );
}
