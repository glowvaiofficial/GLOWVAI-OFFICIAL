// Orders placed while the stores are closed: held until 9 am, then offered for an hour, and never closed before that.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { offerTimesAt } from "../../lib/shop/slots";
import { offerBlock } from "../../lib/vendor/orders";
import { orderStillRinging } from "../../lib/vendor/offerRing";
import { NIGHT_OFFER_WINDOW_MS, heldUntil, offerWindowOf } from "../../lib/vendor/offerWindow";
import { isExpiredUnaccepted } from "../../lib/shop/expireRules";
import { isDueNightOrder, releaseNightOrders } from "../../lib/shop/nightOrders";
import { nearbyShortfall, type AvailabilityReader } from "../../lib/catalog/availability";
import { NIGHT_COPY, liveTrackingView } from "../../lib/shop/tracking";
import type { OperatingVendor } from "../../lib/vendor/state";

const ist = (hour: number, minute = 0, day = 6) => Date.UTC(2026, 10, day, hour, minute) - 5.5 * 3600_000;
const PLACED = ist(22);
const OPEN = ist(9, 0, 7);
const MIN = 60_000;
type Doc = Record<string, unknown>;
const night = (extra: Doc = {}): Doc => ({ orderId: "GV-N", status: "PLACED", vendorId: null, payment: { method: "COD" }, createdAt: PLACED, offerWindowMs: 5 * MIN, ...offerTimesAt(PLACED), shippingAddress: { pincode: "500001" }, items: [{ productId: "p1", quantity: 1 }], ...extra });
const vendor = (extra: Doc = {}) => ({ uid: "a", canOperate: true, isOnline: true, servicePincodes: ["500001"], areaPincodes: null, ...extra }) as unknown as OperatingVendor;

describe("a night order", () => {
  test("no store sees it, nothing rings and it is not closed before opening", () => {
    for (const at of [PLACED, PLACED + 10 * MIN, ist(3, 0, 7), OPEN - 1]) {
      assert.equal(heldUntil(night(), at), OPEN);
      assert.equal(offerBlock(night(), vendor(), at), "HELD");
      assert.equal(orderStillRinging(night(), at), false);
      assert.equal(isExpiredUnaccepted(night(), at), false);
      assert.equal(isDueNightOrder(night(), at), false);
    }
  });
  test("from 9 am stores have an hour to take it, then it closes", () => {
    assert.equal(offerWindowOf(night()), NIGHT_OFFER_WINDOW_MS);
    for (const at of [OPEN, OPEN + 30 * MIN]) {
      assert.equal(offerBlock(night(), vendor(), at), null);
      assert.equal(isDueNightOrder(night(), at), true);
      assert.equal(isExpiredUnaccepted(night(), at), false);
    }
    assert.equal(isExpiredUnaccepted(night(), OPEN + 62 * MIN), true);
  });
  test("staff can send it to one store before opening", () => {
    const sent = night({ dispatch: { targetVendorUid: "a", targetUntil: PLACED + 10 * MIN } });
    assert.equal(offerBlock(sent, vendor(), PLACED + MIN), null);
    assert.equal(offerBlock(sent, vendor({ uid: "b" }), PLACED + MIN), "HELD");
  });
  test("offered again after a store gave it back: the ordinary window", () => {
    const again = night({ offerStartedAt: OPEN + 20 * MIN });
    assert.equal(offerWindowOf(again), 5 * MIN);
    assert.equal(heldUntil(again, OPEN + 20 * MIN), null);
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
