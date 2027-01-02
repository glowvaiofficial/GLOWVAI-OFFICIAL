// The one place that decides what a bag is taken off. Used by the cart quote and by the order, so both give the same answer.
// Candidates: a code the customer typed and every automatic offer. The largest wins: one coupon per order.
// A code the customer typed that is not valid is an error (the order is not placed), as before.
import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { COUPON_MIN_ORDER, COUPON_VALUES } from "@/glowvai-app/shared/pricing-rules.mjs";
import { chooseBest, evaluateOffer, normalizeCode, offerIsFor, type BagCandidate, type Offer, type OfferLine } from "./offers";
import { findAutomaticOffers, findOfferByCode, listCodeOffers, offerUsage } from "./offerLookup";

export type ResolveResult = { ok: true; chosen: BagCandidate | null; offer: Offer | null; onceCode: string | null } | { ok: false; error: string; badCode?: boolean };

export interface BagInput {
  rawCode: string | null;
  lines: OfferLine[];
  uid: string | null;
  phone?: string | null;
  deviceId?: string | null;
  now: number;
  /** The first-order discount of the owner's bill rules. It then applies by itself, in place of the coupon FIRST. Left out for older apps. */
  firstOrderDiscount?: number;
}

const FIRST = "FIRST";
const firstOrderOffer = (value: number): Offer => ({ ...builtInOffer(FIRST)!, value, minSubtotal: 0 });

/**
 * The first-order coupon that comes with the shop (FIRST: ₹50 off a first order). It counts only while the admin has no
 * coupon of their own with that code: saving, pausing or deleting it in the admin replaces this one.
 */
export function builtInOffer(code: string): Offer | null {
  const value = (COUPON_VALUES as Record<string, number>)[code];
  if (value === undefined) return null;
  return {
    id: `builtin-${code.toLowerCase()}`, code, automatic: false, name: "First order", type: "flat", value, maxDiscount: null, minSubtotal: COUPON_MIN_ORDER, category: null,
    startsAt: null, endsAt: null, enabled: true, perCustomerLimit: 1, totalLimit: null, firstOrderOnly: true, productIds: [], categories: [], customers: [], combineWithDiscount: true, listed: true,
  };
}
const isBuiltIn = (o: Offer) => o.id.startsWith("builtin-");

export async function resolveBag(store: Firestore, input: BagInput): Promise<ResolveResult> {
  const candidates: BagCandidate[] = [];
  const offers = new Map<string, Offer>();
  const typed = input.rawCode && input.rawCode.trim() !== "" ? input.rawCode.trim().toUpperCase() : null;
  const check = async (offer: Offer) => evaluateOffer(offer, input.lines, input.now, await offerUsage(store, offer, input.uid, input), input);

  if (typed) {
    const code = normalizeCode(typed);
    const own = input.firstOrderDiscount !== undefined && code === FIRST;
    const offer = own ? (input.firstOrderDiscount! > 0 ? firstOrderOffer(input.firstOrderDiscount!) : null) : code ? ((await findOfferByCode(store, code)) ?? builtInOffer(code)) : null;
    if (!offer) return { ok: false, error: "That coupon code is not valid.", badCode: true };
    const verdict = await check(offer);
    if (!verdict.ok) return { ok: false, error: verdict.error, badCode: !offer.enabled || !offerIsFor(offer, input) };
    offers.set(offer.id, offer);
    const builtIn = isBuiltIn(offer);
    candidates.push({ source: builtIn ? "builtin" : "code", code: offer.code, offerId: builtIn ? null : offer.id, discount: verdict.discount, label: builtIn ? `₹${offer.value} off` : verdict.label });
  }

  for (const offer of await findAutomaticOffers(store)) {
    const verdict = await check(offer);
    if (!verdict.ok) continue;
    offers.set(offer.id, offer);
    candidates.push({ source: "auto", code: null, offerId: offer.id, discount: verdict.discount, label: verdict.label });
  }

  // Only for a signed-in customer: nobody else is known to be on a first order.
  if (input.firstOrderDiscount && input.uid && !offers.has(`builtin-${FIRST.toLowerCase()}`)) {
    const offer = firstOrderOffer(input.firstOrderDiscount);
    const verdict = await check(offer);
    if (verdict.ok) {
      offers.set(offer.id, offer);
      candidates.push({ source: "builtin", code: FIRST, offerId: null, discount: verdict.discount, label: "First order discount" });
    }
  }

  // What the order transaction must claim again (offerLookup.claimOfferTx), so a limit holds when many check out at once.
  const chosen = chooseBest(candidates);
  const offer = chosen ? ([...offers.values()].find((o) => (chosen.offerId ? o.id === chosen.offerId : o.code === chosen.code)) ?? null) : null;
  return { ok: true, chosen, offer, onceCode: null };
}

export interface AvailableCoupon {
  code: string;
  label: string;
  /** What it takes off this bag now; 0 when it cannot be used yet. */
  saving: number;
  /** Why it cannot be used yet (only a minimum order), or null. */
  reason: string | null;
  endsAt: number | null;
}

/** The coupons this customer can use on this bag, or could by adding more: best saving first. Hidden and private codes stay out. */
export async function availableCoupons(store: Firestore, input: Omit<BagInput, "rawCode">): Promise<AvailableCoupon[]> {
  const stored = await listCodeOffers(store);
  const offers = [...stored];
  for (const code of Object.keys(COUPON_VALUES)) if (!stored.some((o) => o.code === code)) offers.push(builtInOffer(code)!);
  // The first-order discount of the bill rules comes off by itself, so it is not listed as a code.
  const open = offers.filter((o) => (input.firstOrderDiscount === undefined || o.code !== FIRST) && o.enabled && o.listed !== false && (o.startsAt === null || input.now >= o.startsAt) && (o.endsAt === null || input.now < o.endsAt) && offerIsFor(o, input));
  const out: AvailableCoupon[] = [];
  for (const offer of open.slice(0, 20)) {
    const usage = await offerUsage(store, offer, input.uid, input);
    // With no minimum it is either usable or not for this customer or bag; with one, the customer is told what is missing.
    const now = evaluateOffer(offer, input.lines, input.now, usage, input);
    const later = now.ok ? now : evaluateOffer({ ...offer, minSubtotal: 0 }, input.lines, input.now, usage, input);
    if (!later.ok) continue;
    out.push({ code: offer.code!, label: offerLabel(offer), saving: now.ok ? now.discount : 0, reason: now.ok ? null : now.error, endsAt: offer.endsAt });
  }
  return out.sort((a, b) => b.saving - a.saving || a.code.localeCompare(b.code));
}

const offerLabel = (o: Offer): string => {
  const what = o.type === "flat" ? `₹${o.value} off` : `${o.value}% off${o.maxDiscount !== null ? `, up to ₹${o.maxDiscount}` : ""}`;
  const on = o.firstOrderOnly ? " your first order" : "";
  return `${what}${on}${o.minSubtotal > 0 ? `, on orders above ₹${o.minSubtotal}` : ""}`;
};
