"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/vendor-web/ui/Button";
import { Card } from "@/components/vendor-web/ui/Card";
import { Notice } from "@/components/vendor-web/ui/Notice";
import Link from "next/link";
import { Bell, CircleCheck, CircleX, Package } from "lucide-react";
import { EmptyState } from "@/components/vendor-web/ui/EmptyState";
import { Skeleton } from "@/components/vendor-web/ui/Skeleton";
import { orderAlerts } from "@/lib/vendor-web/ops/orderAlerts";
import { useOrders } from "./OrdersProvider";
import { registerPushToken } from "@/lib/vendor-web/ops/api";
import { messageFor } from "@/lib/vendor-web/ops/copy";
import { VENDOR_APP_NAME, vendorAuth } from "@/lib/vendor-web/firebase";

const SERVICE_WORKER_PATH = "/firebase-messaging-sw.js";

type Support = "checking" | "available" | "unavailable";

/** Browser APIs needed for Web Push, checked without asking for anything. */
function browserHasPush(): boolean {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

export function NotificationsScreen() {
  const { book, loaded, error: ordersError, loading: ordersLoading, refresh } = useOrders();
  const alerts = orderAlerts(Object.values(book));
  const vapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY ?? "";
  const [support, setSupport] = useState<Support>("checking");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ tone: "success" | "error" | "warning"; text: string } | null>(null);

  // Only checks support. Permission is never requested on load.
  useEffect(() => {
    let cancelled = false;
    async function check() {
      if (!vapidKey || !browserHasPush()) {
        setSupport("unavailable");
        return;
      }
      try {
        const { isSupported } = await import("firebase/messaging");
        const ok = await isSupported();
        if (!cancelled) setSupport(ok ? "available" : "unavailable");
      } catch {
        if (!cancelled) setSupport("unavailable");
      }
    }
    void check();
    return () => {
      cancelled = true;
    };
  }, [vapidKey]);

  async function turnOn() {
    setBusy(true);
    setResult(null);
    try {
      if (Notification.permission === "denied") {
        setResult({ tone: "warning", text: "Notifications are blocked for this site. Allow them in your browser settings, then try again." });
        return;
      }
      const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
      if (permission !== "granted") {
        setResult({ tone: "warning", text: "Notifications were not turned on." });
        return;
      }

      const [{ getApp }, { getMessaging, getToken }] = await Promise.all([import("firebase/app"), import("firebase/messaging")]);
      vendorAuth(); // Creates the vendor's named Firebase app if it does not exist yet.
      const messaging = getMessaging(getApp(VENDOR_APP_NAME));
      const registration = await navigator.serviceWorker.register(SERVICE_WORKER_PATH);
      const token = await getToken(messaging, { vapidKey, serviceWorkerRegistration: registration });
      if (!token) {
        setResult({ tone: "error", text: "This browser could not get a notification token. Try again later." });
        return;
      }
      const res = await registerPushToken(token);
      setResult({ tone: "success", text: res.devices > 1 ? `Notifications are on for this browser. ${res.devices} devices are registered.` : "Notifications are on for this browser." });
    } catch (err) {
      setResult({ tone: "error", text: messageFor(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.01em] text-[#0B1B3F] sm:text-[30px]">Notifications</h1>

      <section aria-labelledby="alerts-h" className="flex flex-col gap-3">
        <h2 id="alerts-h" className="text-[17px] font-semibold text-[#0B1B3F]">Recent order updates</h2>
        {!loaded && !ordersError ? <Skeleton lines={3} /> : null}
        {ordersError ? (
          <Notice tone={loaded ? "warning" : "error"} onRetry={refresh} retrying={ordersLoading}>
            {loaded ? "Couldn't refresh" : "We could not load your orders"} · {ordersError}
          </Notice>
        ) : null}
        {loaded && alerts.length === 0 ? <EmptyState title="Nothing yet" body="Updates about your orders appear here: new offers, accepted, packed, delivered and cancelled." /> : null}
        {alerts.length > 0 ? (
          <ul className="vw-card divide-y divide-[#0B1B3F]/[0.08] overflow-hidden rounded-[24px] border border-[#0B1B3F]/[0.09] bg-white">
            {alerts.map((a) => {
              const Icon = a.tone === "action" ? Bell : a.tone === "success" ? CircleCheck : a.tone === "danger" ? CircleX : Package;
              const tint = a.tone === "action" ? "bg-[#EAF2FF] text-[#0057FB]" : a.tone === "success" ? "bg-[#E7F7EE] text-[#136C3A]" : a.tone === "danger" ? "bg-[#FDE8E6] text-[#9B2418]" : "bg-[#EEF1F6] text-[#3F4A63]";
              return (
                <li key={a.id}>
                  <Link href={`/vendor/orders/${encodeURIComponent(a.orderId)}`} className="flex min-h-[60px] items-center gap-3 px-5 py-3 hover:bg-[#F4F8FF]">
                    <span aria-hidden="true" className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${tint}`}>
                      <Icon width={18} height={18} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-semibold text-[#0B1B3F]">{a.title}</span>
                      <span className="block text-[13px] text-[#4F5B76]">{new Date(a.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : null}
      </section>

      <Card title="Order alerts in this browser" description="Get an alert when a new order is offered to your store. You choose this; nothing is asked when the page opens.">
        {support === "checking" ? <p className="text-[14px] text-[#4F5B76]">Checking this browser…</p> : null}
        {support === "unavailable" ? <p className="text-[15px] text-[#0B1B3F]">Notifications are not set up yet.</p> : null}
        {support === "available" ? (
          <Button loading={busy} disabled={busy} onClick={() => void turnOn()}>
            Turn on notifications
          </Button>
        ) : null}
        {result ? (
          <div className="mt-4">
            <Notice tone={result.tone === "success" ? "success" : result.tone === "warning" ? "warning" : "error"}>{result.text}</Notice>
          </div>
        ) : null}
      </Card>
    </div>
  );
}
