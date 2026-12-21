import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { cashQrGuard, paymentSettled, planQrCreate, planQrPayment, qrAmountPaise, qrEventFacts, qrNeedsExpiry, qrView, QR_MAX_PER_ORDER, QR_TTL_MS } from "../../lib/rider/codQr";
import { cashPending, cashVerdict, paymentView, planException, splitOf, splitVerdict, EXCEPTION_REASONS, type Doc } from "../../lib/rider/rules";

const NOW = 1_800_000_000_000;
const P = "partner_a";
const QR_ID = "qr_Abc123xyz";
const PAY_ID = "pay_Abc123xyz";

const order = (over: Doc = {}): Doc => ({
  orderId: "GV-261106-ABCDEF",
  status: "OUT_FOR_DELIVERY",
  deliveryPartnerId: P,
  riderArrivedAt: NOW - 60_000,
  payment: { method: "COD", status: "PENDING" },
  pricing: { grandTotal: 1249 },
  ...over,
});
const waiting = (over: Doc = {}): Doc => ({ id: QR_ID, amountPaise: 124900, state: "WAITING", createdAt: NOW, expiresAt: NOW + QR_TTL_MS, imageUrl: "https://x/y", ...over });

describe("codQr: amount", () => {
  test("is the stored order total in paise, never from input", () => {
    assert.equal(qrAmountPaise(order()), 124900);
    assert.equal(qrAmountPaise(order({ pricing: {} })), null);
    assert.equal(qrAmountPaise(order({ pricing: { grandTotal: 12.5 } })), null);
  });
});

describe("codQr: create", () => {
  test("assigned rider, COD, arrived: ok with the exact amount", () => {
    const v = planQrCreate(order(), null, P, NOW);
    assert.ok(v.ok && v.reuse === null && v.amountPaise === 124900);
  });
  test("wrong rider gets NOT_FOUND", () => {
    const v = planQrCreate(order(), null, "other", NOW);
    assert.ok(!v.ok && v.code === "NOT_FOUND" && v.status === 404);
  });
  test("non-COD order is refused", () => {
    const v = planQrCreate(order({ payment: { method: "ONLINE", status: "PAID" } }), null, P, NOW);
    assert.ok(!v.ok && v.code === "NOT_COD");
  });
  test("QR after cash was recorded is refused", () => {
    const v = planQrCreate(order({ cashCollectedAt: NOW - 1000 }), null, P, NOW);
    assert.ok(!v.ok && v.code === "ALREADY_RECORDED" && v.status === 409);
  });
  test("before arrival is refused", () => {
    const v = planQrCreate(order({ riderArrivedAt: undefined }), null, P, NOW);
    assert.ok(!v.ok && v.code === "INVALID_STATE");
  });
  test("a live QR is returned again (idempotent)", () => {
    const v = planQrCreate(order({ codQr: waiting() }), null, P, NOW + 1000);
    assert.ok(v.ok && v.reuse !== null);
  });
  test("an expired QR is replaced, and the cap of 5 holds", () => {
    const expired = order({ codQr: waiting({ expiresAt: NOW - 1 }), codQrCreations: 1 });
    assert.ok(planQrCreate(expired, null, P, NOW).ok);
    const capped = planQrCreate(order({ codQr: waiting({ state: "CLOSED" }), codQrCreations: QR_MAX_PER_ORDER }), null, P, NOW);
    assert.ok(!capped.ok && capped.code === "QR_LIMIT_REACHED");
  });
  test("a second tap during creation is refused", () => {
    const v = planQrCreate(order({ codQrCreating: NOW - 2000 }), null, P, NOW);
    assert.ok(!v.ok && v.code === "QR_BUSY");
  });
  test("a paid QR is never replaced", () => {
    const v = planQrCreate(order({ codQr: waiting({ state: "PAID" }), payment: { method: "UPI_QR", status: "PAID" } }), null, P, NOW);
    assert.ok(!v.ok && v.code === "ALREADY_PAID_BY_QR");
  });
});

describe("codQr: expiry and view", () => {
  test("WAITING past expiry reads EXPIRED and needs the write", () => {
    const o = order({ codQr: waiting() });
    assert.equal(qrView(o, NOW + 1000).state, "WAITING");
    assert.equal(qrView(o, NOW + QR_TTL_MS + 1).state, "EXPIRED");
    assert.ok(qrNeedsExpiry(o, NOW + QR_TTL_MS + 1));
    assert.ok(!qrNeedsExpiry(o, NOW + 1000));
  });
  test("no QR reads NONE", () => assert.equal(qrView(order(), NOW).state, "NONE"));
});

