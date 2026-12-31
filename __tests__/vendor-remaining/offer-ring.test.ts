import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { alertFree, mayRingAgain, offerTag, orderStillRinging, parseRingChannel, ringCheckDue, ringDue, ringEntryOf, ringNotification, RING_CHECK_GAP_MS, RING_FAST_REPEATS, RING_GAP_MS, RING_TOGETHER_MS } from "../../lib/vendor/offerRing";
import { notifyVendorOfferWith, sendOfferBySender, type OfferMessage, type OfferPushDeps } from "../../lib/vendor/push";
import type { OperatingVendor } from "../../lib/vendor/state";

const NOW = 1_800_000_000_000;
const RING_TOKEN = "fcm-device-token-ring-aaaaaaaaaaaaa";
const OLD_TOKEN = "fcm-device-token-old-bbbbbbbbbbbbbb";
const EXPO_TOKEN = "ExponentPushToken[aaaaaaaaaaaa1111]";
const MSG: OfferMessage = { title: "T", body: "B", data: { type: "vendor_offer", orderId: "GV-1" } };

const vendor: OperatingVendor = {
  uid: "v1", applicationId: "VAPP-v1", storeName: "Store", canOperate: true, approved: true, isOnline: true,
  lastSeenAt: NOW - 60 * 60_000, servicePincodes: ["500001"], areaPincodes: null,
};
const order = (over: Record<string, unknown> = {}) => ({ status: "PLACED", vendorId: null, createdAt: NOW - 60_000, shippingAddress: { pincode: "500001" }, ...over });
const entry = { lastAt: NOW - RING_GAP_MS, repeats: 0 };
const check = (over: Partial<Parameters<typeof mayRingAgain>[0]> = {}) => mayRingAgain({ order: order(), overlay: undefined, vendor, entry, now: NOW, ...over });

describe("ring channel of a registration", () => {
  test("only the one known channel is accepted; anything else is the ordinary channel", () => {
    assert.equal(parseRingChannel({ ringChannel: "new-orders-ring" }), "new-orders-ring");
    for (const body of [{}, null, { ringChannel: "new-orders" }, { ringChannel: 1 }, { ringChannel: ["new-orders-ring"] }]) assert.equal(parseRingChannel(body), null);
  });

  test("the Android notification follows the app's contract", () => {
    assert.deepEqual(ringNotification("GV-1"), { channelId: "new-orders-ring", sound: "new_order_ring", tag: "offer-GV-1" });
    assert.equal(offerTag("GV-2"), "offer-GV-2");
  });
});

describe("which devices ring", () => {
  function setup() {
    const seen: { tokens: string[]; ring: boolean[] }[] = [];
    const deps: OfferPushDeps = {
      loadTokens: async () => [
        { id: "a", token: OLD_TOKEN, ringChannel: "" },
        { id: "b", token: RING_TOKEN, ringChannel: "new-orders-ring" },
        { id: "c", token: EXPO_TOKEN, tokenType: "EXPO", ringChannel: "new-orders-ring" },
      ],
      send: async (tokens, _message, _types, ring) => {
        seen.push({ tokens, ring });
        return { successCount: tokens.length, failureCount: 0, invalidIndexes: [] };
      },
      removeTokens: async () => {},
      log: () => {},
    };
    return { seen, deps };
  }

  test("an offer rings only on FCM devices that registered the channel", async () => {
    const { seen, deps } = setup();
    assert.deepEqual(await notifyVendorOfferWith(deps, "v1", "GV-1"), { sent: 3, failed: 0, removed: 0, rung: 1 });
    assert.deepEqual(seen[0].ring, [false, true, false]);
  });

  test("other messages (cancelled, rider coming) never ring", async () => {
    const { seen, deps } = setup();
    assert.deepEqual(await notifyVendorOfferWith(deps, "v1", "GV-1", MSG), { sent: 3, failed: 0, removed: 0 });
    assert.deepEqual(seen[0].ring, [false, false, false]);
  });

  test("a repeat goes to ring devices only", async () => {
    const { seen, deps } = setup();
    await notifyVendorOfferWith(deps, "v1", "GV-1", undefined, { ringOnly: true });
    assert.deepEqual(seen, [{ tokens: [RING_TOKEN], ring: [true] }]);
  });

  test("a late retry for an order no longer waiting reaches every device on the ordinary channel", async () => {
    const { seen, deps } = setup();
    assert.deepEqual(await notifyVendorOfferWith(deps, "v1", "GV-1", undefined, { noRing: true }), { sent: 3, failed: 0, removed: 0 });
    assert.deepEqual(seen[0].ring, [false, false, false]);
  });

  test("ring tokens use the ring sender and rejected tokens map back to their place", async () => {
    const calls: Record<string, string[]> = {};
    const sender = (name: string, invalidIndexes: number[] = []) => async (tokens: string[]) => {
      calls[name] = tokens;
      return { successCount: tokens.length - invalidIndexes.length, failureCount: invalidIndexes.length, invalidIndexes };
    };
    const r = await sendOfferBySender([OLD_TOKEN, RING_TOKEN, EXPO_TOKEN], ["FCM", "FCM", "EXPO"], MSG, { FCM: sender("FCM"), EXPO: sender("EXPO"), RING: sender("RING", [0]) }, [false, true, false]);
    assert.deepEqual(calls, { RING: [RING_TOKEN], FCM: [OLD_TOKEN], EXPO: [EXPO_TOKEN] });
    assert.deepEqual(r, { successCount: 2, failureCount: 1, invalidIndexes: [1] });
  });
});

