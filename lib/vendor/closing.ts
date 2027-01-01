// Switches stores off at their own closing time and reminds them once when it is time to open. Run every 15 minutes by
// app/api/cron/stuck-orders, so a store closes up to 15 minutes late. Orders a store already accepted are not touched.
import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { sendPartnerNotice } from "@/lib/shop/partnerNoticeSend";
import { istClock } from "@/lib/shop/slots";
import { noteVendorActivity } from "./activityStore";
import { CLOSING_REASON, closingOf, reminderOf } from "./closingRules";
import { closingAt } from "@/lib/promise/rules";
import { offlineOf } from "./offline";
import { isOfferFor } from "./orders";
import { operatingVendor, overlayHours } from "./state";
import { loadVendor, operatorOf, patchCachedApplication } from "./store";

type Doc = Record<string, unknown>;
// ponytail: one page of each, enough for one city; page through them when there are more stores.
const PAGE = 300;

const CLOSED_TEXT = { title: "Your store is closed for today", body: "It is past your closing time, so we switched the store off. Still open? Switch it on again on Home." };
const OPEN_TEXT = { title: "Time to open your store", body: "Your store is off. Switch it on in the app to get today's orders." };

const millis = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const dayKey = (now: number): string => {
  const c = istClock(now);
  return `${c.year}-${c.month + 1}-${c.day}`;
};

function hoursOf(app: Doc, overlay: Doc | null) {
  const own = (app.operatingHours ?? {}) as Doc;
  const hours = overlayHours(overlay) ?? { openTime: String(own.openTime ?? ""), closeTime: String(own.closeTime ?? "") };
  return { hours, isOpenToday: own.isOpenToday !== false };
}

async function closeOne(store: Firestore, uid: string, orders: Doc[], now: number): Promise<boolean> {
  const record = await loadVendor(uid, { fresh: true });
  if (!record.app) return false;
  const vendor = operatorOf(record);
  const orderWaiting = orders.some((o) => isOfferFor(o, vendor, now));
  const ref = store.collection("vendorApplications").doc(vendor.applicationId);
  const patch = { isOnline: false, updatedAt: now, pauseReason: CLOSING_REASON, pausedAt: now, autoClosedAt: now, offline: { kind: "CLOSED_TODAY", backAt: null, at: now } };
  // Read again inside the transaction: a store that switched itself on a moment ago stays on.
  const done = await store.runTransaction(async (tx) => {
    const app = (await tx.get(ref)).data() as Doc | undefined;
    if (!app) return false;
    const fresh = operatingVendor(uid, app, record.overlay);
    const verdict = closingOf({ isOnline: fresh.isOnline, canOperate: fresh.canOperate, hours: hoursOf(app, record.overlay).hours, onlineAt: millis(app.onlineAt), orderWaiting }, now);
    if (verdict !== "CLOSE") return false;
    tx.update(ref, patch);
    return true;
  });
  if (!done) return false;
  patchCachedApplication(uid, patch);
  await noteVendorActivity(uid, [{ kind: "OFFLINE", from: "", to: CLOSING_REASON }], now);
  await sendPartnerNotice(store, { role: "vendor", id: uid, type: "store_closed", key: `closed-${now}`, text: CLOSED_TEXT }, now);
  return true;
}

async function remindOne(store: Firestore, uid: string, now: number): Promise<boolean> {
  const record = await loadVendor(uid, { fresh: true });
  if (!record.app) return false;
  const vendor = operatorOf(record);
  const verdict = reminderOf({ isOnline: vendor.isOnline, canOperate: vendor.canOperate, ...hoursOf(record.app, record.overlay), autoClosedAt: millis(record.app.autoClosedAt) }, now);
  if (verdict === "LATER") return false;
  const sent = verdict === "NOW" && (await sendPartnerNotice(store, { role: "vendor", id: uid, type: "store_opening", key: `opening-${dayKey(now)}`, text: OPEN_TEXT }, now));
  // Cleared either way, so the store is not read again until its next closing.
  await store.collection("vendorApplications").doc(vendor.applicationId).update({ autoClosedAt: null });
  patchCachedApplication(uid, { autoClosedAt: null });
  return sent;
}

/** One store that fails must not stop the others. */
async function countDone(uids: string[], run: (uid: string) => Promise<boolean>): Promise<number> {
  let n = 0;
  for (const uid of uids) {
    try {
      if (await run(uid)) n += 1;
    } catch (err) {
      console.error("[store-closing] skipped one store", (err as { code?: string })?.code ?? "UNKNOWN");
    }
  }
  return n;
}

const BREAK_TEXT = { title: "Your break time is over", body: "Tap to go online. Orders may be waiting for your store." };
const STAY_TEXT = { title: "Please stay online till 9:30 PM", body: "Tonight's orders can then still be delivered." };
let lastBreaks = 0;

/** Stores whose break is over are told once; they go online themselves. Also run with every look at waiting orders, so it is seldom late. */
export async function sweepBreaks(store: Firestore, now = Date.now()): Promise<number> {
  if (now - lastBreaks < 30_000) return 0;
  lastBreaks = now;
  const snap = await store.collection("vendorApplications").where("offline.backAt", "<=", now).limit(PAGE).get();
  return countDone(snap.docs.filter((d) => d.id.startsWith("VAPP-")).map((d) => d.id.slice(5)), async (uid) => {
    const off = offlineOf((await loadVendor(uid, { fresh: true })).app);
    if (off?.kind !== "BREAK" || off.backAt === null || off.backAt > now || now - off.backAt > 60 * 60_000) return false;
    return sendPartnerNotice(store, { role: "vendor", id: uid, type: "break_over", key: `break-${off.backAt}`, text: BREAK_TEXT }, now);
  });
}

/** From 8:55 pm stores that are on are asked once to stay until closing. */
async function askToStay(store: Firestore, on: string[], now: number): Promise<number> {
  const left = closingAt(now) - now;
  if (left <= 5 * 60_000 || left > 35 * 60_000) return 0;
  return countDone(on, (uid) => sendPartnerNotice(store, { role: "vendor", id: uid, type: "stay_open", key: `stay-${dayKey(now)}`, text: STAY_TEXT }, now));
}

export async function sweepClosing(store: Firestore, now = Date.now()): Promise<{ closed: number; reminded: number }> {
  const apps = store.collection("vendorApplications");
  const [on, off, placed] = await Promise.all([
    apps.where("isOnline", "==", true).limit(PAGE).get(),
    apps.where("autoClosedAt", ">", 0).limit(PAGE).get(),
    store.collection("orders").where("status", "==", "PLACED").limit(PAGE).get(),
  ]);
  const uids = (docs: { id: string }[]) => docs.filter((d) => d.id.startsWith("VAPP-")).map((d) => d.id.slice(5));
  const orders = placed.docs.map((d) => d.data() as Doc);
  const reminded = await countDone(uids(off.docs), (uid) => remindOne(store, uid, now));
  await askToStay(store, uids(on.docs), now);
  const closed = await countDone(uids(on.docs), (uid) => closeOne(store, uid, orders, now));
  return { closed, reminded };
}
