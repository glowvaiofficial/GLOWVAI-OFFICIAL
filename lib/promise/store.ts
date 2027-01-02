// Reads what the promise is made of: the stores for a pincode and the riders on duty. The public answer is at most
// PROMISE_CACHE_MS old; an order being placed reads everything again.
import "server-only";
import { loadOnlineRiders, readDispatchSettings } from "@/lib/rider/dispatch/service";
import { riderBlock } from "@/lib/rider/dispatch/logic";
import { MAX_STORES_PER_PINCODE, canFill, storeCanServe, type AvailabilityReader } from "@/lib/catalog/availability";
import { firestoreAvailabilityReader } from "@/lib/catalog/availabilityReader";
import { db } from "@/lib/shop/server";
import { expectedBackAt } from "@/lib/vendor/offline";
import { overlayHours } from "@/lib/vendor/state";
import { loadVendor, operatorOf, storeUidsFor, type VendorRecord } from "@/lib/vendor/store";
import { choseToStay, promiseNow, type DeliveryPromise, type RiderNow, type StoreNow } from "./rules";

type Doc = Record<string, unknown>;
export const PROMISE_CACHE_MS = 15_000;
const CACHE_MAX = 200;

function storeNow(r: VendorRecord, now: number): StoreNow {
  const own = (r.app?.operatingHours ?? {}) as Doc;
  const openTime = overlayHours(r.overlay)?.openTime ?? String(own.openTime ?? "");
  return { online: r.app?.isOnline === true && choseToStay(Number(r.app.onlineAt) || 0, now), backAt: expectedBackAt(r.app, { openTime, isOpenToday: own.isOpenToday !== false }, now) };
}

/** The riders who may carry an order for this pincode: free ones, and busy ones with what they still have to deliver. */
export async function ridersFor(pincode: string, storePincodes: string[], now: number): Promise<RiderNow[]> {
  const [riders, settings] = await Promise.all([loadOnlineRiders(), readDispatchSettings(now)]);
  const pins = storePincodes.length ? storePincodes : [""];
  return riders
    .filter((r) => choseToStay(r.onlineSince ?? 0, now))
    // Free, but an order is waiting that they do not answer: 30 minutes would not be true.
    .filter((r) => !r.silent || r.openCount > 0)
    .filter((r) => pins.some((storePincode) => {
      const why = riderBlock(r, { dropPincode: pincode, storePincode, cod: false }, settings, [], now);
      return why === null || why === "BUSY";
    }))
    .map((r) => ({ open: r.openCount }));
}

/** The promise for this pincode right now. With `order`, only stores that have everything in it count. Throws when something cannot be read. */
export async function livePromise(pincode: string, now = Date.now(), order?: Doc, reader: AvailabilityReader = firestoreAvailabilityReader): Promise<DeliveryPromise | null> {
  const uids = await storeUidsFor(db(), pincode, MAX_STORES_PER_PINCODE);
  const records = await Promise.all(uids.map((uid) => loadVendor(uid, { fresh: Boolean(order) })));
  let serving = records.filter((r) => storeCanServe(operatorOf(r), pincode, now, true));
  if (order) {
    const able = await Promise.all(serving.map((r) => canFill(reader, r.uid, order)));
    // None has everything: the order check words that refusal, the time is not the problem.
    if (able.includes(true)) serving = serving.filter((_, i) => able[i]);
  }
  if (serving.length === 0) return null;
  const riders = await ridersFor(pincode, serving.map((r) => String(r.app?.pincode ?? "")).filter(Boolean), now);
  return promiseNow(serving.map((r) => storeNow(r, now)), riders, now);
}

const cache = new Map<string, { at: number; value: Promise<DeliveryPromise | null> }>();
/** The same answer for everybody at one pincode, shared between requests that come together. */
export function publicPromise(pincode: string, now = Date.now()): Promise<DeliveryPromise | null> {
  const hit = cache.get(pincode);
  if (hit && now - hit.at < PROMISE_CACHE_MS) return hit.value;
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
  const value = livePromise(pincode, now);
  cache.set(pincode, { at: now, value });
  value.catch(() => cache.delete(pincode));
  return value;
}
