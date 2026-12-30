import { riderRoute } from "@/lib/rider/http";
import { RiderError } from "@/lib/rider/errors";
import { db } from "@/lib/shop/server";
import { CHAT_CLOSED_TEXT, chatWindow, cleanChatText } from "@/lib/shop/orderChat";
import { addChat, claimChatPush, countUnread, listChat } from "@/lib/shop/orderChatStore";
import { runAfter } from "@/lib/shop/timing";
import { notifyCustomer } from "@/lib/shop/notify";

export const dynamic = "force-dynamic";

const ORDER_ID = /^[A-Za-z0-9_-]{1,64}$/;

// The partner's side of the chat. Only the partner assigned to the order, and only while the chat is open: after delivery
// the partner no longer sees the messages. The customer is shown the partner's first name; the partner sees "Customer".
async function loadOwn(orderId: string, partnerId: string) {
  if (!ORDER_ID.test(orderId)) throw new RiderError("NOT_FOUND", 404, "Delivery not found.");
  const snap = await db().collection("orders").doc(orderId).get();
  const order = snap.data();
  if (!snap.exists || !order || order.deliveryPartnerId !== partnerId) throw new RiderError("NOT_FOUND", 404, "Delivery not found.");
  return order;
}

export const GET = riderRoute<{ orderId: string }>({ route: "chat-get", write: false, auth: true, ip: { max: 600, windowMs: 60_000 }, partner: { max: 90, windowMs: 60_000 } }, async ({ partner, params, req }) => {
  const order = await loadOwn(params.orderId, partner?.id ?? "");
  const window = chatWindow(order);
  if (!window.open) return { body: { open: false, closedText: CHAT_CLOSED_TEXT[window.reason], messages: [] } };
  const since = Number(req.nextUrl.searchParams.get("since")) || 0;
  return { body: { open: true, closedText: null, messages: await listChat(params.orderId, since) } };
});

export const POST = riderRoute<{ orderId: string }>({ route: "chat-post", write: true, auth: true, ip: { max: 300, windowMs: 60_000 }, partner: { max: 20, windowMs: 60_000 } }, async ({ partner, params, body }) => {
  const order = await loadOwn(params.orderId, partner?.id ?? "");
  const window = chatWindow(order);
  if (!window.open) throw new RiderError("CHAT_CLOSED", 409, CHAT_CLOSED_TEXT[window.reason]);
  const cleaned = cleanChatText(body.text);
  if (!cleaned.ok) throw new RiderError("INVALID_INPUT", 400, cleaned.error);
  const message = await addChat(params.orderId, "rider", cleaned.text);
  if (!message) throw new RiderError("CHAT_FULL", 409, "This chat has reached its limit.");
  await countUnread(params.orderId);
  // The customer is told after the answer has gone back, at most once a minute per order.
  const uid = typeof order.userId === "string" ? order.userId : "";
  if (uid) {
    await runAfter("chat push to customer", async () => {
      if (await claimChatPush(params.orderId, "customer")) await notifyCustomer(uid, { type: "chat_message", relatedId: params.orderId });
    });
  }
  return { body: { message } };
});
