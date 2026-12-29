// The one place that decides what a bag is taken off. Used by the cart quote and by the order, so both give the same answer.
// Candidates: a built-in code, a code the customer typed (an admin offer), and every automatic offer. The largest wins.
// A code the customer typed that is not valid is an error (the order is not placed), as before.
import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { COUPON_MIN_ORDER, COUPON_VALUES } from "@/glowvai-app/shared/pricing-rules.mjs";
import { chooseBest, evaluateOffer, normalizeCode, type BagCandidate, type Offer, type OfferLine } from "./offers";
import { builtInUsedByCustomer, findAutomaticOffers, findOfferByCode, offerUsage } from "./offerLookup";

export type ResolveResult = { ok: true; chosen: BagCandidate | null; offer: Offer | null; onceCode: string | null } | { ok: false; error: string };

export async function resolveBag(
  store: Firestore,
  input: { rawCode: string | null; lines: OfferLine[]; uid: string | null; now: number },
): Promise<ResolveResult> {
  const subtotal = input.lines.reduce((s, l) => s + l.total, 0);
  const candidates: BagCandidate[] = [];
  const offers = new Map<string, Offer>();
  const typed = input.rawCode && input.rawCode.trim() !== "" ? input.rawCode.trim().toUpperCase() : null;

  if (typed) {
    const builtIn = (COUPON_VALUES as Record<string, number>)[typed];
    if (builtIn !== undefined) {
      // Built-in codes: once per customer, on an item total of at least COUPON_MIN_ORDER.
      if (subtotal < COUPON_MIN_ORDER) return { ok: false, error: `Add ₹${COUPON_MIN_ORDER - subtotal} more to use this code.` };
      if (input.uid && (await builtInUsedByCustomer(store, typed, input.uid))) return { ok: false, error: "You have already used this code." };
      candidates.push({ source: "builtin", code: typed, offerId: null, discount: Math.min(builtIn, subtotal), label: `₹${builtIn} off` });
    } else {
      const code = normalizeCode(typed);
      const offer = code ? await findOfferByCode(store, code) : null;
      if (!offer) return { ok: false, error: "That coupon code is not valid." };
      const usage = await offerUsage(store, offer, input.uid);
      const verdict = evaluateOffer(offer, input.lines, input.now, usage);
      if (!verdict.ok) return { ok: false, error: verdict.error };
      offers.set(offer.id, offer);
      candidates.push({ source: "code", code: offer.code, offerId: offer.id, discount: verdict.discount, label: verdict.label });
    }
  }

  for (const offer of await findAutomaticOffers(store)) {
    const usage = await offerUsage(store, offer, input.uid);
    const verdict = evaluateOffer(offer, input.lines, input.now, usage);
    if (!verdict.ok) continue;
    offers.set(offer.id, offer);
    candidates.push({ source: "auto", code: null, offerId: offer.id, discount: verdict.discount, label: verdict.label });
  }

  // What the order transaction must claim again (offerLookup.claimOfferTx), so a limit holds when many check out at once.
  const chosen = chooseBest(candidates);
  return {
    ok: true,
    chosen,
    offer: (chosen?.offerId ? offers.get(chosen.offerId) : null) ?? null,
    onceCode: chosen?.source === "builtin" ? chosen.code : null,
  };
}
