import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { canEditRating, decideRating, lowRatingTicket, ownRating, parseDeliveryRating } from "../../lib/shop/deliveryRating";
import { validateCustomerReply, customerTicket } from "../../lib/shop/support";
import { anonymiseOrder } from "../../lib/shop/privacy/erasureRules";
import { renderNotification } from "../../lib/shop/notifications/templates";

const NOW = 1_790_000_000_000;
const DAY = 86_400_000;
const order = (over: Record<string, unknown> = {}) => ({ userId: "uid-1", status: "DELIVERED", deliveredAt: NOW - DAY, deliveryPartnerId: "RP-1", ...over });
const five = { stars: 5, tags: ["Friendly"], note: "" };

describe("delivery rating", () => {
  test("only whole stars from 1 to 5, known tags and a short note", () => {
    for (const stars of [0, 6, 4.5, "5", null, NaN]) assert.equal(parseDeliveryRating({ stars }).ok, false);
    assert.equal(parseDeliveryRating({ stars: 3, note: "x".repeat(501) }).ok, false);
    assert.deepEqual(parseDeliveryRating({ stars: 4, tags: ["Friendly", "made up"], note: " ok " }), { ok: true, value: { stars: 4, tags: ["Friendly"], note: "ok" } });
  });

  test("only the owner, only after delivery, and a stranger learns nothing", () => {
    assert.equal(decideRating(undefined, null, "uid-1", five, NOW).status, 404);
    assert.equal(decideRating(order(), null, "uid-2", five, NOW).status, 404);
    assert.equal(decideRating(order({ status: "OUT_FOR_DELIVERY", deliveredAt: undefined }), null, "uid-1", five, NOW).status, 409);
    assert.equal(decideRating(order(), null, "uid-1", five, NOW).status, 200);
  });

  test("it can be changed for seven days, and the first time is kept", () => {
    const rated = order({ deliveryRating: { ...five, at: NOW - 6 * DAY } });
    const d = decideRating(rated, null, "uid-1", { ...five, stars: 4 }, NOW);
    assert.equal(d.status, 200);
    if (d.status === 200) assert.equal(d.stored.at, NOW - 6 * DAY);
    const old = order({ deliveryRating: { ...five, at: NOW - 8 * DAY } });
    assert.equal(canEditRating(old, NOW), false);
    assert.equal(decideRating(old, null, "uid-1", five, NOW).status, 409);
  });

  test("one or two stars open a help request the customer can read and answer", () => {
    for (const stars of [1, 2, 3, 4, 5]) {
      const d = decideRating(order(), null, "uid-1", { ...five, stars }, NOW);
      assert.equal(d.status === 200 && d.openTicket, stars <= 2);
    }
    const t = lowRatingTicket("GV-261229-966D9F", "uid-1", { stars: 1, tags: [], note: "" }, NOW);
    assert.match(String(t.id), /^TKT-[A-Za-z0-9-]{1,60}$/);
    assert.equal(customerTicket(t).description, "I rated this delivery 1 of 5.");
    assert.equal(validateCustomerReply("Thank you").ok, true);
  });

  test("the customer sees only their own words; erasing the account removes the note", () => {
    const o = order({ deliveryRating: { stars: 2, tags: [], note: "late", at: NOW, partnerId: "RP-1" } });
    assert.deepEqual(ownRating(o), { stars: 2, tags: [], note: "late" });
    assert.equal(ownRating(order()), null);
    assert.ok(anonymiseOrder(o, "uid-1", NOW).remove.includes("deliveryRating.note"));
  });

  test("a staff reply is a fixed notification that opens Help", () => {
    assert.equal(renderNotification("support_reply")?.relatedType, "support");
  });
});
