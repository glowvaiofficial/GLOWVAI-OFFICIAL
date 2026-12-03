import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyBroadcastDismiss, applyBroadcastRead, categoryOfType, countUnread, emptyState, linkForPersonal, mergeInbox, sanitiseLink, stateFrom, visibleBroadcasts,
  type BroadcastDoc, type InboxItem,
} from "../../lib/shop/notifications/inbox";
import { eventsForOrder, EVENT_TYPE } from "../../lib/shop/orderEventRules";
import { renderNotification } from "../../lib/shop/notifications/templates";
import { notifyOnce } from "../../lib/shop/internalNotify";

const NOW = 1_800_000_000_000;
const bc = (id: string, createdAt: number, over: Partial<BroadcastDoc> = {}): BroadcastDoc => ({ id, type: "new_offer", title: "Festive offer", body: "Save on skincare.", imageUrl: null, link: { kind: "coupon", value: "GLOW10" }, createdAt, status: "active", audience: { kind: "all" }, ...over });
const personal = (id: string, createdAt: number, type = "order_placed", readAt: number | null = null): InboxItem => ({ id, type, category: categoryOfType(type), title: "t", body: "b", imageUrl: null, link: linkForPersonal(type, "order", "ORD-1234"), relatedType: "order", relatedId: "ORD-1234", createdAt, readAt });

test("every order event has fixed copy", () => {
  for (const type of Object.values(EVENT_TYPE)) assert.ok(renderNotification(type), type);
  assert.equal(renderNotification("order_rejected")?.title, "Order not accepted");
  assert.equal(renderNotification("refund_initiated")?.title, "Refund started");
  assert.equal(renderNotification("refund_completed")?.title, "Refund completed");
});

test("categories and links", () => {
  assert.equal(categoryOfType("order_delivered"), "orders");
  assert.equal(categoryOfType("bc_new_coupon"), "offers");
  assert.equal(categoryOfType("bc_new_brand"), "new");
  assert.equal(categoryOfType("review_approved"), "account");
  assert.deepEqual(linkForPersonal("out_for_delivery", "order", "ORD-1234"), { kind: "tracking", value: "ORD-1234" });
  assert.deepEqual(linkForPersonal("order_cancelled", "order", "ORD-1234"), { kind: "order", value: "ORD-1234" });
  assert.equal(linkForPersonal("order_placed", "order", null), null);
});

test("sanitiseLink refuses unsafe targets", () => {
  assert.deepEqual(sanitiseLink({ kind: "path", value: "/orders" }), { kind: "path", value: "/orders" });
  for (const value of ["//evil.com", "https://evil.com", "/a/../b", "javascript:alert(1)", "orders"]) assert.equal(sanitiseLink({ kind: "path", value }), null, value);
  assert.equal(sanitiseLink({ kind: "product", value: "a b" }), null);
  assert.equal(sanitiseLink({ kind: "weird", value: "x" }), null);
  assert.deepEqual(sanitiseLink({ kind: "coupon", value: "GLOW10" }), { kind: "coupon", value: "GLOW10" });
});

test("broadcasts: only newer than the account, active, for everyone, not dismissed", () => {
  const docs = [bc("a", NOW - 1000), bc("old", NOW - 90_000_000), bc("w", NOW - 500, { status: "withdrawn" }), bc("seg", NOW - 400, { audience: { kind: "concern" } }), bc("d", NOW - 300), bc("bad", NOW - 200, { type: "nonsense" })];
  const state = applyBroadcastDismiss(emptyState(), ["bc_d"], ["bc_d"], NOW);
  const seen = visibleBroadcasts(docs, state, { accountCreatedAt: NOW - 3_600_000, offersOn: true });
  assert.deepEqual(seen.map((i) => i.id), ["bc_a"]);
  assert.equal(seen[0].category, "offers");
});

test("offers preference off hides every broadcast", () => {
  assert.deepEqual(visibleBroadcasts([bc("a", NOW)], emptyState(), { accountCreatedAt: 0, offersOn: false }), []);
});

