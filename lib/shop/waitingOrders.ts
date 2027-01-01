// Orders waiting for a store. They never run out (owner decision, 25 Dec 2026): the stores are asked again and again until one
// accepts or the customer cancels. The system ends one only when no store near the customer has the item (./noStock.ts). This is what asks them: the vendor order
// list and the availability check (both throttled), the 15-minute schedule, opening time and the daily cron.
import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { offerStartOf } from "@/lib/vendor/offerWindow";
import { orderStillRinging } from "@/lib/vendor/offerRing";
import { notifyOfferPool, repeatOfferRings } from "@/lib/vendor/notify";
import { ridersStillNeeded } from "@/lib/rider/dispatch/service";
import { releaseNightOrders } from "./nightOrders";
import { closeExpiredUnpaid } from "./pendingOrders";
import { askInRounds } from "./keepOffering";
import { sweepBreaks } from "@/lib/vendor/closing";

type Doc = Record<string, unknown>;
type PlacedRow = { id: string; order: Doc };

let lastSweep = 0;
const SWEEP_GAP_MS = 30_000;
let lastUnpaid = 0;
const UNPAID_GAP_MS = 5 * 60_000;
/** As many as one night may bring. Only waiting orders are read, so this is normally a handful. */
const SWEEP_LIMIT = 300;

// Oldest first.
async function readPlaced(store: Firestore): Promise<PlacedRow[]> {
  const snap = await store.collection("orders").where("status", "==", "PLACED").limit(SWEEP_LIMIT).get();
  return snap.docs.map((d) => ({ id: d.id, order: d.data() as Doc })).sort((a, b) => offerStartOf(a.order) - offerStartOf(b.order));
}

/** One round over every waiting order. Returns how many stores may be rung for now. */
async function askStores(store: Firestore, now: number): Promise<number> {
  const placed = await readPlaced(store);
  await releaseNightOrders(store, placed, now, { ringPool: notifyOfferPool });
  await repeatOfferRings(store, placed);
  return placed.filter((p) => orderStillRinging(p.order, now)).length;
}

/** Asks the stores again for the orders still waiting (at most once per 30 s per server instance). Never throws. */
export async function sweepWaitingOrders(store: Firestore, now = Date.now()): Promise<number> {
  if (now - lastSweep < SWEEP_GAP_MS) return 0;
  lastSweep = now;
  await sweepBreaks(store, now).catch(() => 0);
  // Beside it, every few minutes: units held by payments nobody finished go back on sale.
  if (now - lastUnpaid >= UNPAID_GAP_MS) {
    lastUnpaid = now;
    await closeExpiredUnpaid(store, now).catch(() => 0);
  }
  try {
    return await askStores(store, now);
  } catch (err) {
    console.error("[waiting-orders] sweep failed", (err as { code?: string })?.code ?? "UNKNOWN");
    return 0;
  }
}

/** Keeps asking stores and riders for a few minutes, while anything waits. Run after the answer by the schedules. */
export const askWhileWaiting = (store: Firestore): Promise<number> =>
  askInRounds(async () => {
    const [stores, riders] = await Promise.all([askStores(store, Date.now()), ridersStillNeeded()]);
    return stores > 0 || riders;
  });

/** Opening time: rings the stores for the orders placed overnight. Not throttled, unlike the sweep. */
export async function openShop(store: Firestore, now = Date.now()): Promise<number> {
  return releaseNightOrders(store, await readPlaced(store), now, { ringPool: notifyOfferPool });
}
