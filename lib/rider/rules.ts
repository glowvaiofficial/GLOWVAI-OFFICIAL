// Rules for riders and staff: who may assign an order, what a partner may do with an assigned order, the COD amount check,
// what the partner list shows, and what the customer may see about a delivery. Pure functions only, so the tests cover
// the exact rules the routes apply inside their transactions.

export type Doc = Record<string, unknown>;

export const ASSIGNABLE_STATUSES = ["READY_FOR_PICKUP", "PACKED"] as const;
export const OPEN_STATUSES = ["READY_FOR_PICKUP", "PACKED", "OUT_FOR_DELIVERY"] as const;
export const OUT = "OUT_FOR_DELIVERY";
export const DELIVERED = "DELIVERED";
export const DELIVERY_FAILED = "DELIVERY_FAILED";
export const RETURNED_TO_STORE = "RETURNED_TO_STORE";
export const LOCATION_TTL_MS = 15 * 60_000;
export const MAX_COD_RUPEES = 100_000;

export const EXCEPTION_REASONS = ["CUSTOMER_NO_CODE", "CODE_NOT_WORKING", "PAYMENT_FAILED"] as const;
export type ExceptionReason = (typeof EXCEPTION_REASONS)[number];

export interface Rejection {
  ok: false;
  code: string;
  status: number;
  message: string;
}
export type Verdict = { ok: true; transition?: boolean } | Rejection;

const str = (v: unknown) => (typeof v === "string" ? v : "");
const reject = (code: string, status: number, message: string): Rejection => ({ ok: false, code, status, message });

export const isStaffCancelled = (overlay: Doc | null | undefined) => str(overlay?.fulfilment).toUpperCase() === "CANCELLED";
export const isCancelled = (order: Doc, overlay: Doc | null | undefined) => str(order.status) === "CANCELLED" || isStaffCancelled(overlay);

export function isAssignedTo(order: Doc, partnerId: string): boolean {
  return typeof order.deliveryPartnerId === "string" && order.deliveryPartnerId !== "" && order.deliveryPartnerId === partnerId;
}

/** Staff: may this order be given to this partner? One partner per order, and the partner must be active. */
export function canAssign(order: Doc, overlay: Doc | null | undefined, partner: { id: string; active: boolean }): Verdict {
  if (!partner.active) return reject("PARTNER_INACTIVE", 409, "This delivery partner is not active.");
  if (isCancelled(order, overlay)) return reject("ORDER_CANCELLED", 409, "This order was cancelled.");
  if (!(ASSIGNABLE_STATUSES as readonly string[]).includes(str(order.status))) {
    return reject("INVALID_STATE", 409, "Only orders that are ready for pickup or packed can be assigned.");
  }
  const current = str(order.deliveryPartnerId);
  if (current && current !== partner.id) return reject("ALREADY_ASSIGNED", 409, "This order already has a delivery partner. Unassign it first.");
  if (current === partner.id) return { ok: true };
  return { ok: true, transition: true };
}

/** Staff: may this order be taken back from its partner? Not once it is out for delivery. */
export function canUnassign(order: Doc, overlay: Doc | null | undefined): Verdict {
  if (!str(order.deliveryPartnerId)) return reject("NOT_ASSIGNED", 409, "This order has no delivery partner.");
  if (isCancelled(order, overlay)) return reject("ORDER_CANCELLED", 409, "This order was cancelled.");
  if (str(order.status) === OUT) return reject("INVALID_STATE", 409, "This order is already out for delivery.");
  return { ok: true, transition: true };
}

/** Partner: starts the delivery. Allowed only for an order assigned to this partner, from READY_FOR_PICKUP or PACKED. */
export function planStart(order: Doc, overlay: Doc | null | undefined, partnerId: string): Verdict {
  if (!isAssignedTo(order, partnerId)) return reject("NOT_FOUND", 404, "We could not find that delivery.");
  if (isCancelled(order, overlay)) return reject("ORDER_CANCELLED", 409, "This order was cancelled.");
  const status = str(order.status);
  if (status === OUT) return { ok: true, transition: false };
  if (!(ASSIGNABLE_STATUSES as readonly string[]).includes(status)) {
    return reject("INVALID_STATE", 409, "This delivery cannot be started right now.");
  }
  return { ok: true, transition: true };
}

/** Partner: an order is open for delivery actions only while it is out for delivery and assigned to them. */
export function planDeliveryAction(order: Doc, overlay: Doc | null | undefined, partnerId: string): Verdict {
  if (!isAssignedTo(order, partnerId)) return reject("NOT_FOUND", 404, "We could not find that delivery.");
  if (isCancelled(order, overlay)) return reject("ORDER_CANCELLED", 409, "This order was cancelled.");
  if (str(order.status) !== OUT) return reject("INVALID_STATE", 409, "Start the delivery first.");
  return { ok: true };
}

