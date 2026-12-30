import { NextRequest } from "next/server";
import { customerFrom, db, json, limitByIp, limitByUser, requirePhoneAccount } from "@/lib/shop/server";
import { CHAT_CLOSED_TEXT, chatUnread, chatWindow, cleanChatText } from "@/lib/shop/orderChat";
import { addChat, claimChatPush, clearUnread, listChat } from "@/lib/shop/orderChatStore";
import { runAfter } from "@/lib/shop/timing";
import { notifyRiderChat } from "@/lib/rider/dispatch/notify";

export const dynamic = "force-dynamic";

// The customer's chat with the delivery partner of one of their own orders. GET lists the messages (the transcript is
// kept after delivery); POST writes one while the chat is open. Another customer's order looks like a missing one.
const ORDER_ID = /^[A-Za-z0-9_-]{1,60}$/;

async function ownOrder(req: NextRequest, id: string) {
  const customer = await customerFrom(req);
  if (!customer) return { error: json({ ok: false, error: "Sign in again to continue." }, 401) } as const;
  const gate = requirePhoneAccount(customer);
  if (gate) return { error: gate } as const;
  if (!ORDER_ID.test(id)) return { error: json({ ok: false, error: "Order not found." }, 404) } as const;
  const snap = await db().collection("orders").doc(id).get();
  const order = snap.data();
  if (!snap.exists || !order || order.userId !== customer.uid) return { error: json({ ok: false, error: "Order not found." }, 404) } as const;
  return { customer, order } as const;
}

const closedText = (w: ReturnType<typeof chatWindow>) => (w.open ? null : CHAT_CLOSED_TEXT[w.reason]);

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ipLimited = limitByIp(req, "chat-get", 120);
  if (ipLimited) return ipLimited;
  const { id } = await params;
  const got = await ownOrder(req, id);
  if ("error" in got) return got.error;
  const userLimited = limitByUser(got.customer.uid, "chat-get", 90);
  if (userLimited) return userLimited;
  const since = Number(req.nextUrl.searchParams.get("since")) || 0;
  const window = chatWindow(got.order);
  const rawName = (got.order.rider as { name?: unknown } | null | undefined)?.name ?? got.order.deliveryPartnerName ?? got.order.riderName;
  const partnerName = typeof rawName === "string" ? rawName.trim().split(/\s+/)[0] : "";
  const messages = await listChat(id, since);
  // Written only when something was unread, so the chat screen's regular checks cost no writes.
  if (chatUnread(got.order) > 0) await clearUnread(id);
  return json({ ok: true, open: window.open, closedText: closedText(window), partnerName: partnerName || null, messages });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ipLimited = limitByIp(req, "chat-post", 60);
  if (ipLimited) return ipLimited;
  const { id } = await params;
  const got = await ownOrder(req, id);
  if ("error" in got) return got.error;
  const userLimited = limitByUser(got.customer.uid, "chat-post", 20);
  if (userLimited) return userLimited;
  const window = chatWindow(got.order);
  if (!window.open) return json({ ok: false, code: "CHAT_CLOSED", error: closedText(window) }, 409);
  const raw = await req.text();
  if (raw.length > 2000) return json({ ok: false, error: "That message is too long." }, 413);
  let body: { text?: unknown } = {};
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ ok: false, error: "Send the message as JSON." }, 400);
  }
  const cleaned = cleanChatText(body?.text);
  if (!cleaned.ok) return json({ ok: false, error: cleaned.error }, 400);
  const message = await addChat(id, "customer", cleaned.text);
  if (!message) return json({ ok: false, code: "CHAT_FULL", error: "This chat has reached its limit." }, 409);
  const partnerId = typeof got.order.deliveryPartnerId === "string" ? got.order.deliveryPartnerId : "";
  if (partnerId) {
    await runAfter("chat push to rider", async () => {
      if (await claimChatPush(id, "rider")) await notifyRiderChat(partnerId, id);
    });
  }
  return json({ ok: true, message });
}
