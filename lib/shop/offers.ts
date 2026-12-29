// Offer rules and promo codes, set by the admin (Firestore collection "offers"). Pure: no Firebase here, so the same
// rules run for the cart quote, for the order and in tests. Every number is checked again on read.

export const OFFER_CODE_PATTERN = /^[A-Z0-9_-]{3,20}$/;

export interface Offer {
  id: string;
  // The code a customer types. Null for an automatic offer, which needs no code.
  code: string | null;
  // Automatic offers apply to every eligible bag, with no code. The customer gets the best one.
  automatic: boolean;
  name: string;
  type: "flat" | "percent";
  value: number;
  maxDiscount: number | null;
  minSubtotal: number;
  category: string | null;
  startsAt: number | null;
  endsAt: number | null;
  enabled: boolean;
  perCustomerLimit: number;
  totalLimit: number | null;
  // Who and what the code is for. All optional: an offer saved before these existed is for everyone and everything.
  firstOrderOnly?: boolean;
  productIds?: string[];
  categories?: string[];
  // Customer account ids or 10-digit mobile numbers. Empty: everyone. Private: never sent to any app.
  customers?: string[];
  // False: the code takes nothing off items that already have a product discount or a flash price.
  combineWithDiscount?: boolean;
  // False: the code works, but the app does not list it (for example a code given to one partner).
  listed?: boolean;
}

export function normalizeCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const code = raw.trim().toUpperCase();
  return OFFER_CODE_PATTERN.test(code) ? code : null;
}

const int = (v: unknown, min: number, max: number): number | null =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null;

const strings = (v: unknown, max: number): string[] | null =>
  v === null || v === undefined ? [] : Array.isArray(v) && v.length <= max && v.every((x) => typeof x === "string" && x.length > 0 && x.length <= 140) ? (v as string[]) : null;

/** The 10 digits of an Indian mobile number, or null. */
export function phoneKey(v: unknown): string | null {
  const digits = typeof v === "string" ? v.replace(/\D/g, "") : "";
  return digits.length >= 10 ? digits.slice(-10) : null;
}

// A stored offer, or null when anything is missing or out of range (such an offer is never applied).
export function readOffer(id: string, raw: unknown): Offer | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as Record<string, unknown>;
  const automatic = d.automatic === true;
  const code = automatic ? null : normalizeCode(d.code);
  const name = typeof d.name === "string" && d.name.trim().length > 0 && d.name.length <= 60 ? d.name : null;
  const type = d.type === "flat" || d.type === "percent" ? d.type : null;
  const value = type === "percent" ? int(d.value, 1, 50) : type === "flat" ? int(d.value, 1, 5000) : null;
  const hasMax = d.maxDiscount !== null && d.maxDiscount !== undefined;
  const maxDiscount = hasMax ? int(d.maxDiscount, 1, 5000) : null;
  const minSubtotal = int(d.minSubtotal, 0, 50000);
  const category =
    d.category === null || d.category === undefined
      ? null
      : typeof d.category === "string" && d.category.length > 0 && d.category.length <= 60
        ? d.category
        : undefined;
  const startsAt = typeof d.startsAt === "number" && d.startsAt > 0 ? d.startsAt : null;
  const endsAt = typeof d.endsAt === "number" && d.endsAt > 0 ? d.endsAt : null;
  const perCustomerLimit = d.perCustomerLimit === undefined ? 1 : int(d.perCustomerLimit, 1, 20);
  const totalLimit = d.totalLimit === null || d.totalLimit === undefined ? null : int(d.totalLimit, 1, 100000);
  if ((!automatic && !code) || (automatic && d.code !== null && d.code !== undefined && d.code !== "") || !name || !type || value === null || minSubtotal === null || category === undefined || perCustomerLimit === null) return null;
  if (totalLimit === undefined) return null;
  if (type === "flat" && hasMax) return null;
  if (type === "percent" && hasMax && maxDiscount === null) return null;
  if (startsAt !== null && endsAt !== null && endsAt <= startsAt) return null;
  // A target that cannot be read refuses the offer: it must never quietly become an offer for everyone.
  const productIds = strings(d.productIds, 200);
  const categories = strings(d.categories, 50);
  const customers = strings(d.customers, 500);
  if (!productIds || !categories || !customers) return null;
  return {
    id, code, automatic, name, type, value, maxDiscount, minSubtotal, category, startsAt, endsAt, enabled: d.enabled === true, perCustomerLimit, totalLimit,
    firstOrderOnly: d.firstOrderOnly === true, productIds, categories, customers, combineWithDiscount: d.combineWithDiscount !== false, listed: d.listed !== false,
  };
}

export interface OfferLine {
  productId: string;
  category: string;
  total: number;
  // The line already has a product discount or a flash price.
  discounted?: boolean;
}

