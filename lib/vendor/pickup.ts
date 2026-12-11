// Pickup code: a 6-digit code issued when the vendor marks an order ready. The vendor shows it to the delivery partner,
// who enters it in the rider app; the order keeps only a hash (orders/{id}.pickup) and the vendor's own private copy lives
// at vendors/{uid}/pickupCodes/{orderId}. Pure helpers; routes do the reads and writes.
import { createHash, randomInt, timingSafeEqual } from "node:crypto";

type Doc = Record<string, unknown>;

export const PICKUP_MAX_ATTEMPTS = 8;
export const PICKUP_CODE_RE = /^\d{6}$/;

export const newPickupCode = (): string => String(randomInt(0, 1_000_000)).padStart(6, "0");

const str = (v: unknown) => (typeof v === "string" ? v : "");

/**
 * The hash the order keeps. With a store id it binds the code to that order AND that store (version 2): a code issued for
 * one store is worthless once the order belongs to another, and a code from one order never opens another. Without a store
 * id it is the older order-only hash, still accepted for orders that were made ready before version 2.
 */
export const hashPickupCode = (orderId: string, code: string, vendorUid?: string): string =>
  createHash("sha256").update(vendorUid ? `pickup:v2:${orderId}:${vendorUid}:${code}` : `pickup:${orderId}:${code}`).digest("hex");

/** The order fields that record a new code: its hash, the store it was issued for and the time. */
export const pickupCodeFields = (orderId: string, code: string, vendorUid: string, now: number): Doc => ({
  "pickup.codeHash": hashPickupCode(orderId, code, vendorUid),
  "pickup.codeVersion": 2,
  "pickup.vendorUid": vendorUid,
  "pickup.issuedAt": now,
  "pickup.attempts": 0,
  "pickup.verifiedAt": null,
});

/** A code exists and, when it is a version 2 code, it was issued for the store that holds the order now. */
export function codeIssuedForThisStore(order: Doc): boolean {
  const p = (order.pickup ?? {}) as Doc;
  if (typeof p.codeHash !== "string" || !p.codeHash) return false;
  if (p.codeVersion === 2) return str(order.vendorUid) !== "" && str(p.vendorUid) === str(order.vendorUid);
  return true; // an older, order-only code
}

export function codeMatches(order: Doc, orderId: string, code: string): boolean {
  const p = (order.pickup ?? {}) as Doc;
  const stored = typeof p.codeHash === "string" ? p.codeHash : "";
  if (!stored || !PICKUP_CODE_RE.test(code) || !codeIssuedForThisStore(order)) return false;
  const a = Buffer.from(stored, "hex");
  const b = Buffer.from(hashPickupCode(orderId, code, p.codeVersion === 2 ? str(order.vendorUid) : undefined), "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export type PickupCheck = { kind: "ok" } | { kind: "already" } | { kind: "wrong"; attempts: number } | { kind: "locked" } | { kind: "refuse"; code: "INVALID_STATE" | "ORDER_CANCELLED" };

/**
 * Checks a code against an order that is READY_FOR_PICKUP. Shared by the vendor route and the rider side: the caller
 * writes `pickup.verifiedAt` (and bumps `pickup.attempts` on a wrong code) inside the same transaction.
 */
export function checkPickupCode(order: Doc, orderId: string, code: string): PickupCheck {
  if (order.status === "CANCELLED") return { kind: "refuse", code: "ORDER_CANCELLED" };
  const p = (order.pickup ?? {}) as Doc;
  if (typeof p.verifiedAt === "number" && p.verifiedAt > 0) return { kind: "already" };
  if (order.status !== "READY_FOR_PICKUP") return { kind: "refuse", code: "INVALID_STATE" };
  const attempts = Number(p.attempts) || 0;
  if (attempts >= PICKUP_MAX_ATTEMPTS) return { kind: "locked" };
  return codeMatches(order, orderId, code) ? { kind: "ok" } : { kind: "wrong", attempts: attempts + 1 };
}
