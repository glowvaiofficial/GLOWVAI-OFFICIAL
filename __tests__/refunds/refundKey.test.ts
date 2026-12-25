import { test } from "node:test";
import assert from "node:assert/strict";
import { createRazorpayRefund, razorpayRefundKey } from "../../lib/shop/refunds";
import { lateRefundRequestId } from "../../lib/shop/latePayment";

// 25 Dec 2026: the first real automatic refund was refused because its id held a ":".
test("every refund id we make becomes a key Razorpay accepts", async () => {
  for (const id of [lateRefundRequestId("pay_UGFwzMKqHluUBr"), "adm-GV-261225-AC95A3-1", "a.b:c-d_e"]) {
    const key = razorpayRefundKey(id);
    assert.match(key, /^[A-Za-z0-9_-]{10,}$/);
    assert.equal(razorpayRefundKey(id), key);
  }
  assert.notEqual(razorpayRefundKey(lateRefundRequestId("pay_1")), razorpayRefundKey(lateRefundRequestId("pay_2")));
});

test("the automatic refund sends that key and keeps our own id in the notes", async () => {
  let sent: RequestInit = {};
  const requestId = lateRefundRequestId("pay_UGFwzMKqHluUBr");
  const res = await createRazorpayRefund({ keyId: "k", secret: "s" }, "pay_UGFwzMKqHluUBr", { amountPaise: 3000, orderId: "GV-1", requestId, reason: "x" }, async (_url, init) => {
    sent = init;
    return new Response(JSON.stringify({ id: "rfnd_1", status: "processed", amount: 3000 }), { status: 200 });
  });
  assert.equal(res.ok, true);
  assert.match((sent.headers as Record<string, string>)["X-Refund-Idempotency"], /^[A-Za-z0-9_-]{10,}$/);
  const body = JSON.parse(String(sent.body));
  assert.equal(body.notes.requestId, requestId);
  assert.match(body.receipt, /^[A-Za-z0-9_-]{1,40}$/);
});
