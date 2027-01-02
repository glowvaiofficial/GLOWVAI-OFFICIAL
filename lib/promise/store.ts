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
import { readDeliveryRules } from "@/lib/delivery/rulesStore";
import { riderPoint } from "@/lib/rider/dispatch/logic";
import type { Point } from "@/lib/shop/routing";
import { vendorLocation } from "@/lib/shop/tracking";
import { tripTo } from "./eta";
import { choseToStay, promiseNow, withTrip, type DeliveryPromise, type RiderNow, type StoreNow } from "./rules";

type Doc = Record<string, unknown>;
export const PROMISE_CACHE_MS = 15_000;
const CACHE_MAX = 200;

function storeNow(r: VendorRecord, now: number, lastMinute: number): StoreNow {
  const own = (r.app?.operatingHours ?? {}) as Doc;
  const openTime = overlayHours(r.overlay)?.openTime ?? String(own.openTime ?? "");
  return { online: r.app?.isOnline === true && choseToStay(Number(r.app.onlineAt) || 0, now, lastMinute), backAt: expectedBackAt(r.app, { openTime, isOpenToday: own.isOpenToday !== false }, now) };
}

/** The riders who may carry an order for this pincode: free ones, and busy ones with what they still have to deliver. */
export async function ridersFor(pincode: string, storePincodes: string[], now: number): Promise<RiderNow[]> {
  const [riders, settings, rules] = await Promise.all([loadOnlineRiders(), readDispatchSettings(now), readDeliveryRules(db(), now)]);
  const pins = storePincodes.length ? storePincodes : [""];
  return riders
    .filter((r) => choseToStay(r.onlineSince ?? 0, now, rules.lastFastMinute))
    // Free, but an order is waiting that they do not answer: 30 minutes would not be true.
    .filter((r) => !r.silent || r.openCount > 0)
    .filter((r) => pins.some((storePincode) => {
      const why = riderBlock(r, { dropPincode: pincode, storePincode, cod: false }, settings, [], now);
      return why === null || why === "BUSY";
    }))
    .map((r) => {
      const at = riderPoint(r, now);
      return { open: r.openCount, ...(at ? { at } : {}) };
    });
}

/** The promise for this pincode right now. With `order`, only stores that have everything in it count; with the customer's
 *  place (`to`), the time is the real one to it. Throws when something cannot be read. */
export async function livePromise(pincode: string, now = Date.now(), order?: Doc, reader: AvailabilityReader = firestoreAvailabilityReader, to?: Point | null): Promise<DeliveryPromise | null> {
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
  const rules = await readDeliveryRules(db(), now);
  const stores = serving.map((r) => storeNow(r, now, rules.lastFastMinute));
  const base = promiseNow(stores, riders, now);
  if (!base || !to || base.mode === "NEXT_MORNING") return base;
  const places = serving.filter((_, i) => stores[i].online).map((r) => vendorLocation(r.app ?? {}, r.overlay)).filter((p): p is Point => p !== null);
  const trip = await tripTo(to, places, riders, rules.packingMinutes);
  return trip ? withTrip(base, trip, rules, now) : base;
}

const cache = new Map<string, { at: number; value: Promise<DeliveryPromise | null> }>();
/** The same answer for everybody at one pincode and spot (about 100 m), shared between requests that come together. */
export function publicPromise(pincode: string, now = Date.now(), to?: Point | null): Promise<DeliveryPromise | null> {
  const spot = to ? { lat: Math.round(to.lat * 1000) / 1000, lng: Math.round(to.lng * 1000) / 1000 } : null;
  const key = spot ? `${pincode}|${spot.lat},${spot.lng}` : pincode;
  const hit = cache.get(key);
  if (hit && now - hit.at < PROMISE_CACHE_MS) return hit.value;
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
  const value = livePromise(pincode, now, undefined, undefined, spot);
  cache.set(key, { at: now, value });
  value.catch(() => cache.delete(key));
  return value;
}
