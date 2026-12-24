// Razorpay server helpers. Keys come from environment variables only (never committed, never sent to the browser
// except the public key id, which Razorpay Checkout needs):
//   RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET
import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

export function razorpayConfigured(): boolean {
  return Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
}

export function razorpayKeyId(): string {
  return process.env.RAZORPAY_KEY_ID ?? "";
}

// Creates a Razorpay order for an amount in rupees. Razorpay works in paise.
export async function createRazorpayOrder(amountRupees: number, receipt: string, notes?: Record<string, string>): Promise<{ id: string; amount: number; currency: string }> {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !secret) throw new Error("NOT_CONFIGURED");
  // Razorpay rejects amounts below 100 paise (₹1).
  if (!Number.isFinite(amountRupees) || Math.round(amountRupees * 100) < 100) throw new Error("AMOUNT_TOO_LOW");
  const res = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Basic " + Buffer.from(`${keyId}:${secret}`).toString("base64"),
    },
    body: JSON.stringify({ amount: Math.round(amountRupees * 100), currency: "INR", receipt: receipt.slice(0, 40), ...(notes ? { notes } : {}) }),
    cache: "no-store",
    // An unpaid Razorpay order costs nothing, so giving up on a slow answer is safe: the customer can try again.
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await res.json().catch(() => ({}))) as { id?: string; amount?: number; currency?: string; error?: { description?: string } };
  if (!res.ok || !data.id) throw new Error(data.error?.description || "Razorpay could not create the payment.");
  return { id: data.id, amount: Number(data.amount), currency: String(data.currency) };
}

function safeEqualHex(a: string, b: string): boolean {
  const x = Buffer.from(a, "utf8");
  const y = Buffer.from(b, "utf8");
  return x.length === y.length && timingSafeEqual(x, y);
}

// Checkout returns order id, payment id and signature. The signature is HMAC-SHA256(orderId|paymentId) with the key secret.
export function verifyPaymentSignature(orderId: string, paymentId: string, signature: string): boolean {
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret || !orderId || !paymentId || !signature) return false;
  const expected = createHmac("sha256", secret).update(`${orderId}|${paymentId}`).digest("hex");
  return safeEqualHex(expected, signature);
}

// Webhooks are signed with the webhook secret over the exact raw body.
export function verifyWebhookSignature(rawBody: string, signature: string): boolean {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !signature) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  return safeEqualHex(expected, signature);
}

// Reads a payment from Razorpay (server to server). Used to learn the amount actually paid, which the browser never
// reports: a verify call trusts this, not the request body. Returns null when Razorpay does not know the payment.
export interface RazorpayPaymentFacts {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: string;
}

export async function fetchRazorpayPayment(paymentId: string): Promise<RazorpayPaymentFacts | null> {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !secret) throw new Error("NOT_CONFIGURED");
  if (!/^pay_[A-Za-z0-9]{6,64}$/.test(paymentId)) return null;
  const res = await fetch(`https://api.razorpay.com/v1/payments/${paymentId}`, {
    headers: { Authorization: "Basic " + Buffer.from(`${keyId}:${secret}`).toString("base64") },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) return null;
  const data = (await res.json().catch(() => null)) as Partial<RazorpayPaymentFacts> | null;
  if (!data || typeof data.id !== "string" || typeof data.order_id !== "string") return null;
  return { id: data.id, order_id: data.order_id, amount: Number(data.amount), currency: String(data.currency ?? ""), status: String(data.status ?? "") };
}

// ---- Razorpay QR Codes (UPI), used for the rider's door QR on cash-on-delivery orders ----

export interface RazorpayQr {
  id: string;
  imageUrl: string;
  status: string;
  closeReason: string;
  paymentsReceived: number;
  amountPaise: number;
}

export class RazorpayQrError extends Error {
  httpStatus: number;
  /** Razorpay's own reason text (error code and description). Never the keys. For server logs only. */
  reason: string;
  constructor(message: string, httpStatus: number, reason = "") {
    super(message);
    this.httpStatus = httpStatus;
    this.reason = reason;
  }
}