describe("codQr: webhook payment", () => {
  test("exact amount on the stored QR pays", () => {
    assert.deepEqual(planQrPayment(order({ codQr: waiting() }), QR_ID, PAY_ID, 124900), { kind: "PAY" });
  });
  test("amount mismatch is an anomaly, never paid", () => {
    assert.deepEqual(planQrPayment(order({ codQr: waiting() }), QR_ID, PAY_ID, 124800), { kind: "ANOMALY", reason: "AMOUNT_MISMATCH" });
    assert.deepEqual(planQrPayment(order({ codQr: waiting() }), QR_ID, PAY_ID, 125000), { kind: "ANOMALY", reason: "AMOUNT_MISMATCH" });
  });
  test("replay of the same payment id is a duplicate", () => {
    assert.deepEqual(planQrPayment(order({ codQr: waiting({ state: "PAID", paymentId: PAY_ID }) }), QR_ID, PAY_ID, 124900), { kind: "DUPLICATE" });
  });
  test("a different payment on a paid QR is flagged", () => {
    assert.deepEqual(planQrPayment(order({ codQr: waiting({ state: "PAID", paymentId: "pay_first00" }) }), QR_ID, PAY_ID, 124900), { kind: "ANOMALY", reason: "SECOND_PAYMENT" });
  });
  test("payment after cash was recorded is flagged, not marked paid", () => {
    assert.deepEqual(planQrPayment(order({ codQr: waiting({ state: "CLOSED" }), cashCollectedAt: NOW }), QR_ID, PAY_ID, 124900), { kind: "ANOMALY", reason: "PAID_AFTER_CASH" });
  });
  test("another QR id or no QR is ignored", () => {
    assert.equal(planQrPayment(order({ codQr: waiting() }), "qr_Other12345", PAY_ID, 124900).kind, "IGNORE");
    assert.equal(planQrPayment(order(), QR_ID, PAY_ID, 124900).kind, "IGNORE");
    assert.equal(planQrPayment(null, QR_ID, PAY_ID, 124900).kind, "IGNORE");
  });
  test("event facts read order id, qr id and amount; bad ids are refused", () => {
    const ev = { event: "qr_code.credited", payload: { payment: { entity: { id: PAY_ID, amount: 124900, status: "captured" } }, qr_code: { entity: { id: QR_ID, notes: { orderId: "GV-261106-ABCDEF" } } } } };
    assert.deepEqual(qrEventFacts(ev), { orderId: "GV-261106-ABCDEF", qrId: QR_ID, paymentId: PAY_ID, amountPaise: 124900, captured: true });
    assert.equal(qrEventFacts({ payload: { payment: { entity: { id: "bad", amount: 1, notes: { orderId: "GV-261106-ABCDEF" } } } } }), null);
    assert.equal(qrEventFacts({ payload: { payment: { entity: { id: PAY_ID, amount: 1, notes: { orderId: "../x" } } } } }), null);
  });
});

describe("codQr: cash and completion", () => {
  test("cash after a paid QR is refused (409 ALREADY_PAID_BY_QR)", () => {
    const paid = order({ payment: { method: "UPI_QR", status: "PAID" }, codQr: waiting({ state: "PAID" }) });
    const v = cashVerdict(paid, null, P, 1249);
    assert.ok(!v.ok && v.code === "ALREADY_PAID_BY_QR" && v.status === 409);
    assert.equal(cashQrGuard(paid, NOW), "PAID");
  });
  test("cash while a QR is open is refused until it is closed", () => {
    const v = cashVerdict(order({ codQr: waiting() }), null, P, 1249);
    assert.ok(!v.ok && v.code === "QR_ACTIVE");
    assert.equal(cashQrGuard(order({ codQr: waiting() }), NOW), "CLOSE_FIRST");
    assert.ok(cashVerdict(order({ codQr: waiting({ state: "CLOSED" }) }), null, P, 1249).ok);
    assert.equal(cashQrGuard(order({ codQr: waiting({ state: "CLOSED" }) }), NOW), "NONE");
  });
  test("completion needs cash or a paid QR", () => {
    assert.equal(paymentSettled(order()), false);
    assert.equal(cashPending(order()), true);
    assert.equal(paymentSettled(order({ cashCollectedAt: NOW })), true);
    const paid = order({ payment: { method: "UPI_QR", status: "PAID" }, codQr: waiting({ state: "PAID" }) });
    assert.equal(paymentSettled(paid), true);
    assert.equal(cashPending(paid), false);
  });
  test("a QR-paid order reads as prepaid: nothing for the rider to collect", () => {
    const paid = order({ payment: { method: "UPI_QR", status: "PAID" }, codQr: waiting({ state: "PAID" }) });
    assert.deepEqual(paymentView(paid), { method: "ONLINE", amountToCollect: null, paid: true, split: null });
    // A forged payment.method alone, without a PAID QR on the order, is still COD.
    assert.equal(paymentView(order({ payment: { method: "UPI_QR", status: "PAID" } })).method, "COD");
  });
});