test("merge: personal + broadcasts newest first, category filter, broadcasts on first page only", () => {
  const b = visibleBroadcasts([bc("a", NOW - 50)], emptyState(), { accountCreatedAt: 0, offersOn: true });
  const p = [personal("p1", NOW - 100), personal("p2", NOW)];
  assert.deepEqual(mergeInbox(p, b, null, true).map((i) => i.id), ["p2", "bc_a", "p1"]);
  assert.deepEqual(mergeInbox(p, b, "offers", true).map((i) => i.id), ["bc_a"]);
  assert.deepEqual(mergeInbox(p, b, "orders", true).map((i) => i.id), ["p2", "p1"]);
  assert.deepEqual(mergeInbox(p, b, null, false).map((i) => i.id), ["p2", "p1"]);
});

test("read state: one id, then all; ids that are not visible are ignored", () => {
  const docs = [bc("a", NOW - 50), bc("b", NOW - 40)];
  let state = emptyState();
  let seen = visibleBroadcasts(docs, state, { accountCreatedAt: 0, offersOn: true });
  assert.equal(countUnread(seen), 2);
  state = applyBroadcastRead(state, ["bc_a", "bc_zzz"], seen.map((i) => i.id), NOW);
  assert.deepEqual(Object.keys(state.read), ["bc_a"]);
  seen = visibleBroadcasts(docs, state, { accountCreatedAt: 0, offersOn: true });
  assert.equal(countUnread(seen), 1);
  state = applyBroadcastRead(state, "all", [], NOW);
  seen = visibleBroadcasts(docs, state, { accountCreatedAt: 0, offersOn: true });
  assert.equal(countUnread(seen), 0);
  // a broadcast sent after "mark all read" is unread again
  assert.equal(countUnread(visibleBroadcasts([bc("c", NOW + 5)], state, { accountCreatedAt: 0, offersOn: true })), 1);
  assert.deepEqual(stateFrom({ read: { x: "no", y: 3 } }).read, { y: 3 });
});

test("order catch-up: the current status picks the event, old orders send nothing", () => {
  const base = { updatedAt: NOW - 1000, userId: "u" };
  assert.deepEqual(eventsForOrder({ ...base, status: "VENDOR_ACCEPTED" }, null, NOW), ["accepted"]);
  assert.deepEqual(eventsForOrder({ ...base, status: "READY_FOR_PICKUP" }, null, NOW), ["packed"]);
  assert.deepEqual(eventsForOrder({ ...base, status: "OUT_FOR_DELIVERY", riderArrivedAt: NOW - 10 }, null, NOW), ["out_for_delivery", "arrived"]);
  assert.deepEqual(eventsForOrder({ ...base, status: "VENDOR_REJECTED" }, null, NOW), ["rejected"]);
  assert.deepEqual(eventsForOrder({ ...base, status: "PLACED" }, { fulfilment: "CANCELLED" }, NOW), ["cancelled"]);
  assert.deepEqual(eventsForOrder({ ...base, status: "CANCELLED", refunds: [{ requestId: "r", status: "PENDING" }] }, null, NOW), ["cancelled", "refund_initiated"]);
  assert.deepEqual(eventsForOrder({ ...base, status: "CANCELLED", refunds: [{ requestId: "r", status: "PROCESSED" }] }, null, NOW), ["cancelled", "refund_completed"]);
  assert.deepEqual(eventsForOrder({ status: "DELIVERED", updatedAt: NOW - 10 * 86_400_000 }, null, NOW), []);
  assert.deepEqual(eventsForOrder({ ...base, status: "PAYMENT_PENDING" }, null, NOW), []);
});

test("an order event is written once per order and event", async () => {
  const claims = new Set<string>();
  let written = 0;
  const store = { claim: async (_u: string, id: string) => (claims.has(id) ? false : (claims.add(id), true)), release: async () => undefined };
  const notify = async () => { written++; return { inApp: true, push: "skipped" as const }; };
  const body = { uid: "customer1", type: EVENT_TYPE.accepted, relatedId: "ORD-1234" };
  await notifyOnce(store, notify, body);
  assert.equal((await notifyOnce(store, notify, body)).duplicate, true);
  await notifyOnce(store, notify, { ...body, type: EVENT_TYPE.packed });
  assert.equal(written, 2);
});
