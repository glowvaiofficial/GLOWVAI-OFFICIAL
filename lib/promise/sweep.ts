// Keeps the promise of placed orders true: while an order still waits for its store or its rider, a time that can no longer be
// kept is changed and the customer is told once. At the end of the day what is left goes to the morning. Run every 15 minutes
// (app/api/cron/stuck-orders) and as soon as a store switches off. Only orders that carry a promise are touched.
import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { notifyCustomer } from "@/lib/shop/notify";
import { invalidateOrdersCache } from "@/lib/shop/ordersCache";
import { orderPincode, isUnassigned } from "@/lib/vendor/orders";
import { aboutText, morningPromise, mustMove, nextMorningAt, promiseNow, promiseTimeOf, type DeliveryPromise } from "./rules";
import { livePromise, ridersFor } from "./store";

type Doc = Record<string, unknown>;
const WAITING = ["PLACED", "VENDOR_ACCEPTED", "PACKED", "READY_FOR_PICKUP"];
const PAGE = 300;

const waits = (o: Doc | undefined): o is Doc => Boolean(o) && WAITING.includes(String(o!.status ?? "")) && !o!.deliveryPartnerId && promiseTimeOf(o!.promise) !== null;

/** What can be promised for this order now: its own store once one has it, else the stores that could still take it. */
async function promiseFor(order: Doc, now: number): Promise<DeliveryPromise | null> {
  const pincode = orderPincode(order);
  if (isUnassigned(order)) return livePromise(pincode, now, order);
  return promiseNow([{ online: true, backAt: null }], await ridersFor(pincode, [], now), now);
}

/** The message in fixed words (lib/shop/notifications/templates.ts): with the time when it is one of the usual ones. */
export function movedMessage(p: DeliveryPromise): "promise_30" | "promise_60" | "promise_later" | "promise_morning" {
  if (p.mode === "NEXT_MORNING") return "promise_morning";
  const about = p.etaMinutes === null ? "" : aboutText(p.etaMinutes);
  return about === "about 30 minutes" ? "promise_30" : about === "about 1 hour" ? "promise_60" : "promise_later";
}

async function moveOne(store: Firestore, id: string, next: DeliveryPromise, now: number): Promise<boolean> {
  const ref = store.collection("orders").doc(id);
  let uid = "";
  const moved = await store.runTransaction(async (tx) => {
    const o = (await tx.get(ref)).data() as Doc | undefined;
    // A store or a rider may have moved on meanwhile.
    if (!waits(o) || !mustMove(promiseTimeOf(o.promise)!, next, now)) return false;
    uid = String(o.userId ?? "");
    const morning = next.mode === "NEXT_MORNING" ? nextMorningAt(now) : 0;
    const was = o.promise as Doc;
    tx.update(ref, {
      promise: { ...was, mode: next.mode, etaAt: next.etaAt, movedAt: now, moves: (Number(was.moves) || 0) + 1 },
      // Held for the morning like a night order; one a store already has only waits for its rider.
      ...(morning ? { openingAt: morning, ...(o.status === "PLACED" ? { offerStartedAt: morning } : {}) } : {}),
      updatedAt: now,
      events: [...(Array.isArray(o.events) ? o.events : []), { at: now, actor: "System", event: `Delivery time changed: ${next.mode === "NEXT_MORNING" ? "the next morning after 9 AM" : next.headline.toLowerCase()}` }],
    });
    return true;
  });
  if (!moved || !uid) return moved;
  invalidateOrdersCache(uid);
  await notifyCustomer(uid, { type: movedMessage(next), relatedId: id });
  return true;
}

/** Never throws. One order that fails does not stop the others. */
export async function sweepPromises(store: Firestore, now = Date.now()): Promise<number> {
  let moved = 0;
  try {
    const snap = await store.collection("orders").where("status", "in", WAITING).limit(PAGE).get();
    for (const d of snap.docs) {
      const o = d.data() as Doc;
      if (!waits(o) || promiseTimeOf(o.promise)!.mode === "NEXT_MORNING") continue;
      try {
        const next = (await promiseFor(o, now)) ?? morningPromise(now);
        if (mustMove(promiseTimeOf(o.promise)!, next, now) && (await moveOne(store, d.id, next, now))) moved += 1;
      } catch (err) {
        console.error("[promise] skipped one order", (err as { code?: string })?.code ?? "UNKNOWN");
      }
    }
  } catch (err) {
    console.error("[promise] sweep failed", (err as { code?: string })?.code ?? "UNKNOWN");
  }
  return moved;
}