describe("exception: customer could not pay", () => {
  test("PAYMENT_FAILED is a reason and may follow an open code exception", () => {
    assert.ok((EXCEPTION_REASONS as readonly string[]).includes("PAYMENT_FAILED"));
    const open = order({ deliveryException: { status: "OPEN", reason: "CUSTOMER_NO_CODE" } });
    assert.ok(!planException(open, null, P, "CODE_NOT_WORKING").ok);
    assert.ok(planException(open, null, P, "PAYMENT_FAILED").ok);
    assert.ok(!planException(order({ deliveryException: { status: "OPEN", reason: "PAYMENT_FAILED" } }), null, P, "PAYMENT_FAILED").ok);
  });
});

describe("codQr: split payment (part cash, part QR)", () => {
  const split = (over: Doc = {}) => order({ codSplit: { cashRupees: 300, qrRupees: 949, at: NOW }, ...over });
  test("the cash part must be above 0 and below the total", () => {
    assert.ok(splitVerdict(order(), null, P, 300, NOW).ok);
    for (const bad of [0, -5, 1249, 2000, 10.5, "300", null]) {
      const v = splitVerdict(order(), null, P, bad, NOW);
      assert.ok(!v.ok && v.code === "AMOUNT_MISMATCH", String(bad));
    }
  });
  test("split is refused when cash is recorded, already split, QR open or paid, or not arrived", () => {
    assert.ok(!splitVerdict(order({ cashCollectedAt: NOW }), null, P, 300, NOW).ok);
    const again = splitVerdict(split(), null, P, 200, NOW);
    assert.ok(!again.ok && again.code === "SPLIT_RECORDED");
    const open = splitVerdict(order({ codQr: waiting() }), null, P, 300, NOW);
    assert.ok(!open.ok && open.code === "QR_ACTIVE");
    assert.ok(splitVerdict(order({ codQr: waiting({ state: "CLOSED" }) }), null, P, 300, NOW).ok);
    const paid = splitVerdict(order({ payment: { method: "UPI_QR", status: "PAID" }, codQr: waiting({ state: "PAID" }) }), null, P, 300, NOW);
    assert.ok(!paid.ok && paid.code === "ALREADY_PAID_BY_QR");
    assert.ok(!splitVerdict(order({ riderArrivedAt: undefined }), null, P, 300, NOW).ok);
    assert.ok(!splitVerdict(order(), null, "someone_else", 300, NOW).ok);
    assert.ok(!splitVerdict(order({ payment: { method: "ONLINE", status: "PAID" } }), null, P, 300, NOW).ok);
  });
  test("the QR is for the rest only, worked out from the stored split", () => {
    assert.equal(qrAmountPaise(split()), 94900);
    assert.equal(splitOf(order({ codSplit: { cashRupees: 0, qrRupees: 5 } })), null);
    const plan = planQrCreate(split(), null, P, NOW);
    assert.ok(plan.ok && plan.amountPaise === 94900);
    // A live full-amount QR is not reused after a split.
    const old = planQrCreate(split({ codQr: waiting() }), null, P, NOW);
    assert.ok(old.ok && old.reuse === null && old.amountPaise === 94900);
  });
  test("a webhook payment must match the rest, not the total", () => {
    const o = split({ codQr: waiting({ amountPaise: 94900 }) });
    assert.equal(planQrPayment(o, QR_ID, PAY_ID, 94900).kind, "PAY");
    assert.equal(planQrPayment(o, QR_ID, PAY_ID, 124900).kind, "ANOMALY");
  });
  test("completion waits for the rest; the rest in cash must equal the remainder", () => {
    assert.equal(cashPending(split()), true);
    assert.equal(paymentView(split()).amountToCollect, 949);
    assert.deepEqual(paymentView(split()).split, { cashRupees: 300, qrRupees: 949 });
    assert.ok(cashVerdict(split(), null, P, 949).ok);
    const wrong = cashVerdict(split(), null, P, 1249);
    assert.ok(!wrong.ok && wrong.code === "AMOUNT_MISMATCH");
    const paid = split({ payment: { method: "UPI_QR", status: "PAID" }, codQr: waiting({ state: "PAID", amountPaise: 94900 }) });
    assert.equal(cashPending(paid), false);
    assert.equal(paymentView(paid).method, "ONLINE");
  });
});
