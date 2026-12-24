// Tells the owner about stuck orders and unanswered returns with one push to their own phone (rules in ./opsAlertRules.ts).
// Run every 15 minutes by app/api/cron/stuck-orders. Reads only orders that are open or owe a refund, plus the admin's
// record for the few that look stuck.
//
// Who is told: admin_config/opsAlerts { uids: [...] }, customer accounts of GlowVai staff, set by the team. Nobody is told
// while it is empty. What was sent is kept in admin_config/opsAlertState. Nothing about the customer goes into the push.
import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { sendStaffPush } from "./notify";
import { alertText, cleanState, planAlerts, stuckOrder, stuckReturn, type StuckItem } from "./opsAlertRules";

const OPEN = ["PLACED", "VENDOR_REJECTED", "VENDOR_ACCEPTED", "PACKED", "READY_FOR_PICKUP", "OUT_FOR_DELIVERY", "DELIVERY_FAILED"];
const PAGE = 200;
const MONEY_PAGE = 50;
const MAX_PEOPLE = 5;

export async function findStuck(store: Firestore, now: number): Promise<StuckItem[]> {
  const orders = store.collection("orders");
  const [open, paidCancelled, review, asked] = await Promise.all([
    orders.where("status", "in", OPEN).limit(PAGE).get(),
    orders.where("status", "==", "CANCELLED").where("payment.status", "==", "PAID").limit(MONEY_PAGE).get(),
    orders.where("needsReview", "==", true).limit(MONEY_PAGE).get(),
    store.collection("returns").where("status", "in", ["REQUESTED", "RECEIVED"]).limit(MONEY_PAGE).get(),
  ]);
  const rows = new Map([...open.docs, ...paidCancelled.docs, ...review.docs].map((d) => [d.id, d.data()]));
  const suspects = [...rows].filter(([id, o]) => stuckOrder(id, o, null, now));
  const overlays = suspects.length ? await store.getAll(...suspects.map(([id]) => store.collection("admin_orders").doc(id))) : [];
  const out: StuckItem[] = [];
  suspects.forEach(([id, o], i) => {
    const item = stuckOrder(id, o, overlays[i]?.data(), now);
    if (item) out.push(item);
  });
  for (const d of asked.docs) {
    const item = stuckReturn(d.id, d.data(), now);
    if (item) out.push(item);
  }
  return out;
}

export async function alertStuck(store: Firestore, now = Date.now(), push: typeof sendStaffPush = sendStaffPush): Promise<{ stuck: number; told: number; delivered: number }> {
  const config = store.collection("admin_config");
  const [who, saved] = await Promise.all([config.doc("opsAlerts").get(), config.doc("opsAlertState").get()]);
  const listed: unknown = who.data()?.uids;
  const uids = (Array.isArray(listed) ? listed : []).filter((u): u is string => typeof u === "string" && /^[A-Za-z0-9_-]{6,128}$/.test(u)).slice(0, MAX_PEOPLE);
  const items = await findStuck(store, now);
  if (uids.length === 0) return { stuck: items.length, told: 0, delivered: 0 };
  const plan = planAlerts(items, cleanState(saved.data()?.items), now);
  let delivered = 0;
  if (plan.send.length > 0) {
    const text = alertText(plan.send);
    for (const uid of uids) delivered += await push(uid, text);
    // No phone took it: nothing is marked as told, so the next run tries again.
    if (delivered === 0) return { stuck: items.length, told: 0, delivered };
  }
  if (plan.changed) await config.doc("opsAlertState").set({ items: plan.next, updatedAt: now });
  return { stuck: items.length, told: plan.send.length, delivered };
}