describe("two orders that open together", () => {
  test("one alert for the store; the same order and a later one ring", () => {
    const last = { orderId: "A", at: 1_000_000 };
    assert.equal(alertFree(undefined, "A", 1_000_000), true);
    assert.equal(alertFree(last, "B", 1_000_500), false);
    assert.equal(alertFree(last, "A", 1_000_500), true);
    assert.equal(alertFree(last, "B", 1_000_000 + RING_TOGETHER_MS), true);
  });
});

describe("ringing again", () => {
  test("a waiting order at an eligible store rings again, even with the app closed", () => {
    assert.equal(check(), true);
  });

  test("at least 45 s apart, and slower after five repeats", () => {
    assert.equal(RING_GAP_MS, 45_000);
    assert.equal(RING_FAST_REPEATS, 5);
    assert.equal(ringDue({ lastAt: NOW - 44_999, repeats: 0 }, NOW), false);
    assert.equal(ringDue({ lastAt: NOW - 45_000, repeats: 4 }, NOW), true);
    assert.equal(ringDue({ lastAt: NOW - 45_000, repeats: 5 }, NOW), false);
    assert.equal(ringDue(null, NOW), false);
  });

  test("a tracking poll looks at one order at most every 15 s, and orders do not hold each other back", () => {
    const seen = new Map<string, number>();
    assert.equal(ringCheckDue(seen, "GV-1", NOW), true);
    assert.equal(ringCheckDue(seen, "GV-1", NOW + RING_CHECK_GAP_MS - 1), false);
    assert.equal(ringCheckDue(seen, "GV-2", NOW + 1), true);
    assert.equal(ringCheckDue(seen, "GV-1", NOW + RING_CHECK_GAP_MS), true);
    for (let i = 0; i < 2_000; i++) ringCheckDue(seen, `GV-x${i}`, NOW);
    assert.ok(seen.size <= 500);
  });

  test("stops when the order is taken, cancelled, or handled by staff, never because time passed", () => {
    assert.equal(check({ order: undefined }), false);
    assert.equal(check({ order: order({ vendorUid: "v2", vendorId: "VAPP-v2" }) }), false);
    assert.equal(check({ order: order({ status: "CANCELLED" }) }), false);
    assert.equal(check({ overlay: { fulfilment: "CANCELLED" } }), false);
    assert.equal(check({ overlay: { fulfilment: "CREATED" } }), true);
    assert.equal(check({ order: order({ createdAt: NOW - 5 * 60_000 }) }), true);
    assert.equal(orderStillRinging(order({ createdAt: NOW - 3 * 60 * 60_000 }), NOW), true);
  });

  test("stops when the store declined, went offline or was paused, not because its app has been closed for days", () => {
    assert.equal(check({ order: order({ dispatch: { declinedBy: ["v1"] } }) }), false);
    assert.equal(check({ vendor: { ...vendor, isOnline: false } }), false);
    assert.equal(check({ vendor: { ...vendor, canOperate: false } }), false);
    assert.equal(check({ vendor: { ...vendor, servicePincodes: ["500002"] } }), false);
    assert.equal(check({ vendor: { ...vendor, lastSeenAt: NOW - 25 * 60 * 60_000 } }), true);
  });

  test("the stored entry: first ring has no count, a broken count never allows more", () => {
    assert.deepEqual(ringEntryOf({ stores: { v1: { lastAt: 5 } } }, "v1"), { lastAt: 5, repeats: 0 });
    assert.deepEqual(ringEntryOf({ stores: { v1: { lastAt: 5, repeats: "x" } } }, "v1"), { lastAt: 5, repeats: RING_FAST_REPEATS });
    assert.equal(ringEntryOf({ stores: {} }, "v1"), null);
    assert.equal(ringEntryOf(undefined, "v1"), null);
  });
});