/** Partner: the exception path. Refused while an open exception already waits for staff. */
export function planException(order: Doc, overlay: Doc | null | undefined, partnerId: string, reason?: string): Verdict {
  const base = planDeliveryAction(order, overlay, partnerId);
  if (!base.ok) return base;
  const open = (order.deliveryException ?? null) as Doc | null;
  // "Customer could not pay" may follow an open code exception: it is a different problem for staff.
  if (reason === "PAYMENT_FAILED" && open && str(open.reason) !== "PAYMENT_FAILED") return { ok: true };
  if (open && str(open.status) === "OPEN") return reject("EXCEPTION_OPEN", 409, "A delivery exception is already waiting for review.");
  return { ok: true };
}

/** Order-level check of the COD cash amount: whole rupees, equal to the order total. */
export function cashVerdict(order: Doc, overlay: Doc | null | undefined, partnerId: string, amount: unknown): Verdict {
  const base = planDeliveryAction(order, overlay, partnerId);
  if (!base.ok) return base;
  const payment = (order.payment ?? {}) as Doc;
  // A paid QR forbids cash. A QR that may still be paid must be closed first (the cash route does that before this check).
  if (qrStateRaw(order) === "PAID") return reject("ALREADY_PAID_BY_QR", 409, "The customer already paid by UPI QR. Do not take cash.");
  if (qrStateRaw(order) === "WAITING") return reject("QR_ACTIVE", 409, "A QR is still open for this order. Cancel the QR first, then take cash.");
  if (str(payment.method).toUpperCase() !== "COD") return reject("NOT_COD", 409, "This order is already paid online.");
  if (order.cashCollectedAt) return reject("ALREADY_RECORDED", 409, "Cash for this order is already recorded.");
  const total = cashTotal(order);
  if (total === null) return reject("NO_TOTAL", 409, "This order has no total to collect.");
  // After a split, the cash for the rest of the order is the part the QR did not cover.
  const split = splitOf(order);
  const expected = split ? split.qrRupees : total;
  if (!isWholeRupees(amount) || amount !== expected) return reject("AMOUNT_MISMATCH", 400, split ? `The rest to collect is Rs ${expected}. Check the amount and try again.` : "The amount does not match the order total. Check the amount and try again.");
  return { ok: true };
}

/** A split COD payment: part cash (already taken) and the rest by UPI QR. */
export function splitOf(order: Doc): { cashRupees: number; qrRupees: number } | null {
  const s = order.codSplit as Doc | undefined;
  return s && isWholeRupees(s.cashRupees) && isWholeRupees(s.qrRupees) ? { cashRupees: s.cashRupees, qrRupees: s.qrRupees } : null;
}

/** Partner: part of the total is taken in cash now, the rest goes to the QR. Cash is more than 0 and less than the total. */
export function splitVerdict(order: Doc, overlay: Doc | null | undefined, partnerId: string, amount: unknown, now: number): Verdict {
  const base = planDeliveryAction(order, overlay, partnerId);
  if (!base.ok) return base;
  const payment = (order.payment ?? {}) as Doc;
  if (qrStateRaw(order) === "PAID") return reject("ALREADY_PAID_BY_QR", 409, "The customer already paid by UPI QR. Do not take cash.");
  if (str(payment.method).toUpperCase() !== "COD") return reject("NOT_COD", 409, "This order is already paid online.");
  if (order.cashCollectedAt) return reject("ALREADY_RECORDED", 409, "Cash for this order is already recorded.");
  if (splitOf(order)) return reject("SPLIT_RECORDED", 409, "The cash part is already recorded. Show the QR for the rest.");
  if (!order.riderArrivedAt) return reject("INVALID_STATE", 409, "Mark that you have arrived before you take payment.");
  const q = order.codQr as Doc | undefined;
  if (q && str(q.state) === "WAITING" && Number(q.expiresAt) > now) return reject("QR_ACTIVE", 409, "A QR is still open for the full amount. Cancel the QR first, then split the payment.");
  const total = cashTotal(order);
  if (total === null) return reject("NO_TOTAL", 409, "This order has no total to collect.");
  if (!isWholeRupees(amount) || amount >= total) return reject("AMOUNT_MISMATCH", 400, `Enter the cash you received, from Rs 1 to Rs ${total - 1}.`);
  return { ok: true };
}

export function isWholeRupees(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v > 0 && v <= MAX_COD_RUPEES;
}

