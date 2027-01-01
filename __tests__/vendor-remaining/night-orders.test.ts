// Orders placed while the stores are closed: held until 9 am, then offered until a store takes them.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { offerTimesAt } from "../../lib/shop/slots";
import { offerBlock, toVendorOrder } from "../../lib/vendor/orders";
import { orderStillRinging } from "../../lib/vendor/offerRing";
import { NIGHT_OFFER_WINDOW_MS, heldUntil, offerWindowOf, rideHeldUntil } from "../../lib/vendor/offerWindow";
import { isDueNightOrder, releaseNightOrders } from "../../lib/shop/nightOrders";
import { nearbyShortfall, type AvailabilityReader } from "../../lib/catalog/availability";
import { stuckOrder } from "../../lib/shop/opsAlertRules";
import { mayAskRiders } from "../../lib/rider/dispatch/logic";
import { NIGHT_COPY, NIGHT_PACKED_COPY, liveTrackingView } from "../../lib/shop/tracking";
import type { OperatingVendor } from "../../lib/vendor/state";

const ist = (hour: number, minute = 0, day = 6) => Date.UTC(2026, 10, day, hour, minute) - 5.5 * 3600_000;
const PLACED = ist(22);
const OPEN = ist(9, 0, 7);
const MIN = 60_000;
type Doc = Record<string, unknown>;
const night = (extra: Doc = {}): Doc => ({ orderId: "GV-N", status: "PLACED", vendorId: null, payment: { method: "COD" }, createdAt: PLACED, offerWindowMs: 5 * MIN, ...offerTimesAt(PLACED), shippingAddress: { pincode: "500001" }, items: [{ productId: "p1", quantity: 1 }], ...extra });
const vendor = (extra: Doc = {}) => ({ uid: "a", canOperate: true, isOnline: true, servicePincodes: ["500001"], areaPincodes: null, ...extra }) as unknown as OperatingVendor;

