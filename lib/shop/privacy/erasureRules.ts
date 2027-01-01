// Pure rules for erasing a customer's personal data after a completed deletion request. No Firebase here, so the tests run
// them directly; the server part is erasure.ts. What is kept and why (PRD 11, tax and refund law): the order and payment
// records stay with their items, prices, status, dates and the city and pincode; every personal field (name, phone, email,
// street address, landmark, location, delivery code) is removed or replaced, and the owner id becomes an unlinkable tag.
import { createHash } from "node:crypto";
import { customerStatus } from "../orderState";

type Doc = Record<string, unknown>;

export const ERASED_NAME = "Deleted customer";
export const ERASED_ADDRESS_TEXT = "Address removed at the customer's request";

// A stable, one-way tag for a uid: used as the tombstone id and as the owner tag left on kept records. The uid is a random
// 28-character id, so the tag cannot be turned back into it without already knowing it.
export function erasureTag(uid: string): string {
  return createHash("sha256").update(`glowvai-erasure:${uid}`).digest("hex").slice(0, 32);
}
export const erasedOwner = (uid: string): string => `erased:${erasureTag(uid).slice(0, 16)}`;

// An order that is not finished: it still needs the customer's name and address. Staff decisions on the admin overlay count.
const FINISHED = new Set(["DELIVERED", "CANCELLED", "VENDOR_REJECTED", "REFUNDED", "FAILED", "EXPIRED", "RETURNED_TO_STORE"]);
export function isOrderInProgress(order: Doc, overlay: Doc | null | undefined): boolean {
  return !FINISHED.has(customerStatus(order, overlay).toUpperCase());
}

export interface FieldPatch {
  set: Doc;
  // Dotted field paths to delete.
  remove: string[];
}

// The order after erasure: personal fields out, amounts, items, status and dates untouched.
export function anonymiseOrder(order: Doc, uid: string, now: number): FieldPatch {
  const set: Doc = { userId: erasedOwner(uid), customerName: ERASED_NAME, personalDataErasedAt: now };
  const remove: string[] = ["customerPhone", "customerEmail", "accountName", "customerLocation", "deliveryInstructions", "deliveryCode", "email", "phone"];
  const ship = order.shippingAddress && typeof order.shippingAddress === "object" ? (order.shippingAddress as Doc) : null;
  if (ship) {
    set["shippingAddress.recipientName"] = ERASED_NAME;
    set["shippingAddress.streetAddress"] = ERASED_ADDRESS_TEXT;
    set["shippingAddress.fullAddress"] = ERASED_ADDRESS_TEXT;
    for (const f of ["phoneNumber", "landmark", "area", "addressId", "label"]) if (f in ship) remove.push(`shippingAddress.${f}`);
  }
  // The delivery stars stay (a count, no name); the words the customer wrote go.
  if (order.deliveryRating && typeof order.deliveryRating === "object") remove.push("deliveryRating.note");
  return { set, remove: remove.filter((f) => f.includes(".") || f in order) };
}

export function anonymiseReview(uid: string): Doc {
  return { createdBy: erasedOwner(uid), displayName: "Former customer" };
}
export function anonymiseQuestion(uid: string): Doc {
  return { createdBy: erasedOwner(uid), askedBy: "Former customer" };
}

// A support ticket keeps its subject, category, status and history; the customer's contact fields go and the owner id is
// replaced. A ticket written with other contact-like fields has those removed too.
const TICKET_CONTACT_FIELDS = ["customerName", "customerPhone", "customerEmail", "contactName", "contactPhone", "contactEmail", "phone", "email", "name"];
export function anonymiseTicket(ticket: Doc, uid: string): FieldPatch {
  return { set: { customerId: erasedOwner(uid), personalDataErased: true }, remove: TICKET_CONTACT_FIELDS.filter((f) => f in ticket) };
}

export function anonymiseReturn(uid: string): Doc {
  return { uid: erasedOwner(uid), note: "" };
}

// A Beauty Protection claim keeps its order, product, reason and decision; the words and photos of the customer go.
export function anonymiseClaim(uid: string): Doc {
  return { userId: erasedOwner(uid), description: "", photos: [] };
}

export interface ErasureCounts {
  [key: string]: number;
}

export interface Tombstone {
  uidTag: string;
  requestId: string;
  actor: string;
  erasedAt: number;
  counts: ErasureCounts;
  authUserDeleted: boolean;
  kept: string[];
}

export const KEPT_RECORDS = ["orders (anonymised)", "payments inside orders", "returns and refunds (anonymised)", "coin top-ups"];

export function buildTombstone(input: { uid: string; requestId: string; actor: string; now: number; counts: ErasureCounts; authUserDeleted: boolean }): Tombstone {
  return { uidTag: erasureTag(input.uid), requestId: input.requestId, actor: input.actor.slice(0, 80), erasedAt: input.now, counts: input.counts, authUserDeleted: input.authUserDeleted, kept: KEPT_RECORDS };
}