/** The total the customer pays on delivery (pricing.grandTotal), or null when it is missing. */
export function cashTotal(order: Doc): number | null {
  const total = (order.pricing as Doc | undefined)?.grandTotal;
  return isWholeRupees(total) ? total : null;
}

/** The delivery code check: the code must match and the code must not be locked. */
export function codeOpen(order: Doc, now: number): { locked: boolean; retryAfterMs: number } {
  const code = (order.deliveryCode ?? null) as Doc | null;
  const lockedUntil = typeof code?.lockedUntil === "number" ? code.lockedUntil : 0;
  return lockedUntil > now ? { locked: true, retryAfterMs: lockedUntil - now } : { locked: false, retryAfterMs: 0 };
}

export function itemsCount(order: Doc): number {
  const items = Array.isArray(order.items) ? order.items : [];
  return items.reduce((sum: number, it) => sum + (Math.floor(Number((it as Doc)?.quantity)) || 0), 0);
}

/** The stored state of the order's door QR ("" when there is none). */
export function qrStateRaw(order: Doc): string {
  return str(((order.codQr ?? {}) as Doc).state);
}

export function paymentView(order: Doc): { method: "COD" | "ONLINE"; amountToCollect: number | null; paid: boolean; split: { cashRupees: number; qrRupees: number } | null } {
  const payment = (order.payment ?? {}) as Doc;
  // A COD order paid by the door QR reads as prepaid: nothing to collect, and its money is not rider cash.
  const qrPaid = str(payment.method).toUpperCase() === "UPI_QR" && str(payment.status).toUpperCase() === "PAID" && qrStateRaw(order) === "PAID";
  const online = str(payment.method).toUpperCase() === "ONLINE" || qrPaid;
  const paid = online && str(payment.status).toUpperCase() === "PAID";
  const split = splitOf(order);
  return { method: online ? "ONLINE" : "COD", amountToCollect: online ? null : split ? split.qrRupees : cashTotal(order), paid, split };
}

/** One row of the partner's list. Only what the list needs: no name, phone or full address. */
export function assignmentView(order: Doc, overlay: Doc | null | undefined) {
  const address = (order.shippingAddress ?? {}) as Doc;
  const payment = paymentView(order);
  const exception = (order.deliveryException ?? null) as Doc | null;
  return {
    orderId: str(order.orderId) || "",
    status: str(order.status),
    itemsCount: itemsCount(order),
    area: str(address.area),
    pincode: str(address.pincode),
    payment: { method: payment.method, amountToCollect: payment.amountToCollect, paid: payment.paid },
    cashCollected: Boolean(order.cashCollectedAt),
    exceptionOpen: Boolean(exception && str(exception.status) === "OPEN"),
    cancelled: isCancelled(order, overlay),
  };
}

/** Item names and quantities for the handover checklist (names cut to 80 characters, at most 30 lines). */
export function itemsList(order: Doc): { name: string; quantity: number }[] {
  const items = Array.isArray(order.items) ? order.items : [];
  return items
    .map((it) => ({ name: (str((it as Doc)?.productName) || str((it as Doc)?.title) || "Item").slice(0, 80), quantity: Math.floor(Number((it as Doc)?.quantity)) || 0 }))
    .filter((it) => it.quantity > 0)
    .slice(0, 30);
}

/** A map point rounded to 5 decimals (about 1 m), or null when it is missing or not a valid position. */
export function roundedPoint(c: { lat: number; lng: number } | null): { lat: number; lng: number } | null {
  return c ? { lat: Math.round(c.lat * 1e5) / 1e5, lng: Math.round(c.lng * 1e5) / 1e5 } : null;
}

/**
 * The customer's delivery pin, for the rider of a picked-up delivery only (status OUT_FOR_DELIVERY). The customer app
 * saves it on the order as `customerLocation {lat, lng}` at checkout; an address with `coordinates` or `lat/lng` is read
 * as a second choice. Rounded to 5 decimals.
 */
export function customerPoint(order: Doc): { lat: number; lng: number } | null {
  if (str(order.status) !== OUT) return null;
  return roundedPoint(dropCoords(order));
}