describe("a night order", () => {
  test("a store that is switched on may take it at once, a closed one does not see it, and nothing keeps ringing before opening", () => {
    for (const at of [PLACED, PLACED + 10 * MIN, ist(3, 0, 7), OPEN - 1]) {
      assert.equal(heldUntil(night(), at), OPEN);
      assert.equal(offerBlock(night(), vendor(), at), null);
      assert.equal(offerBlock(night(), vendor({ isOnline: false }), at), "OFFLINE");
      assert.equal(orderStillRinging(night(), at), false);
      assert.equal(isDueNightOrder(night(), at), false);
    }
  });
  test("from 9 am stores have an hour to take it, and it stays open after that", () => {
    assert.equal(offerWindowOf(night()), NIGHT_OFFER_WINDOW_MS);
    for (const at of [OPEN, OPEN + 30 * MIN, OPEN + 62 * MIN, OPEN + 600 * MIN]) {
      assert.equal(offerBlock(night(), vendor(), at), null);
      assert.equal(isDueNightOrder(night(), at), true);
    }
  });
  test("staff can send it to one store before opening", () => {
    const sent = night({ dispatch: { targetVendorUid: "a", targetUntil: PLACED + 10 * MIN } });
    assert.equal(offerBlock(sent, vendor(), PLACED + MIN), null);
    assert.equal(offerBlock(sent, vendor({ uid: "b" }), PLACED + MIN), "TARGETED");
  });
  test("offered again after a store gave it back: the ordinary window", () => {
    const again = night({ offerStartedAt: OPEN + 20 * MIN });
    assert.equal(offerWindowOf(again), 5 * MIN);
    assert.equal(heldUntil(again, OPEN + 20 * MIN), null);
  });
  test("a store that took it in the night sees no countdown and when the customer expects it", () => {
    const view = toVendorOrder(night(), { uid: "a", isOffer: true, orderId: "GV-N", now: ist(2, 0, 7) });
    assert.equal(view.offerExpiresAt, undefined);
    assert.equal(view.deliverFrom, OPEN);
    const day = toVendorOrder(night(), { uid: "a", isOffer: true, orderId: "GV-N", now: OPEN + MIN });
    assert.equal(day.offerExpiresAt, OPEN + 60 * MIN);
    assert.equal(day.deliverFrom, undefined);
  });
  test("riders are asked from 7 in the morning, and the customer reads that it comes then", () => {
    const packed = night({ status: "PACKED", vendorId: "VAPP-a", vendorUid: "a", vendorAcceptedAt: ist(23) });
    assert.equal(rideHeldUntil(packed, ist(2, 0, 7)), ist(7, 0, 7));
    assert.equal(mayAskRiders(packed, null, ist(2, 0, 7)), false);
    assert.equal(mayAskRiders(packed, null, ist(7, 0, 7)), true);
    assert.equal(rideHeldUntil(night({ openingAt: undefined }), ist(12)), null);
    const view = (order: Doc, now: number) => liveTrackingView({ order, overlay: null, now, orderId: "GV-N", rider: null, riderFirstName: "", store: null, storePhone: null } as never);
    assert.equal(view(packed, ist(2, 0, 7)).title, NIGHT_PACKED_COPY.title);
    assert.notEqual(view(packed, ist(8, 0, 7)).title, NIGHT_PACKED_COPY.title);
  });
  test("the owner is not told at night that a taken order is slow", () => {
    const taken = night({ status: "VENDOR_ACCEPTED", vendorId: "VAPP-a", vendorAcceptedAt: ist(23), updatedAt: ist(23) });
    assert.equal(stuckOrder("GV-N", taken, null, ist(6, 0, 7)), null);
    assert.equal(stuckOrder("GV-N", taken, null, OPEN + 120 * MIN)?.reason, "store has not packed it");
  });
  test("a day order is untouched", () => {
    const day = night({ createdAt: ist(12), offerStartedAt: undefined, openingAt: undefined });
    assert.equal(offerBlock(day, vendor(), ist(12)), null);
    assert.equal(offerWindowOf(day), 5 * MIN);
    assert.equal(isDueNightOrder(day, ist(12, 1)), false);
  });
  test("opening rings each order once, and one failure does not stop the rest", async () => {
    const claimed = new Set<string>();
    const rung: string[] = [];
    const deps = {
      claim: async (_s: unknown, id: string) => (claimed.has(id) ? false : (claimed.add(id), true)),
      ringPool: async (_s: unknown, id: string, pin: string) => {
        if (id === "bad") throw new Error("x");
        rung.push(`${id}:${pin}`);
      },
    };
    const rows = ["bad", "n1", "n2"].map((id) => ({ id, order: night() })).concat([{ id: "taken", order: night({ vendorId: "VAPP-a" }) }]);
    assert.equal(await releaseNightOrders({} as never, rows, OPEN - 1, deps), 0);
    assert.equal(await releaseNightOrders({} as never, rows, OPEN + MIN, deps), 2);
    assert.equal(await releaseNightOrders({} as never, rows, OPEN + 2 * MIN, deps), 0);
    assert.deepEqual(rung, ["n1:500001", "n2:500001"]);
  });
  test("a store switched off for the night still counts for its stock, but not in the day", async () => {
    const reader: AvailabilityReader = {
      storesServing: async () => [vendor({ isOnline: false })],
      optionIds: async () => new Map(),
      stockLines: async () => new Map([["p1", { exists: true, stock: 5, isAvailable: true }]]),
    };
    assert.deepEqual(await nearbyShortfall(reader, night(), "500001", PLACED), []);
    assert.deepEqual(await nearbyShortfall(reader, night(), "500001", ist(12)), ["p1"]);
  });
  test("the customer reads that it is for the morning, and not that no store took it", () => {
    const view = liveTrackingView({ order: night(), overlay: null, now: PLACED + 30 * MIN, orderId: "GV-N", rider: null, riderFirstName: "", store: null, storePhone: null } as never);
    assert.equal(view.title, NIGHT_COPY.title);
    assert.equal(view.phaseBody, NIGHT_COPY.body);
    assert.equal(view.phase, "confirming");
  });
});
