// Beauty Protection claims: pure rules. The route reads and writes. This is a claims review queue only: the fee is 0 and
// nothing here promises a refund or cover. A claim is a request for the team to review.
import { DAY_MS, deliveredAtOf, isDelivered, orderLines, type Doc } from "./orderState";

export const CLAIM_STATUSES = ["SUBMITTED", "UNDER_REVIEW", "APPROVED", "REJECTED", "RESOLVED"] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];
export const OPEN_CLAIM_STATUSES: readonly ClaimStatus[] = ["SUBMITTED", "UNDER_REVIEW"];

export const CLAIM_REASONS = ["DAMAGED", "WRONG_ITEM", "REACTION_CONCERN", "EXPIRED", "OTHER"] as const;
export type ClaimReason = (typeof CLAIM_REASONS)[number];

export const CLAIM_WINDOW_DAYS = 7;
export const CLAIM_WINDOW_MS = CLAIM_WINDOW_DAYS * DAY_MS;
export const CLAIM_DESCRIPTION_MIN = 10;
export const CLAIM_DESCRIPTION_MAX = 1000;
export const CLAIM_MAX_PHOTOS = 3;
export const CLAIM_PHOTO_URL_MAX = 800;
export const CLAIM_FEE = 0;

const ORDER_ID = /^[A-Za-z0-9_-]{1,60}$/;
const PRODUCT_ID = /^[A-Za-z0-9_-]{1,80}$/;
const PHOTO_HOSTS = ["firebasestorage.googleapis.com", "storage.googleapis.com", "firebasestorage.app", "glowvai.com", "glowvai.in"];

export interface ParsedClaim {
  orderId: string;
  productId: string;
  reason: ClaimReason;
  description: string;
  photos: string[];
}

function cleanText(raw: string): string {
  // eslint-disable-next-line no-control-regex
  return raw.replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, " ").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

export function cleanPhotoUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > CLAIM_PHOTO_URL_MAX) return null;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  if (!PHOTO_HOSTS.some((h) => host === h || host.endsWith("." + h))) return null;
  return url.toString();
}

export function parseClaimBody(body: unknown): { ok: true; value: ParsedClaim } | { ok: false; error: string; field: string } {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const orderId = typeof b.orderId === "string" ? b.orderId.trim() : "";
  if (!ORDER_ID.test(orderId)) return { ok: false, error: "Choose an order.", field: "orderId" };
  const productId = typeof b.productId === "string" ? b.productId.trim() : "";
  if (!PRODUCT_ID.test(productId)) return { ok: false, error: "Choose an item from the order.", field: "productId" };
  const reason = typeof b.reason === "string" ? b.reason.trim().toUpperCase() : "";
  if (!(CLAIM_REASONS as readonly string[]).includes(reason)) return { ok: false, error: "Choose a reason.", field: "reason" };
  const description = typeof b.description === "string" ? cleanText(b.description) : "";
  if (description.length < CLAIM_DESCRIPTION_MIN) return { ok: false, error: `Tell us a little more (at least ${CLAIM_DESCRIPTION_MIN} characters).`, field: "description" };
  if (description.length > CLAIM_DESCRIPTION_MAX) return { ok: false, error: `Keep it to ${CLAIM_DESCRIPTION_MAX} characters.`, field: "description" };
  const rawPhotos = b.photos === undefined || b.photos === null ? [] : b.photos;
  if (!Array.isArray(rawPhotos)) return { ok: false, error: "Photos must be a list.", field: "photos" };
  if (rawPhotos.length > CLAIM_MAX_PHOTOS) return { ok: false, error: `Add up to ${CLAIM_MAX_PHOTOS} photos.`, field: "photos" };
  const photos: string[] = [];
  for (const p of rawPhotos) {
    const url = cleanPhotoUrl(p);
    if (!url) return { ok: false, error: "A photo link is not valid.", field: "photos" };
    if (!photos.includes(url)) photos.push(url);
  }
  return { ok: true, value: { orderId, productId, reason: reason as ClaimReason, description, photos } };
}

