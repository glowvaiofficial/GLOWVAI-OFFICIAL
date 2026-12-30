// Chat between a customer and the delivery partner of their order. Pure rules; the routes read and write.
// The chat is open only while a delivery partner is assigned and the order is on its way (from assignment to delivery).
// Afterwards nobody can write, the customer keeps the transcript, and the partner no longer sees it.
export const CHAT_MAX_LEN = 300;
export const CHAT_MAX_MESSAGES = 100;
export const CHAT_OPEN_STATUSES = ["PACKED", "READY_FOR_PICKUP", "OUT_FOR_DELIVERY"] as const;

/** The order is still with GlowVai or the store, so no partner has it yet. */
const BEFORE_PARTNER = ["PAYMENT_PENDING", "PLACED", "ACCEPTED", "VENDOR_ACCEPTED", "VENDOR_REJECTED"];

export type ChatSide = "customer" | "rider";
export interface ChatMessage {
  id: string;
  from: ChatSide;
  text: string;
  at: number;
}

export type ChatWindow = { open: true } | { open: false; reason: "NO_PARTNER" | "ORDER_ENDED" };

/** Open while a partner is assigned and the order is packed, ready for pickup or out for delivery. */
export function chatWindow(order: { status?: unknown; deliveryPartnerId?: unknown } | null | undefined): ChatWindow {
  const partner = typeof order?.deliveryPartnerId === "string" && order.deliveryPartnerId !== "";
  const status = String(order?.status ?? "");
  if ((CHAT_OPEN_STATUSES as readonly string[]).includes(status)) return partner ? { open: true } : { open: false, reason: "NO_PARTNER" };
  return { open: false, reason: BEFORE_PARTNER.includes(status) ? "NO_PARTNER" : "ORDER_ENDED" };
}

/** Partner messages the customer has not opened yet, for the number on the chat button. */
export function chatUnread(order: { chatUnread?: unknown } | null | undefined): number {
  const n = Number(order?.chatUnread);
  return Number.isInteger(n) && n > 0 ? Math.min(n, CHAT_MAX_MESSAGES) : 0;
}

export const CHAT_CLOSED_TEXT = { NO_PARTNER: "Chat opens when a delivery partner is assigned.", ORDER_ENDED: "This chat is closed. The order is no longer on its way." } as const;

const DIGITS_RE = /\d/g;

/** Cleans one message. Phone numbers are not shared in chat (both sides stay private): 8 or more digits is refused. */
export function cleanChatText(raw: unknown): { ok: true; text: string } | { ok: false; error: string } {
  if (typeof raw !== "string") return { ok: false, error: "Type a message." };
  // eslint-disable-next-line no-control-regex
  const text = raw.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  if (!text) return { ok: false, error: "Type a message." };
  if (text.length > CHAT_MAX_LEN) return { ok: false, error: `Keep it to ${CHAT_MAX_LEN} characters.` };
  if ((text.match(DIGITS_RE) ?? []).length >= 8) return { ok: false, error: "Please do not share phone numbers in chat." };
  return { ok: true, text };
}

/** Reads stored message documents, oldest first. Malformed ones are dropped. */
export function readMessages(docs: Array<{ id: string; data: Record<string, unknown> }>): ChatMessage[] {
  const out: ChatMessage[] = [];
  for (const d of docs) {
    // GlowVai took this message down after a report.
    if (d.data.hidden === true) continue;
    const from = d.data.from === "customer" || d.data.from === "rider" ? d.data.from : null;
    const text = typeof d.data.text === "string" ? d.data.text.slice(0, CHAT_MAX_LEN) : "";
    const at = Number(d.data.at);
    if (!from || !text || !Number.isFinite(at)) continue;
    out.push({ id: d.id, from, text, at });
  }
  return out.sort((a, b) => a.at - b.at);
}
