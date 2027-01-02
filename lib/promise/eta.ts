// One working out of the delivery time: packing and the wait for a rider (they run side by side), then the road to the customer.
// ETA = the later of (packing) and (wait for a rider + rider to the store) + store to customer.
import "server-only";
import { routeBetween, type Point } from "@/lib/shop/routing";
import { ETA_HANDOVER_MIN, ETA_SPEED_KMH, haversineKm } from "@/lib/shop/tracking";
import { DELIVERY_ETA_MINUTES } from "@/lib/shop/delivery";
import type { RiderNow, Trip } from "./rules";

const estimate = (km: number) => (km / ETA_SPEED_KMH) * 60 + ETA_HANDOVER_MIN;

async function leg(from: Point, to: Point): Promise<{ minutes: number; km: number; road: boolean }> {
  const route = await routeBetween(from, to).catch(() => null);
  if (route) return { minutes: route.durationMin, km: route.distanceM / 1000, road: true };
  const km = haversineKm(from, to);
  return { minutes: estimate(km), km, road: false };
}

/** Null when a place is unknown or no rider is on duty: then the time is said as before. */
export async function tripTo(customer: Point, stores: Point[], riders: RiderNow[], packingMinutes: number): Promise<Trip | null> {
  if (stores.length === 0 || riders.length === 0) return null;
  // The nearest store that is on is the pickup point until one accepts.
  const store = stores.reduce((a, b) => (haversineKm(b, customer) < haversineKm(a, customer) ? b : a));
  // ponytail: a delivery a rider still has counts as half an hour, as in ./rules.ts.
  const toStore = riders
    .map((r) => ({ at: r.at, wait: r.open * DELIVERY_ETA_MINUTES, guess: r.open * DELIVERY_ETA_MINUTES + (r.at ? estimate(haversineKm(r.at, store)) : 0) }))
    .reduce((a, b) => (b.guess < a.guess ? b : a));
  const [road, pickup] = await Promise.all([leg(store, customer), toStore.at && toStore.wait === 0 ? leg(toStore.at, store) : null]);
  return {
    minutes: Math.ceil(Math.max(packingMinutes, toStore.wait + (pickup?.minutes ?? 0)) + road.minutes),
    baseMinutes: Math.ceil(packingMinutes + road.minutes),
    km: Math.round(road.km * 10) / 10,
    travel: road.road ? "ROAD" : "ESTIMATE",
  };
}
