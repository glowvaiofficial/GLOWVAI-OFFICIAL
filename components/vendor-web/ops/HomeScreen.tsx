"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Bell, BellRing, ChefHat, ChevronRight, PackageCheck, PackageOpen, type LucideProps } from "lucide-react";
import { Card, PageHeader } from "@/components/vendor-web/ui/Card";
import { Button } from "@/components/vendor-web/ui/Button";
import { Notice } from "@/components/vendor-web/ui/Notice";
import { Skeleton } from "@/components/vendor-web/ui/Skeleton";
import { StatusChip } from "@/components/vendor-web/ui/StatusChip";
import { setVendorMe, useVendorMe } from "@/lib/vendor-web/session";
import { fetchInventory, setOnline } from "@/lib/vendor-web/ops/api";
import { messageFor, storeStateCopy } from "@/lib/vendor-web/ops/copy";
import { ordersInTab, tabCounts } from "@/lib/vendor-web/ops/merge";
import { isLowStock } from "@/lib/vendor-web/ops/inventory";
import { formatRupees, istDayStart, placedAgoLabel } from "@/lib/vendor-web/ops/time";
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
  const copy = storeStateCopy(me.state);

  async function toggleOnline() {
    if (!me) return;
    setSwitchBusy(true);
    setSwitchError(null);
    try {
      const res = await setOnline(!online, online ? (pauseReason === "Other" ? "Closed by the store" : pauseReason) : undefined);
      setPauseOpen(false);
      setVendorMe({ ...me, isOnline: res.isOnline, lastSeenAt: res.lastSeenAt });
    } catch (err) {
      setSwitchError(messageFor(err));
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

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={me.application?.storeName || "Your store"}
        subtitle={me.application?.city || undefined}
        aside={
          <Link href="/vendor/notifications" aria-label="Notifications" className="vw-press grid h-12 w-12 place-items-center rounded-full border border-[#0B1B3F]/[0.09] bg-white text-[#0057FB] hover:bg-[#EAF2FF]">
            <Bell aria-hidden="true" width={20} height={20} />
          </Link>
        }
      />

      {loaded && online && offers.length > 0 ? (
        <Link href={`/vendor/orders/${encodeURIComponent(offers[0].orderId)}`} className="vw-row-link vw-card flex flex-col gap-2 rounded-[24px] border border-[#0057FB]/30 bg-[#EAF2FF] p-5" data-testid="offer-banner">
          <span className="flex items-center gap-2 text-[16px] font-semibold text-[#0B1B3F]">
            <BellRing aria-hidden="true" width={18} height={18} className="text-[#0057FB]" />
            {offers.length === 1 ? "New order offer" : `${offers.length} new order offers`}
            <ChevronRight aria-hidden="true" width={18} height={18} className="ml-auto text-[#0057FB]" />
          </span>
          <span className="text-[14px] text-[#4F5B76]">
            {offers[0].itemCount} {offers[0].itemCount === 1 ? "item" : "items"} · {formatRupees(offers[0].itemsValue)} · {placedAgoLabel(offers[0].placedAt, Date.now())}
          </span>
          {offers[0].offerExpiresAt ? <OfferCountdown expiresAt={offers[0].offerExpiresAt} /> : null}
        </Link>
      ) : null}

      <Card title={copy.title} description={copy.body}>
        {me.reason ? <p className="mb-3 text-[14px] text-ink-muted">{me.reason}</p> : null}
        <div className="flex flex-wrap items-center gap-4">
          <StatusChip tone={online ? "ok" : "neutral"}>{online ? "Online" : "Offline"}</StatusChip>
          <Button
            variant={online ? "secondary" : "primary"}
            loading={switchBusy}
            disabled={!me || (!online && !canGoOnline)}
            onClick={() => (online && !pauseOpen ? setPauseOpen(true) : void toggleOnline())}
            role="switch"
            aria-checked={online}
            aria-label={online ? "Store is online. Go offline" : "Store is offline. Go online"}
          >
            {online ? "Go offline" : "Go online"}
          </Button>
        </div>
        {online && pauseOpen ? (
          <div className="mt-3 flex flex-col gap-2">
            <label htmlFor="pause-reason" className="text-[14px] font-semibold text-ink">Why are you closing the store?</label>
            <select id="pause-reason" value={pauseReason} onChange={(e) => setPauseReason(e.target.value)} className="min-h-[48px] rounded-xl border border-[#0B1B3F]/[0.09] bg-white px-3 text-[15px]">
              {["Short break", "Out of stock", "Closing for the day", "Holiday", "Other"].map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
            <div className="flex gap-3">
              <Button variant="secondary" onClick={() => setPauseOpen(false)}>Stay online</Button>
              <Button loading={switchBusy} onClick={() => void toggleOnline()}>Confirm, go offline</Button>
            </div>
          </div>
        ) : null}
        {!online && !canGoOnline ? (
          <p className="mt-3 text-[14px] text-ink-muted">You can go online once GlowVai has approved and activated your store.</p>
        ) : null}
        {online ? <p className="mt-3 text-[14px] text-ink-muted">Stay on this page to keep receiving offers. Offers stop when the tab is in the background.</p> : null}
        {switchError ? (
          <div className="mt-3">
            <Notice tone="error">{switchError}</Notice>
          </div>
        ) : null}
        {meError ? (
          <div className="mt-3">
            <Notice tone="warning" onRetry={() => void refreshMe()} retrying={meLoading}>
              {meError}
            </Notice>
          </div>
        ) : null}
      </Card>

      <section aria-labelledby="home-orders" className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
        <h2 id="home-orders" className="sr-only">
          Orders
        </h2>
        {!loaded && !ordersError ? (
          <div className="sm:col-span-3">
            <Skeleton lines={2} />
          </div>
        ) : null}
        {loaded || ordersError ? (
          <>
            {ordersError ? (
              <div className="sm:col-span-3">
                <Notice tone="warning" onRetry={refreshOrders} retrying={ordersLoading}>
                  Couldn&apos;t refresh · {ordersError}
                </Notice>
              </div>
            ) : null}
            {loaded ? (
              <>
                <CountCard icon={BellRing} label="Offers" value={counts.offers} href="/vendor/orders" hint={online ? "Waiting for your answer" : "Go online to see offers"} />
                <CountCard icon={ChefHat} label="Preparing" value={counts.preparing} href="/vendor/orders" hint="Accepted, not packed yet" />
                <CountCard icon={PackageCheck} label="Packed" value={counts.packed} href="/vendor/orders/ready" hint="Packed, waiting for pickup" />
                <div className="sm:col-span-3">
                  <h2 className="px-1 pb-2 text-[12px] font-semibold uppercase tracking-[0.14em] text-[#6B7690]">Today</h2>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="vw-card rounded-[22px] border border-[#0B1B3F]/[0.09] bg-white p-4">
                      <p className="text-[13px] text-[#4F5B76]">Orders</p>
                      <p className="mt-1 text-[26px] font-semibold tabular-nums text-[#0B1B3F]">{today.length}</p>
                    </div>
                    <div className="vw-card rounded-[22px] border border-[#0B1B3F]/[0.09] bg-white p-4">
                      <p className="text-[13px] text-[#4F5B76]">Items value</p>
                      <p className="mt-1 text-[26px] font-semibold tabular-nums text-[#0B1B3F]">{formatRupees(todayValue)}</p>
                    </div>
                  </div>
                  <p className="mt-2 px-1 text-[13px] text-[#4F5B76]">Order value, not your earnings. Counts only your real orders.</p>
                </div>
                <Card title="Next up" className="sm:col-span-3">
                  {nextUp.length === 0 ? (
                    <p className="text-[15px] text-[#4F5B76]">Nothing to do right now. {online ? "New offers appear here and ring while this page is open." : "Go online to receive new offers."}</p>
                  ) : (
                    <ul className="flex flex-col divide-y divide-[#0B1B3F]/[0.08]">
                      {nextUp.map((o) => (
                        <li key={o.orderId}>
                          <Link href={`/vendor/orders/${encodeURIComponent(o.orderId)}/pack`} className="flex min-h-[56px] items-center gap-3 py-2">
                            <PackageOpen aria-hidden="true" width={20} height={20} className="shrink-0 text-[#0057FB]" />
                            <span className="min-w-0 flex-1">
                              <span className="block text-[15px] font-semibold tabular-nums">Order {o.reference}</span>
                              <span className="block text-[13px] text-[#4F5B76]">{o.itemCount} {o.itemCount === 1 ? "item" : "items"} · {o.status === "VENDOR_ACCEPTED" ? "To pack" : o.status === "READY_FOR_PICKUP" ? "Ready for pickup" : "Packed"}</span>
                            </span>
                            <ChevronRight aria-hidden="true" width={18} height={18} className="shrink-0 text-[#8A94AB]" />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                  <Link href="/vendor/orders" className="mt-2 inline-flex min-h-[48px] items-center text-[15px] font-semibold text-[#0057FB]">All orders</Link>
                </Card>
              </>
            ) : null}
          </>
        ) : null}
      </section>

      <Card title="Low stock" className={lowStock.status === "ok" && lowStock.count > 0 ? "!border-[#0057FB]/40 !bg-[#F4F8FF]" : ""}>
        {lowStock.status === "loading" ? <Skeleton lines={1} /> : null}
        {lowStock.status === "error" ? (
          <Notice tone="warning" onRetry={() => void loadLowStock()} retrying={false}>
            Couldn&apos;t load stock. {lowStock.error}
          </Notice>
        ) : null}
        {lowStock.status === "ok" ? (
          <p className="text-[15px] text-ink">
            {lowStock.count === 0 ? "No stock lines at 3 or fewer." : `${lowStock.count} stock ${lowStock.count === 1 ? "line" : "lines"} at 3 or fewer.`}{" "}
            <Link href="/vendor/inventory" className="font-semibold text-[#0057FB]">
              Open inventory
            </Link>
          </p>
        ) : null}
      </Card>

      {ordersLoading ? <span className="sr-only">Refreshing orders</span> : null}
    </div>
  );
}

function CountCard({ label, value, href, hint, icon: Icon }: { label: string; value: number; href: string; hint: string; icon: React.ComponentType<LucideProps> }) {
  return (
    <Link href={href} className="vw-row-link vw-card flex items-center gap-4 rounded-[24px] border border-[#0B1B3F]/[0.09] bg-white p-5 sm:flex-col sm:items-start sm:gap-3">
      <span aria-hidden="true" className="gv-ring-soft grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#F1F6FF] text-[#0057FB]">
        <Icon width={20} height={20} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold uppercase tracking-[0.08em] text-[#4F5B76]">{label}</p>
        <p className="mt-0.5 text-[13px] leading-snug text-[#4F5B76]">{hint}</p>
      </div>
      <p className="text-[40px] font-semibold leading-none tracking-[-0.02em] text-[#0057FB]">{value}</p>
    </Link>
  );
}
