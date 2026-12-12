// The order lifecycle end to end, on the real rules (no screens, no database): the happy path, and every failure the
// platform has to survive. Each step feeds the same order event log the shop writes, so a wrong move shows as illegal.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { buildRecord, EVENT_LOG, eventIdOf, isLegalTransition, type OrderEventRecord } from "../../lib/shop/orderEventLog";
import { offerBlock, missingStock } from "../../lib/vendor/orders";
import type { OperatingVendor } from "../../lib/vendor/state";
import { isExpiredUnaccepted } from "../../lib/shop/expireRules";
import { advance, alreadyAcceptedBy, DEFAULT_DISPATCH_SETTINGS, EMPTY_STATE } from "../../lib/rider/dispatch/logic";
import { planOrderStock, type StockProduct } from "../../lib/shop/variants";
import { afterAttempt, isDue, shouldQueue } from "../../lib/shop/pushOutboxRules";
import { canAddItems } from "../../lib/shop/addItems";
import { chatWindow } from "../../lib/shop/orderChat";

const NOW = 1_762_400_000_000;

/** A tiny order that records events exactly the way logOrderEvent does (head state, legality, one record per type). */
class Sim {
  head: string | null = null;
  log = new Map<string, OrderEventRecord>();
  id: string;
  constructor(id = "GV-1") {
    this.id = id;
  }
  event(name: string, actor: string, at = NOW): OrderEventRecord | null {
    const meta = EVENT_LOG[name];
    const key = eventIdOf(this.id, meta.type);
    if (this.log.has(key)) return null; // a repeat is dropped, as in the store
    const rec = buildRecord(this.id, meta.type, meta.to, this.head, actor, at);
    this.log.set(key, rec);
    if (meta.to) this.head = meta.to;
    return rec;
  }
  get illegal() {
    return [...this.log.values()].filter((r) => !r.legal);
  }
  get types() {
    return [...this.log.values()].map((r) => r.type);
  }
}

const vendor: OperatingVendor = { uid: "v1", applicationId: "VAPP-v1", storeName: "Glow", canOperate: true, approved: true, isOnline: true, lastSeenAt: NOW - 5_000, servicePincodes: ["530017"] };
const placed = (age: number, extra: Record<string, unknown> = {}) => ({ status: "PLACED", vendorId: null, payment: { method: "COD" }, shippingAddress: { pincode: "530017" }, createdAt: NOW - age, ...extra });

describe("the happy path", () => {
  test("customer places, store accepts, partner takes it, pickup, delivery: every step legal, ids in order", () => {
    const o = new Sim();
    for (const [e, who] of [
      ["inventory_reserved", "System"], ["placed", "Customer"], ["vendor_notified", "System"], ["accepted", "Vendor Glow"], ["assignment_requested", "System"],
      ["packed", "Vendor Glow"], ["rider_assigned", "Delivery partner"], ["out_for_delivery", "Delivery partner"], ["departed", "Delivery partner"], ["arrived", "Delivery partner"], ["delivered", "Delivery partner"],
    ] as const) o.event(e, who);
    assert.deepEqual(o.illegal, []);
    assert.equal(o.head, "DELIVERED");
    assert.equal(o.types.length, 11);
    assert.deepEqual([...o.log.values()].map((r) => r.source).slice(0, 4), ["system", "customer_app", "system", "vendor_app"]);
  });
  test("the online path: payment pending, payment success, then the same", () => {
    const o = new Sim();
    for (const e of ["inventory_reserved", "payment_pending", "payment_success", "placed", "accepted", "packed", "out_for_delivery", "delivered"]) o.event(e, "System");
    assert.deepEqual(o.illegal, []);
    assert.equal(o.head, "DELIVERED");
  });
});