/** What the partner sees after "Start delivery": the address and the customer's first name, and the phone when there is one. */
export function deliveryDetailsView(order: Doc) {
  const address = (order.shippingAddress ?? {}) as Doc;
  const fullName = str(order.customerName) || str(address.recipientName);
  const phone = str(order.customerPhone) || str(address.phoneNumber);
  return {
    orderId: str(order.orderId),
    status: str(order.status),
    customerFirstName: fullName.trim().split(/\s+/)[0] ?? "",
    fullAddress: str(address.fullAddress) || str(address.streetAddress),
    landmark: str(address.landmark),
    // The customer's note for the delivery partner ("leave at the gate"), "" when there is none.
    deliveryInstructions: str(order.deliveryInstructions).slice(0, 200),
    area: str(address.area),
    city: str(address.city),
    pincode: str(address.pincode),
    customerPhone: /^[6-9]\d{9}$/.test(phone) ? phone : null,
    payment: paymentView(order),
    itemsCount: itemsCount(order),
    cashCollected: Boolean(order.cashCollectedAt),
    exceptionOpen: Boolean((order.deliveryException as Doc | undefined)?.status === "OPEN"),
    items: itemsList(order),
    customerPoint: customerPoint(order),
    departed: Boolean(order.riderDepartedAt),
    arrived: Boolean(order.riderArrivedAt),
    paidByQr: qrStateRaw(order) === "PAID",
  };
}