export interface ClaimEligibilityFailure {
  ok: false;
  status: number;
  code: "NOT_DELIVERED" | "DELIVERY_DATE_UNKNOWN" | "WINDOW_CLOSED" | "NOT_IN_ORDER" | "ALREADY_OPEN";
  error: string;
}

/** The order must be the customer's own (the route checks that), delivered, inside the window, and the item must be in it. */
export function evaluateClaim(input: {
  order: Doc;
  now: number;
  productId: string;
  openProductIds: ReadonlySet<string>;
}): ClaimEligibilityFailure | { ok: true; productName: string; deliveredAt: number; windowEndsAt: number } {
  const fail = (status: number, code: ClaimEligibilityFailure["code"], error: string): ClaimEligibilityFailure => ({ ok: false, status, code, error });
  const { order, now, productId } = input;
  if (!isDelivered(order, null)) return fail(409, "NOT_DELIVERED", "A Beauty Protection claim can be made once the order is delivered.");
  const deliveredAt = deliveredAtOf(order);
  if (deliveredAt === null || deliveredAt > now + 5 * 60 * 1000) return fail(409, "DELIVERY_DATE_UNKNOWN", "We could not confirm when this order was delivered. Contact support.");
  const windowEndsAt = deliveredAt + CLAIM_WINDOW_MS;
  if (now > windowEndsAt) return fail(409, "WINDOW_CLOSED", `Claims can be made within ${CLAIM_WINDOW_DAYS} days of delivery. This window has closed.`);
  const line = orderLines(order).find((l) => l.productId === productId && l.quantity > 0);
  if (!line) return fail(400, "NOT_IN_ORDER", "That item is not part of this order.");
  if (input.openProductIds.has(productId)) return fail(409, "ALREADY_OPEN", "You already have an open Beauty Protection claim for this item. We will review it.");
  return { ok: true, productName: line.title || "Product", deliveredAt, windowEndsAt };
}

/** Transitions the team may make (the admin console mirrors this). Customer-side nothing moves a claim. */
export const CLAIM_TRANSITIONS: Record<ClaimStatus, readonly ClaimStatus[]> = {
  SUBMITTED: ["UNDER_REVIEW", "REJECTED"],
  UNDER_REVIEW: ["APPROVED", "REJECTED"],
  APPROVED: ["RESOLVED"],
  REJECTED: [],
  RESOLVED: [],
};

export const CLAIM_STATUS_TEXT: Record<ClaimStatus, string> = {
  SUBMITTED: "Submitted. We will review it.",
  UNDER_REVIEW: "Under review.",
  APPROVED: "Reviewed and approved. Our team will contact you.",
  REJECTED: "Reviewed. We could not take this claim forward.",
  RESOLVED: "Closed.",
};

/** The customer's view of a stored claim. Internal notes and reviewer ids never leave the server. */
export function claimView(id: string, data: Record<string, unknown>) {
  const status = (CLAIM_STATUSES as readonly string[]).includes(String(data.status)) ? (data.status as ClaimStatus) : "SUBMITTED";
  return {
    id,
    orderId: String(data.orderId ?? ""),
    productId: String(data.productId ?? ""),
    productName: String(data.productName ?? ""),
    reason: String(data.reason ?? ""),
    description: String(data.description ?? ""),
    photos: Array.isArray(data.photos) ? data.photos.filter((p): p is string => typeof p === "string").slice(0, CLAIM_MAX_PHOTOS) : [],
    status,
    statusText: CLAIM_STATUS_TEXT[status],
    // Only what staff wrote for the customer. The reviewer's own note (decisionNote) stays in the admin.
    answer: typeof data.customerNote === "string" ? data.customerNote.trim().slice(0, 500) || null : null,
    fee: 0,
    createdAt: Number(data.createdAt) || 0,
    updatedAt: Number(data.updatedAt) || 0,
  };
}
