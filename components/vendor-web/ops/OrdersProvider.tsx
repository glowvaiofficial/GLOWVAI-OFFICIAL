"use client";

// Holds the vendor's orders for the operations screens and runs the only poll loop and heartbeat on those screens.
// Rules (lib/vendor-web/ops/poll.ts): orders every 20 s online / 60 s offline, only while visible, backoff after errors;
// heartbeat once a minute while online and visible. Nothing runs on screens that do not show orders (except the heartbeat).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { setVendorMe, useVendorMe } from "../../../lib/vendor-web/session";
import { fetchOrders, sendHeartbeat } from "../../../lib/vendor-web/ops/api";
import { messageFor } from "../../../lib/vendor-web/ops/copy";
import { applyOrdersPage, dropOrder, nextSince, upsertOrder, type OrderBook } from "../../../lib/vendor-web/ops/merge";
import { HEARTBEAT_MS, heartbeatActive, ordersPollDelay } from "../../../lib/vendor-web/ops/poll";
import { useTabVisible } from "../../../lib/vendor-web/ops/visibility";
import type { OpsOrder } from "../../../lib/vendor-web/ops/types";
import { newOffers, SOUND_KEY } from "../../../lib/vendor-web/ops/alerts";
import { NewOfferBanner } from "./PortalBanners";

// A short, gentle beep and vibration (same approach as the delivery partner portal). Never throws.
function chime() {
  try {
    navigator.vibrate?.([120, 80, 120]);
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 660;
    gain.gain.value = 0.08;
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.3);
  } catch {
    // A phone that blocks audio still shows the banner.
  }
}

export interface OrdersContextValue {
  book: OrderBook;
  /** True after the first successful load. */
  loaded: boolean;
  /** Message for the newest failed refresh; the last good list stays on screen. */
  error: string | null;
  loading: boolean;
  /** Manual Retry: fetch now. Ignored while a request is in flight. */
  refresh: () => void;
  /** Put an order returned by accept or pack into the list. */
  putOrder: (order: OpsOrder) => void;
  /** Remove an order after a decline. */
  dropOrderLocal: (orderId: string) => void;
}

const OrdersContext = createContext<OrdersContextValue | null>(null);

export function useOrders(): OrdersContextValue {
  const ctx = useContext(OrdersContext);
  if (!ctx) throw new Error("useOrders must be used inside OrdersProvider");
  return ctx;
}

/** Screens that show orders. Other ops screens run no order polling. */
export function showsOrders(pathname: string | null): boolean {
  if (!pathname) return false;
  return /\/vendor\/(home|orders|notifications)(\/|$)/.test(pathname);
}

