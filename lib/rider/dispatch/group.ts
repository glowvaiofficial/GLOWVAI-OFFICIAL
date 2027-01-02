// Several orders in one ride. Pure: which order may join a rider's trip, and in which order the stops are driven.
import { dropCoords, haversineKm, type Doc } from "../rules";
import { promiseTimeOf } from "../../promise/rules";
import { toMillis } from "../../shop/orderState";

type Point = { lat: number; lng: number };
export const GROUP_MAX = 3;
const MIN = 60_000;

/** The drops in the order that gives the shortest total from the pickup. `minutes(a, b)` is the time between two places. */
export function orderStops<T extends { point: Point }>(pickup: Point, drops: T[], minutes: (a: Point, b: Point) => number): T[] {
  let best = drops;
  let bestTotal = Infinity;
  // Every order is tried: a ride carries a few stops only.
  const walk = (at: Point, left: T[], done: T[], total: number) => {
    if (total >= bestTotal) return;
    if (left.length === 0) {
      best = done;
      bestTotal = total;
      return;
    }
    left.forEach((next, i) => walk(next.point, left.filter((_, j) => j !== i), [...done, next], total + minutes(at, next.point)));
  };
  if (drops.length <= 6) walk(pickup, drops, [], 0);
  return best;
}

const straight = (a: Point, b: Point) => (haversineKm(a, b) / 20) * 60 + 2;

/** May this order ride with the ones the rider already holds? Same store, close drops, placed close together, not picked up
 *  yet, and no order of the trip would miss its promised time. */
export function canJoinTrip(order: Doc, held: Doc[], store: Point | null, rules: { groupingKm: number; groupingMinutes: number }, now: number): boolean {
  const point = dropCoords(order);
  if (!store || !point || held.length === 0 || held.length >= GROUP_MAX) return false;
  const placed = toMillis(order.createdAt) ?? 0;
  const together = held.every((h) => {
    const at = dropCoords(h);
    return at !== null && h.status !== "OUT_FOR_DELIVERY" && h.vendorUid === order.vendorUid &&
      haversineKm(at, point) <= rules.groupingKm && Math.abs((toMillis(h.createdAt) ?? 0) - placed) <= rules.groupingMinutes * MIN;
  });
  if (!together) return false;
  const stops = orderStops(store, [...held, order].map((o) => ({ o, point: dropCoords(o)! })), straight);
  let at = store;
  let arrival = now;
  for (const s of stops) {
    arrival += straight(at, s.point) * MIN;
    at = s.point;
    const promise = promiseTimeOf(s.o.promise);
    if (promise && promise.mode !== "NEXT_MORNING" && promise.etaAt !== null && arrival > promise.etaAt) return false;
  }
  return true;
}
