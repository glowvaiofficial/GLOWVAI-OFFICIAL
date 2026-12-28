// How the customer rates a delivery: pure rules, so the tests run them directly. The rating is stored on the order
// (orders/{id}.deliveryRating) and read by staff only. A low one also opens a help request, so someone answers it.
import { deliveredAtOf, isDelivered, type Doc } from "./orderState";

export const DELIVERY_TAGS = ["On time", "Friendly", "Careful with the bag", "Easy to reach"] as const;
export const NOTE_MAX = 500;
export const EDIT_DAYS = 7;
export const LOW_STARS = 2;
const DAY_MS = 86_400_000;

export interface DeliveryRating {
  stars: number;
  tags: string[];
  note: string;
}

export type RatingParse = { ok: true; value: DeliveryRating } | { ok: false; error: string };

export function parseDeliveryRating(body: unknown): RatingParse {
  const b = (body && typeof body === "object" ? body : {}) as Doc;
  const stars = b.stars;
  if (typeof stars !== "number" || !Number.isInteger(stars) || stars < 1 || stars > 5) return { ok: false, error: "Choose from 1 to 5 stars." };
  if (b.note !== undefined && typeof b.note !== "string") return { ok: false, error: "Invalid request." };
  const note = ((b.note as string | undefined) ?? "").trim();
  if (note.length > NOTE_MAX) return { ok: false, error: `The note can be up to ${NOTE_MAX} characters.` };
  const given = Array.isArray(b.tags) ? b.tags : [];
  return { ok: true, value: { stars, tags: DELIVERY_TAGS.filter((t) => given.includes(t)), note } };
}

/** What the customer gets back: their own rating, without the times. */
export function ownRating(order: Doc): DeliveryRating | null {
  const parsed = parseDeliveryRating(order.deliveryRating);
  return parsed.ok ? parsed.value : null;
}

const firstRatedAt = (order: Doc): number | null => {
  const at = ((order.deliveryRating ?? {}) as Doc).at;
  return typeof at === "number" ? at : null;
};

/** A first rating has no time limit; it can be changed for seven days after it was given. */
export const canEditRating = (order: Doc, now: number): boolean => {
  const at = firstRatedAt(order);
  return at === null || now - at < EDIT_DAYS * DAY_MS;
};

export type RatingDecision =
  | { status: 404 | 409; error: string }
  | { status: 200; stored: Doc; openTicket: boolean };

export function decideRating(order: Doc | undefined, overlay: Doc | null, uid: string, value: DeliveryRating, now: number): RatingDecision {
  if (!order || order.userId !== uid) return { status: 404, error: "Order not found." };
  if (!isDelivered(order, overlay)) return { status: 409, error: "You can rate the delivery once your order has arrived." };
  if (!canEditRating(order, now)) return { status: 409, error: "This rating can no longer be changed." };
  const stored: Doc = {
    ...value,
    at: firstRatedAt(order) ?? now,
    updatedAt: now,
    // Who delivered and from which store, as it was then, for the team's own figures.
    partnerId: typeof order.deliveryPartnerId === "string" ? order.deliveryPartnerId : null,
    deliveredAt: deliveredAtOf(order),
  };
  return { status: 200, stored, openTicket: value.stars <= LOW_STARS };
}

export const lowRatingTicketId = (orderId: string): string => `TKT-RATE-${orderId}`;

/** The help request a low rating opens. Same shape as POST /api/shop/support writes. One per order, ever. */
export function lowRatingTicket(orderId: string, uid: string, value: DeliveryRating, now: number): Doc {
  const at = new Date(now).toISOString();
  return {
    id: lowRatingTicketId(orderId),
    customerId: uid,
    orderId,
    category: "DELIVERY_PROBLEM",
    status: "OPEN",
    priority: "HIGH",
    channel: "APP",
    subject: `Delivery rated ${value.stars} of 5`,
    description: value.note || `I rated this delivery ${value.stars} of 5.`,
    amount: null,
    resolution: null,
    createdAt: at,
    dueAt: new Date(now + 8 * 3_600_000).toISOString(),
    assignee: null,
    escalated: false,
    internalNotes: [],
    messages: [],
    attachments: [],
    linkedRefundOrReturn: null,
    requestedBy: null,
    reopenCount: 0,
    history: [{ at, actor: "Customer (shop)", event: "Opened from a low delivery rating" }],
  };
}