export function OrdersProvider({ children }: { children: ReactNode }) {
  const { me, refresh: refreshMe } = useVendorMe();
  const visible = useTabVisible();
  const pathname = usePathname();
  const online = me?.isOnline === true;
  const enabled = showsOrders(pathname) && me !== null;

  const [book, setBook] = useState<OrderBook>({});
  const [loaded, setLoaded] = useState(false);
  const [failures, setFailures] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // Bumped after every completed fetch so the poll timer restarts from that moment.
  const [cycle, setCycle] = useState(0);
  const [lastOkAt, setLastOkAt] = useState(0);

  const [alertCount, setAlertCount] = useState(0);
  const [muted, setMuted] = useState(false);
  const seenRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    setMuted(window.localStorage.getItem(SOUND_KEY) === "off");
  }, []);

  const sinceRef = useRef<number | undefined>(undefined);
  const inflightRef = useRef(false);

  // `spinner` is true for a manual Retry only: a background poll must not re-render every screen twice.
  const runFetch = useCallback(async (spinner = false) => {
    if (inflightRef.current) return;
    inflightRef.current = true;
    if (spinner) setLoading(true);
    try {
      const page = await fetchOrders(sinceRef.current);
      sinceRef.current = nextSince(page);
      setBook((prev) => applyOrdersPage(prev, page));
      setLoaded(true);
      setFailures(0);
      setError(null);
      setLastOkAt(Date.now());
    } catch (err) {
      setFailures((f) => f + 1);
      setError(messageFor(err));
    } finally {
      inflightRef.current = false;
      if (spinner) setLoading(false);
      setCycle((c) => c + 1);
    }
  }, []);

  // Orders: poll on the agreed rhythm. A visible tab that has been away for a full interval refreshes at once.
  useEffect(() => {
    if (!enabled) return;
    const delay = ordersPollDelay({ visible, online, failures });
    if (delay === null) return;
    // Immediate fetch only when no failure is pending, so a failing server is never retried without the backoff.
    const dueNow = failures === 0 && (!loaded || Date.now() - lastOkAt >= delay);
    if (visible && dueNow) {
      void runFetch();
      return;
    }
    const timer = setTimeout(() => void runFetch(), delay);
    return () => clearTimeout(timer);
  }, [enabled, visible, online, failures, loaded, lastOkAt, cycle, runFetch]);

  // Heartbeat: records when the store was last seen (it no longer decides whether the store is open). Never in the
  // background, never while offline. It beats once right away and then every minute. It never changes the switch: the
  // answer carries the saved one, so a store switched off on another device shows as off here too. me and refreshMe are
  // read through refs: as effect dependencies, every re-render (the orders poll re-renders every few seconds) would
  // restart the timer and the minute would never finish.
  const meRef = useRef(me);
  meRef.current = me;
  const refreshMeRef = useRef(refreshMe);
  refreshMeRef.current = refreshMe;
  useEffect(() => {
    if (!heartbeatActive({ visible, online })) return;
    let active = true;
    const beat = () => {
      sendHeartbeat().then((res) => {
        // An answer that arrives after the switch was used here is old, so it is ignored.
        const current = meRef.current;
        if (active && current && res.isOnline !== current.isOnline) setVendorMe({ ...current, isOnline: res.isOnline, lastSeenAt: res.lastSeenAt });
      }).catch((err: unknown) => {
        // A refused heartbeat (for example, the store was paused) means the shared state is out of date.
        if ((err as { code?: unknown } | null)?.code === "NOT_APPROVED") void refreshMeRef.current();
      });
    };
    beat();
    const timer = setInterval(beat, HEARTBEAT_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [visible, online]);

  // New offers: the first load only records what is waiting; later ones raise one alert each.
  useEffect(() => {
    if (!loaded) return;
    const { fresh, seen } = newOffers(seenRef.current, book);
    seenRef.current = seen;
    if (fresh.length > 0) {
      setAlertCount((n) => n + fresh.length);
      if (!muted) chime();
    }
  }, [book, loaded, muted]);

  const refresh = useCallback(() => {
    void runFetch(true);
  }, [runFetch]);

  const putOrder = useCallback((order: OpsOrder) => setBook((b) => upsertOrder(b, order)), []);
  const dropOrderLocal = useCallback((orderId: string) => setBook((b) => dropOrder(b, orderId)), []);

  const value = useMemo<OrdersContextValue>(
    () => ({ book, loaded, error, loading, refresh, putOrder, dropOrderLocal }),
    [book, loaded, error, loading, refresh, putOrder, dropOrderLocal],
  );

  // The connection state lives in the top-bar chip (lib/vendor-web/connection), not in a full-width banner.
  return (
    <OrdersContext.Provider value={value}>
      {enabled && alertCount > 0 ? (
        <NewOfferBanner
          count={alertCount}
          muted={muted}
          onMute={() => {
            const next = !muted;
            setMuted(next);
            window.localStorage.setItem(SOUND_KEY, next ? "off" : "on");
          }}
          onDismiss={() => setAlertCount(0)}
        />
      ) : null}
      {children}
    </OrdersContext.Provider>
  );
}
