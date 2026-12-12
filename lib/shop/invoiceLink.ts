// Signed, expiring links to an invoice PDF, so a customer can share the link and the receiver needs no sign-in.
// A link works for one order only and for 7 days; anyone holding the link can open that one invoice, so it is only ever
// made on the owner's request. Pure (the secret comes in as an argument).
import { createHmac, timingSafeEqual } from "node:crypto";

export const INVOICE_LINK_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const sig = (secret: string, orderId: string, exp: number): string => createHmac("sha256", secret).update(`invoice:${orderId}:${exp}`).digest("hex").slice(0, 40);

export function signInvoiceLink(secret: string, orderId: string, now: number): { exp: number; sig: string } {
  const exp = now + INVOICE_LINK_TTL_MS;
  return { exp, sig: sig(secret, orderId, exp) };
}

export function verifyInvoiceLink(secret: string, orderId: string, expRaw: unknown, sigRaw: unknown, now: number): { ok: true } | { ok: false; reason: "EXPIRED" | "INVALID" } {
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || typeof sigRaw !== "string" || sigRaw.length !== 40) return { ok: false, reason: "INVALID" };
  const want = Buffer.from(sig(secret, orderId, exp));
  const got = Buffer.from(sigRaw);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return { ok: false, reason: "INVALID" };
  return now > exp ? { ok: false, reason: "EXPIRED" } : { ok: true };
}