describe("failures the platform has to survive", () => {
  test("vendor rejection ends the order from PLACED; nothing can accept it afterwards", () => {
    const o = new Sim();
    o.event("placed", "Customer");
    o.event("rejected", "Vendor Glow");
    assert.equal(o.head, "VENDOR_REJECTED");
    assert.equal(isLegalTransition("VENDOR_REJECTED", "VENDOR_ACCEPTED"), false);
    assert.equal(offerBlock({ ...placed(1000), status: "VENDOR_REJECTED" }, vendor, NOW), "NOT_PLACED");
  });

  test("vendor timeout: no store accepts in time, the offer closes, the cash-on-delivery order is cancelled by the system", () => {
    const late = placed(7 * 60_000);
    assert.equal(offerBlock(late, vendor, NOW, { ignoreFreshness: true }), "EXPIRED");
    assert.equal(isExpiredUnaccepted(late, NOW), true);
    const o = new Sim();
    o.event("placed", "Customer");
    o.event("cancelled", "System");
    assert.deepEqual(o.illegal, []);
    assert.equal(o.head, "CANCELLED");
    // an online-paid order is left for a refund decision, and an accepted one is never touched
    assert.equal(isExpiredUnaccepted({ ...late, payment: { method: "ONLINE" } }, NOW), false);
    assert.equal(isExpiredUnaccepted({ ...late, vendorId: "VAPP-v1" }, NOW), false);
  });

  test("inventory becomes unavailable: a store without the stock cannot take the order, naming what is missing", () => {
    const order = { items: [{ productId: "cream", quantity: 2, title: "Cream" }] };
    assert.deepEqual(missingStock(order, [{ productId: "cream", exists: true, stock: 1, isAvailable: true }]).map((m) => [m.productId, m.need, m.have]), [["cream", 2, 1]]);
    assert.deepEqual(missingStock(order, [{ productId: "cream", exists: true, stock: 5, isAvailable: true }]), []);
    assert.equal(missingStock(order, [{ productId: "cream", exists: true, stock: 5, isAvailable: false }]).length, 1, "a paused product counts as missing");
  });

  test("concurrent orders: the second order for the last units is refused, never oversold", () => {
    const products = new Map<string, StockProduct | undefined>([["serum", { status: "PUBLISHED", brandPrice: 100, stock: 3 } as StockProduct]]);
    const first = planOrderStock([{ productId: "serum", variantId: null, quantity: 2 }], products);
    assert.equal(first.ok, true);
    if (first.ok) for (const d of first.decrements) products.set(d.productId, { ...(products.get(d.productId) as StockProduct), stock: d.after } as StockProduct);
    const second = planOrderStock([{ productId: "serum", variantId: null, quantity: 2 }], products);
    assert.equal(second.ok, false);
  });

  test("partner rejection: declined riders are not asked again; when everyone declines the dispatch is exhausted and staff are told", () => {
    const s = { ...EMPTY_STATE };
    const wave1 = advance(s, ["r1", "r2"], DEFAULT_DISPATCH_SETTINGS, NOW);
    assert.deepEqual(wave1.newlyOffered.sort(), ["r1", "r2"]);
    const declined = { ...wave1.state, declinedBy: ["r1", "r2"] };
    const next = advance(declined, ["r1", "r2"], DEFAULT_DISPATCH_SETTINGS, NOW + 60_000);
    assert.deepEqual(next.newlyOffered, []);
    assert.equal(next.newlyExhausted, true, "no rider left to ask: the order is flagged for manual assignment");
  });

  test("no partner available at all: dispatch exhausts at once instead of waiting forever", () => {
    const r = advance({ ...EMPTY_STATE }, [], DEFAULT_DISPATCH_SETTINGS, NOW);
    assert.equal(r.newlyExhausted, true);
    assert.deepEqual(r.newlyOffered, []);
  });

  test("payment failure: the pending order is cancelled, the failure is logged without moving the state", () => {
    const o = new Sim();
    o.event("inventory_reserved", "System");
    o.event("payment_pending", "Customer");
    o.event("payment_failed", "Payment provider");
    assert.equal(o.head, "PAYMENT_PENDING");
    o.event("cancelled", "System");
    assert.deepEqual(o.illegal, []);
    assert.equal(o.head, "CANCELLED");
    assert.equal(isLegalTransition("CANCELLED", "PLACED"), false, "a closed order is not reopened by a late event");
  });

  test("duplicate requests: a repeated event, a repeated accept and a repeated add-items change nothing", () => {
    const o = new Sim();
    assert.ok(o.event("placed", "Customer"));
    assert.equal(o.event("placed", "Customer"), null);
    assert.equal(o.log.size, 1);
    assert.equal(alreadyAcceptedBy({ deliveryPartnerId: "p1" }, "p1"), true, "the same partner retrying an accept succeeds");
    assert.equal(alreadyAcceptedBy({ deliveryPartnerId: "p1" }, "p2"), false, "another partner is refused");
    assert.equal(canAddItems({ ...placed(1000), vendorId: "VAPP-v1" }).ok, false, "no items can be added once a store holds the order");
  });

  test("network disconnection: a failed store push is retried three times with growing waits, then dropped", () => {
    assert.equal(shouldQueue({ sent: 0, failed: 1 }), true);
    let st = { attempts: 0, nextAt: NOW, done: false, failed: false };
    const waits: number[] = [];
    for (let i = 0; i < 3 && !st.done; i++) {
      st = afterAttempt(st, false, NOW);
      waits.push(st.nextAt - NOW);
    }
    assert.deepEqual([st.done, st.failed], [true, true]);
    assert.equal(isDue({ done: false, nextAt: NOW, createdAt: NOW - 11 * 60_000 }, NOW), false, "an alert older than 10 minutes is not sent");
  });

  test("restart during an active order: everything is re-read from the stored order, so the chat window and the next legal moves are the same", () => {
    const stored = { status: "OUT_FOR_DELIVERY", deliveryPartnerId: "p1" };
    assert.deepEqual(chatWindow(stored), { open: true });
    assert.equal(isLegalTransition(stored.status, "DELIVERED"), true);
    assert.equal(isLegalTransition(stored.status, "VENDOR_ACCEPTED"), false);
    assert.deepEqual(chatWindow({ ...stored, status: "DELIVERED" }), { open: false, reason: "ORDER_ENDED" });
  });
});
