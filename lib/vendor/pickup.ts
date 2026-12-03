// Pickup code: a 6-digit code issued when the vendor marks an order ready. The vendor shows it to the delivery partner,
// who enters it in the rider app; the order keeps only a hash (orders/{id}.pickup) and the vendor's own private copy lives
// at vendors/{uid}/pickupCodes/{orderId}. Pure helpers; routes do the reads and writes.
import { createHash, randomInt, timingSafeEqual } from "node:crypto";

type Doc = Record<string, unknown>;

export const PICKUP_MAX_ATTEMPTS = 8;
export const PICKUP_CODE_RE = /^\d{6}$/;

export const newPickupCode = (): string => String(randomInt(0, 1_000_000)).padStart(6, "0");

export const hashPickupCode = (orderId: string, code: string): string => createHash("sha256").update(`pickup:${orderId}:${code}`).digest("hex");

export function codeMatches(order: Doc, orderId: string, code: string): boolean {
  const p = (order.pickup ?? {}) as Doc;
  const stored = typeof p.codeHash === "string" ? p.codeHash : "";
  if (!stored || !PICKUP_CODE_RE.test(code)) return false;
  const a = Buffer.from(stored, "hex");
  const b = Buffer.from(hashPickupCode(orderId, code), "hex");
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