export interface OfferUsage {
  total: number;
  forCustomer: number;
  // For a first-order offer: the customer has an order already, or this phone number or device used a first-order offer.
  notFirstOrder?: boolean;
}

export interface OfferCustomer {
  uid: string | null;
  phone?: string | null;
}

/** Whether an offer kept for chosen customers is for this one. */
export function offerIsFor(offer: Offer, who: OfferCustomer): boolean {
  const list = offer.customers ?? [];
  if (list.length === 0) return true;
  const phone = phoneKey(who.phone);
  return list.some((c) => (who.uid !== null && c === who.uid) || (phone !== null && phoneKey(c) === phone));
}

const inOffer = (offer: Offer, l: OfferLine): boolean => {
  if (offer.category !== null && l.category !== offer.category) return false;
  const products = offer.productIds ?? [];
  const categories = offer.categories ?? [];
  return products.length + categories.length === 0 || products.includes(l.productId) || categories.includes(l.category);
};

export type OfferResult = { ok: true; discount: number; label: string } | { ok: false; error: string };

export function evaluateOffer(offer: Offer, lines: OfferLine[], now: number, usage: OfferUsage, who: OfferCustomer = { uid: null }): OfferResult {
  if (!offer.enabled) return { ok: false, error: "That coupon code is not valid." };
  if (!offerIsFor(offer, who)) return { ok: false, error: who.uid ? "This code is not for this account." : "Sign in to use this code." };
  if (offer.startsAt !== null && now < offer.startsAt) return { ok: false, error: "This offer has not started yet." };
  if (offer.endsAt !== null && now >= offer.endsAt) return { ok: false, error: "This offer has ended." };
  if (offer.totalLimit !== null && usage.total >= offer.totalLimit) return { ok: false, error: "This offer is fully used." };
  if (usage.forCustomer >= offer.perCustomerLimit) return { ok: false, error: "You have already used this code." };
  if (offer.firstOrderOnly && usage.notFirstOrder) return { ok: false, error: "This code is for your first order only." };
  const matching = lines.filter((l) => inOffer(offer, l));
  const eligible = offer.combineWithDiscount === false ? matching.filter((l) => !l.discounted) : matching;
  if (matching.length > 0 && eligible.length === 0) return { ok: false, error: "This code does not work on items that already have a discount." };
  const eligibleTotal = eligible.reduce((s, l) => s + l.total, 0);
  if (eligible.length === 0 || eligibleTotal <= 0) return { ok: false, error: "This code does not apply to the items in your bag." };
  if (eligibleTotal < offer.minSubtotal) {
    return { ok: false, error: `Minimum order ₹${offer.minSubtotal}. Add ₹${offer.minSubtotal - eligibleTotal} more${eligible.length < lines.length || offer.category !== null ? " of items this code covers" : ""} to use this code.` };
  }
  const raw = offer.type === "flat" ? offer.value : Math.floor((eligibleTotal * offer.value) / 100);
  const capped = offer.type === "percent" && offer.maxDiscount !== null ? Math.min(raw, offer.maxDiscount) : raw;
  const discount = Math.max(0, Math.min(capped, eligibleTotal));
  return { ok: true, discount, label: offerSentence(offer) };
}

// The plain-words line the customer sees, for example "20% off, up to ₹200, skincare, on orders above ₹699."
export function offerSentence(offer: Offer): string {
  const what = offer.type === "flat" ? `₹${offer.value} off` : `${offer.value}% off` + (offer.maxDiscount !== null ? `, up to ₹${offer.maxDiscount}` : "");
  const scope = offer.category ? ` on ${offer.category.toLowerCase()}` : (offer.productIds ?? []).length + (offer.categories ?? []).length > 0 ? " on selected items" : offer.firstOrderOnly ? " your first order" : "";
  const min = offer.minSubtotal > 0 ? ` on orders above ₹${offer.minSubtotal}` : "";
  return `${what}${scope}${min}.`;
}

// One candidate discount for a bag. source: a built-in code, a code the customer typed, or an automatic offer.
export interface BagCandidate {
  source: "builtin" | "code" | "auto";
  code: string | null;
  offerId: string | null;
  discount: number;
  label: string;
}

const PRIORITY: Record<BagCandidate["source"], number> = { builtin: 0, code: 1, auto: 2 };

// The one discount the customer gets: the largest. When two are equal, a code the customer chose wins over an automatic one.
export function chooseBest(candidates: BagCandidate[]): BagCandidate | null {
  let best: BagCandidate | null = null;
  for (const c of candidates) {
    if (c.discount <= 0) continue;
    if (!best || c.discount > best.discount || (c.discount === best.discount && PRIORITY[c.source] < PRIORITY[best.source])) best = c;
  }
  return best;
}
