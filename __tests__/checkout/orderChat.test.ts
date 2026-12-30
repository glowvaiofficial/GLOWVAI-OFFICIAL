import test from "node:test";
import assert from "node:assert/strict";
import { chatUnread, chatWindow, cleanChatText, readMessages } from "../../lib/shop/orderChat";

test("window: open only with a partner and an on-the-way status", () => {
  assert.deepEqual(chatWindow({ status: "OUT_FOR_DELIVERY", deliveryPartnerId: "p1" }), { open: true });
  assert.deepEqual(chatWindow({ status: "READY_FOR_PICKUP", deliveryPartnerId: "p1" }), { open: true });
  for (const status of ["PLACED", "VENDOR_ACCEPTED", "VENDOR_REJECTED"]) assert.deepEqual(chatWindow({ status }), { open: false, reason: "NO_PARTNER" });
  assert.deepEqual(chatWindow({ status: "PACKED" }), { open: false, reason: "NO_PARTNER" });
  assert.deepEqual(chatWindow({ status: "DELIVERED", deliveryPartnerId: "p1" }), { open: false, reason: "ORDER_ENDED" });
  assert.deepEqual(chatWindow({ status: "CANCELLED", deliveryPartnerId: "p1" }), { open: false, reason: "ORDER_ENDED" });
  assert.deepEqual(chatWindow(null), { open: false, reason: "ORDER_ENDED" });
});
test("text: trimmed, limited, no phone numbers", () => {
  assert.deepEqual(cleanChatText("  at the   gate "), { ok: true, text: "at the gate" });
  assert.equal(cleanChatText("").ok, false);
  assert.equal(cleanChatText(5).ok, false);
  assert.equal(cleanChatText("x".repeat(301)).ok, false);
  assert.equal(cleanChatText("call 98765 43210").ok, false);
  assert.equal(cleanChatText("flat 402, floor 4").ok, true);
});
test("stored messages: malformed dropped, oldest first", () => {
  const m = readMessages([{ id: "b", data: { from: "rider", text: "hi", at: 2 } }, { id: "a", data: { from: "customer", text: "yo", at: 1 } }, { id: "c", data: { from: "x", text: "no", at: 3 } }, { id: "d", data: { from: "rider", text: "", at: 4 } }, { id: "e", data: { from: "rider", text: "taken down", at: 5, hidden: true } }]);
  assert.deepEqual(m.map((x) => x.id), ["a", "b"]);
});
test("unread: a whole number from 1 to the chat's limit, anything else is 0", () => {
  assert.equal(chatUnread({ chatUnread: 1 }), 1);
  assert.equal(chatUnread({ chatUnread: 5000 }), 100);
  for (const bad of [undefined, null, 0, -2, 1.5, "x"]) assert.equal(chatUnread({ chatUnread: bad }), 0);
  assert.equal(chatUnread(null), 0);
});
