import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { parseDocumentUpload, requestFulfilled, summaryOf, withDocument } from "../../lib/vendor/documents";
import { checkPickupCode, hashPickupCode } from "../../lib/vendor/pickup";
import { computeLedger } from "../../lib/vendor/ledger";
import { parseInventory } from "../../lib/vendor/validation";
import { parseBulkPaste } from "../../lib/vendor-web/ops/inventory";

const png = "data:image/png;base64," + Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(100)]).toString("base64");

describe("documents", () => {
  test("accepts a small real png and strips nothing needed", () => {
    const r = parseDocumentUpload({ key: "pan", dataUrl: png }, 5);
    assert.equal(r.ok, true);
    if (r.ok) assert.equal(r.value.name, "PAN card");
  });
  test("refuses wrong type, fake signature, oversize and unknown key", () => {
    assert.equal(parseDocumentUpload({ key: "pan", dataUrl: "data:text/html;base64,PGI+" }, 1).ok, false);
    assert.equal(parseDocumentUpload({ key: "pan", dataUrl: "data:image/png;base64," + Buffer.from("notapng").toString("base64") }, 1).ok, false);
    assert.equal(parseDocumentUpload({ key: "pan", dataUrl: "data:application/pdf;base64," + Buffer.concat([Buffer.from("%PDF"), Buffer.alloc(400 * 1024)]).toString("base64") }, 1).ok, false);
    assert.equal(parseDocumentUpload({ key: "aadhaar", dataUrl: png }, 1).ok, false);
  });
  test("a request is fulfilled only by uploads newer than the decision", () => {
    const list = withDocument(withDocument([], { key: "bank", name: "Bank proof", mime: "image/png", size: 1, uploadedAt: 10 }), { key: "pan", name: "PAN card", mime: "image/png", size: 1, uploadedAt: 30 });
    assert.equal(requestFulfilled(["Bank proof"], list, 20), false);
    assert.equal(requestFulfilled(["PAN card"], list, 20), true);
    assert.equal(summaryOf({ documentsSummary: list }).length, 2);
  });
});

describe("pickup code", () => {
  const order = { status: "READY_FOR_PICKUP", pickup: { codeHash: hashPickupCode("O1", "123456"), attempts: 0 } };
  test("right code ok, wrong code counted, lock after 8", () => {
    assert.equal(checkPickupCode(order, "O1", "123456").kind, "ok");
    assert.equal(checkPickupCode(order, "O1", "000000").kind, "wrong");
    assert.equal(checkPickupCode({ ...order, pickup: { ...order.pickup, attempts: 8 } }, "O1", "123456").kind, "locked");
    assert.equal(checkPickupCode({ ...order, status: "PACKED" }, "O1", "123456").kind, "refuse");
    assert.equal(checkPickupCode({ ...order, pickup: { ...order.pickup, verifiedAt: 5 } }, "O1", "123456").kind, "already");
  });
});

describe("ledger buckets", () => {
  test("earnings per day and week use the commission rate", () => {
    const day = Date.UTC(2026, 11, 2, 6); // 2 Dec 2026 (Wednesday)
    const items = [{ productId: "p", quantity: 2, unitPrice: 500 }];
    const r = computeLedger({ orders: [{ orderId: "A", status: "DELIVERED", deliveredAt: day, items }, { orderId: "B", status: "DELIVERED", deliveredAt: day + 1000, items }], settlements: [], config: { value: { commissionPercent: 10 } } }, day);
    assert.equal(r.daily[0].key, "2026-12-02");
    assert.equal(r.daily[0].orders, 2);
    assert.equal(r.daily[0].net, 1800);
    assert.equal(r.weekly[0].key, "2026-11-30");
    assert.equal(r.summary.netEarnings, 1800);
  });
});

describe("inventory extras", () => {
  test("batch and expiry validated", () => {
    assert.equal(parseInventory({ items: [{ productId: "p1", stock: 3, isAvailable: true, expiryDate: "2027-03-31", batchNo: "B7" }] }).ok, true);
    assert.equal(parseInventory({ items: [{ productId: "p1", stock: 3, isAvailable: true, expiryDate: "31/03/2027" }] }).ok, false);
  });
  test("bulk paste", () => {
    const r = parseBulkPaste("product, stock\nP1, 12\nP2\t5\t499\nbad line here\nP3 7");
    assert.deepEqual(r.rows.map((x) => x.productId), ["P1", "P2", "P3"]);
    assert.equal(r.rows[1].price, "499");
    assert.deepEqual(r.bad, [4]);
  });
});
