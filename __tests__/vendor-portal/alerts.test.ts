import { test } from "node:test";
import assert from "node:assert/strict";
import { connectionState, connectionText, newOffers, offerIdsOf } from "../../lib/vendor-web/ops/alerts";
import type { OrderBook } from "../../lib/vendor-web/ops/merge";

const o = (orderId: string, isOffer: boolean, cancelled = false) => ({ orderId, isOffer, cancelled }) as unknown as OrderBook[string];
const book = (...xs: OrderBook[string][]): OrderBook => Object.fromEntries(xs.map((x) => [x.orderId, x]));

test("the first load records waiting offers and does not alert", () => {
  const r = newOffers(null, book(o("A", true), o("B", true), o("C", false)));
  assert.deepEqual(r.fresh, []);
  assert.deepEqual([...r.seen].sort(), ["A", "B"]);
});
test("a later offer alerts once; the same list again does not", () => {
  const first = newOffers(null, book(o("A", true)));
  const second = newOffers(first.seen, book(o("A", true), o("B", true)));
  assert.deepEqual(second.fresh, ["B"]);
  assert.deepEqual(newOffers(second.seen, book(o("A", true), o("B", true))).fresh, []);
});
test("cancelled and accepted orders are not offers", () => {
  assert.deepEqual(offerIdsOf(book(o("A", true, true), o("B", false))), []);
});
test("connection banner states", () => {
  assert.equal(connectionState({ browserOnline: false, failures: 0 }), "offline");
  assert.equal(connectionState({ browserOnline: true, failures: 2 }), "reconnecting");
  assert.equal(connectionState({ browserOnline: true, failures: 0 }), "ok");
  assert.match(connectionText("reconnecting"), /Reconnecting/);
});