const basicAuth = () => {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !secret) throw new RazorpayQrError("NOT_CONFIGURED", 0);
  return "Basic " + Buffer.from(`${keyId}:${secret}`).toString("base64");
};

function readQr(data: Record<string, unknown> | null): RazorpayQr | null {
  if (!data || typeof data.id !== "string") return null;
  return {
    id: data.id,
    imageUrl: typeof data.image_url === "string" ? data.image_url : "",
    status: String(data.status ?? ""),
    closeReason: String(data.close_reason ?? ""),
    paymentsReceived: Number(data.payments_count_received) || 0,
    amountPaise: Number(data.payment_amount) || 0,
  };
}

// One call to the QR Codes API. Errors carry the HTTP status and Razorpay's short reason text (never the keys).
async function qrCall(method: "GET" | "POST", path: string, body?: Record<string, unknown>): Promise<Record<string, unknown>> {
  let res: Response;
  try {
    res = await fetch(`https://api.razorpay.com/v1/payments/qr_codes${path}`, {
      method,
      headers: { Authorization: basicAuth(), ...(body ? { "Content-Type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
  } catch (e) {
    if (e instanceof RazorpayQrError) throw e;
    throw new RazorpayQrError("NETWORK", 0);
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const err = (data.error ?? {}) as Record<string, unknown>;
    const reason = `${String(err.code ?? "").slice(0, 40)} ${String(err.description ?? "").slice(0, 160)}`.trim();
    throw new RazorpayQrError("HTTP", res.status, reason);
  }
  return data;
}

/** A single-use, fixed-amount UPI QR. `amountPaise` is the exact order total; `closeBySec` is a unix time in seconds. */
export async function createUpiQr(input: { amountPaise: number; name: string; description: string; closeBySec: number; notes: Record<string, string> }): Promise<RazorpayQr> {
  const data = await qrCall("POST", "", {
    type: "upi_qr",
    name: input.name.slice(0, 40),
    usage: "single_use",
    fixed_amount: true,
    payment_amount: input.amountPaise,
    description: input.description.slice(0, 100),
    close_by: input.closeBySec,
    notes: input.notes,
  });
  const qr = readQr(data);
  if (!qr || !qr.imageUrl) throw new RazorpayQrError("BAD_RESPONSE", 0);
  return qr;
}

export async function getUpiQr(qrId: string): Promise<RazorpayQr> {
  if (!/^qr_[A-Za-z0-9]{6,40}$/.test(qrId)) throw new RazorpayQrError("BAD_ID", 0);
  const qr = readQr(await qrCall("GET", `/${qrId}`));
  if (!qr) throw new RazorpayQrError("BAD_RESPONSE", 0);
  return qr;
}

/** Closes the QR. A QR that is already closed (paid, expired or closed before) answers 400: the caller then reads it again. */
export async function closeUpiQr(qrId: string): Promise<RazorpayQr | null> {
  if (!/^qr_[A-Za-z0-9]{6,40}$/.test(qrId)) throw new RazorpayQrError("BAD_ID", 0);
  try {
    return readQr(await qrCall("POST", `/${qrId}/close`, {}));
  } catch (e) {
    if (e instanceof RazorpayQrError && e.httpStatus === 400) return null;
    throw e;
  }
}

/** The payments received on a QR (id, amount in paise, status). */
export async function listUpiQrPayments(qrId: string): Promise<{ id: string; amountPaise: number; status: string }[]> {
  if (!/^qr_[A-Za-z0-9]{6,40}$/.test(qrId)) throw new RazorpayQrError("BAD_ID", 0);
  const data = await qrCall("GET", `/${qrId}/payments`);
  const items = Array.isArray(data.items) ? (data.items as Record<string, unknown>[]) : [];
  return items.filter((p) => typeof p.id === "string").map((p) => ({ id: String(p.id), amountPaise: Number(p.amount), status: String(p.status ?? "") }));
}