/** Rounds a coordinate to 3 decimal places (about 100 m). What a customer may see. */
export function roundCoord(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export function validCoords(lat: unknown, lng: unknown): lat is number {
  return typeof lat === "number" && typeof lng === "number" && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}

/** The stored last point, if it is still fresh. Null when it is missing, expired, or belongs to another partner. */
export function freshLocation(doc: Doc | null | undefined, partnerId: string, now: number, decimals = 3): { lat: number; lng: number; updatedAt: number } | null {
  if (!doc || str(doc.partnerId) !== partnerId) return null;
  const expiresAt = typeof doc.expiresAt === "number" ? doc.expiresAt : 0;
  if (typeof doc.lat !== "number" || typeof doc.lng !== "number" || !validCoords(doc.lat, doc.lng) || expiresAt <= now) return null;
  const f = 10 ** decimals;
  return { lat: Math.round(doc.lat * f) / f, lng: Math.round(doc.lng * f) / f, updatedAt: typeof doc.updatedAt === "number" ? doc.updatedAt : now };
}

/** Customer view of the rider's position: only while the order is out, the point is fresh, and it is rounded. */
export function customerLocation(order: Doc, doc: Doc | null | undefined, now: number): { lat: number; lng: number; updatedAt: number } | null {
  if (str(order.status) !== OUT) return null;
  const partnerId = str(order.deliveryPartnerId);
  if (!partnerId) return null;
  return freshLocation(doc, partnerId, now, 5);
}

export function locationDoc(partnerId: string, lat: number, lng: number, accuracy: number | null, now: number): Doc {
  return {
    partnerId,
    lat,
    lng,
    accuracy,
    updatedAt: now,
    expiresAt: now + LOCATION_TTL_MS,
  };
}

/** Free-text note from the partner: trimmed, one line, at most 200 characters, never markup. */
export function cleanNote(v: unknown): string {
  return (typeof v === "string" ? v : "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
}

// ---- Delivery partner portal rules (pure) ----

export const FAILURE_REASONS = ["CUSTOMER_UNREACHABLE", "ADDRESS_WRONG", "REFUSED", "OTHER"] as const;
export type FailureReason = (typeof FAILURE_REASONS)[number];
export const DECLINE_REASONS = ["TOO_FAR", "VEHICLE_PROBLEM", "OFF_DUTY", "OTHER"] as const;
export type DeclineReason = (typeof DECLINE_REASONS)[number];
export const ISSUE_TYPES = ["ORDER", "PAYMENT", "SAFETY", "APP", "OTHER"] as const;
export type IssueType = (typeof ISSUE_TYPES)[number];
export const PICKUP_STATUSES = ASSIGNABLE_STATUSES;
export const MAX_PROOF_CHARS = 140_000;
const IST_OFFSET_MS = 330 * 60_000;

export interface Rates {
  base: number;
  perKm: number;
  incentive: number;
}
export const NO_RATES: Rates = { base: 0, perKm: 0, incentive: 0 };

const rupee = (v: unknown, max: number) => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.min(Math.round(n * 100) / 100, max) : 0;
};

/** The admin's saved rates, cleaned. Anything missing or invalid is 0. */
export function cleanRates(doc: Doc | null | undefined): Rates {
  return { base: rupee(doc?.base, 5000), perKm: rupee(doc?.perKm, 500), incentive: rupee(doc?.incentive, 5000) };
}

/** What one delivered job earns: base + per-km x distance + incentive, rounded to whole paise. */
export function earningFor(rates: Rates, km: number | null): { amount: number; base: number; distance: number; incentive: number } {
  const distance = km !== null && km > 0 ? Math.round(rates.perKm * Math.min(km, 100) * 100) / 100 : 0;
  const amount = Math.round((rates.base + distance + rates.incentive) * 100) / 100;
  return { amount, base: rates.base, distance, incentive: rates.incentive };
}

/** Indian calendar day (YYYY-MM-DD) of a timestamp. */
export function istDay(ts: number): string {
  return new Date(ts + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** The Monday (YYYY-MM-DD, IST) that starts the settlement week of a timestamp. */
export function weekKey(ts: number): string {
  const d = new Date(ts + IST_OFFSET_MS);
  const back = (d.getUTCDay() + 6) % 7;
  return new Date(d.getTime() - back * 86_400_000).toISOString().slice(0, 10);
}

export function maskPhoneLast4(last4: unknown): string {
  return typeof last4 === "string" && /^\d{4}$/.test(last4) ? `+91 ******${last4}` : "On file";
}

export function maskPhone(phone: unknown): string {
  const d = typeof phone === "string" ? phone.replace(/\D/g, "").slice(-10) : "";
  return d.length === 10 ? `${d.slice(0, 2)}••••••${d.slice(8)}` : "";
}

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Straight-line distance x 1.3 for roads, at 20 km/h in the city. A hint only. */
export function etaMinutes(km: number): number {
  return Math.max(3, Math.round(((km * 1.3) / 20) * 60));
}

export function coordsOf(doc: Doc | null | undefined): { lat: number; lng: number } | null {
  if (!doc) return null;
  const c = (doc.coordinates ?? doc.coords ?? doc) as Doc;
  const lat = Number(c.latitude ?? c.lat);
  const lng = Number(c.longitude ?? c.lng);
  return validCoords(lat, lng) ? { lat, lng } : null;
}

/** Where the order goes: the pin saved at checkout (`customerLocation`), else one on the address itself. For distances only. */
export const dropCoords = (order: Doc): { lat: number; lng: number } | null =>
  coordsOf((order.customerLocation ?? null) as Doc | null) ?? coordsOf((order.shippingAddress ?? null) as Doc | null);

/** Google Maps directions to the point (or to the typed address when there is no point). Google Maps is the only map link. */
export function mapLinks(query: string, c: { lat: number; lng: number } | null) {
  const destination = c ? `${c.lat},${c.lng}` : encodeURIComponent(query.slice(0, 200));
  return { google: `https://www.google.com/maps/dir/?api=1&destination=${destination}` };
}

/** Partner: accept the job. Only an order assigned to them that has not left the store. */
export function planAccept(order: Doc, overlay: Doc | null | undefined, partnerId: string): Verdict {
  if (!isAssignedTo(order, partnerId)) return reject("NOT_FOUND", 404, "We could not find that delivery.");
  if (isCancelled(order, overlay)) return reject("ORDER_CANCELLED", 409, "This order was cancelled.");
  if (!(ASSIGNABLE_STATUSES as readonly string[]).includes(str(order.status))) return reject("INVALID_STATE", 409, "This delivery has already started.");
  return { ok: true, transition: !order.riderAcceptedAt };
}

/** Partner: decline the job. Same window as accept; refused once the order is out. */
export const planDecline = planAccept;

/** A proof photo must be a small JPEG data URL. */
export function validProof(v: unknown): v is string {
  return typeof v === "string" && v.length <= MAX_PROOF_CHARS && /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/=]+$/.test(v);
}

/** Cash must be recorded (or the door QR paid) before a COD order is completed. */
export function cashPending(order: Doc): boolean {
  return paymentView(order).method === "COD" && !order.cashCollectedAt && qrStateRaw(order) !== "PAID";
}

// ---- COD cash in hand (pure) ----
// riderCollections/{orderId}: the cash a partner recorded (amount). The admin's "record deposit" adds to `deposited` on the
// oldest collections first (first in, first out) and sets depositedAt when a collection is fully covered. No bank data.

export interface CashSummary {
  collected: number;
  deposited: number;
  balance: number;
  orders: number;
  pendingOrders: number;
}

export function cashSummary(collections: Doc[]): CashSummary {
  let collected = 0;
  let deposited = 0;
  let pendingOrders = 0;
  for (const c of collections) {
    const amount = typeof c.amount === "number" && Number.isFinite(c.amount) ? c.amount : 0;
    const dep = Math.min(amount, typeof c.deposited === "number" && Number.isFinite(c.deposited) ? Math.max(0, c.deposited) : 0);
    collected += amount;
    deposited += dep;
    if (dep < amount) pendingOrders += 1;
  }
  return { collected, deposited, balance: collected - deposited, orders: collections.length, pendingOrders };
}
