import { NextRequest } from "next/server";
import { clientIp, customerFrom, db, json, limitByIp } from "@/lib/shop/server";
import { resolveBag } from "@/lib/shop/offerResolve";
import { TOO_MANY_CODES, couponGuessingBlocked, noteWrongCoupon } from "@/lib/shop/couponAttempts";
import { priceBag } from "@/lib/shop/pricedBag";
import { billDeliveryFee, billShownBy } from "@/lib/shop/bill";
import { readBillRules } from "@/lib/shop/billStore";
import { deviceIdOf } from "@/lib/shop/privacy/rules";
import { parseCartLines } from "@/lib/shop/variants";
import { giftsInUse } from "@/lib/delivery/rules";
import { readDeliveryRules } from "@/lib/delivery/rulesStore";
import { giftView } from "@/lib/shop/gifts";
import { readGiftDue } from "@/lib/shop/giftsStore";

export const dynamic = "force-dynamic";

// What the bag is taken off right now: product discounts and flash sales, then the best of a typed code and the automatic
// offers. Worked out from catalogue prices, never from the phone, and by the same rules as the order. The code is optional:
// with no code, the automatic offers still apply. Public, rate limited; wrong codes have their own limit. Lines are product
// id, variant id and quantity.
export async function POST(req: NextRequest) {
  const limited = limitByIp(req, "offer-quote", 60);
  if (limited) return limited;
  const body = (await req.json().catch(() => null)) as { code?: unknown; lines?: unknown } | null;
  if (!body) return json({ ok: false, error: "Invalid request." }, 400);
  const rawCode = typeof body.code === "string" && body.code.trim() !== "" ? body.code.trim() : null;
  if (rawCode !== null && rawCode.length > 40) return json({ ok: false, error: "That coupon code is not valid." }, 400);
  const parsed = parseCartLines(Array.isArray(body.lines) ? body.lines : [], 20);
  if (!parsed.ok) return json({ ok: false, error: parsed.error }, 400);

  const store = db();
  const now = Date.now();
  const customer = await customerFrom(req).catch(() => null);
  const uid = customer?.uid ?? null;
  const ip = clientIp(req);
  if (rawCode && (await couponGuessingBlocked(store, uid, ip, now))) return json({ ok: false, error: TOO_MANY_CODES }, 429);

  // An app that shows the owner's bill rules gets the bill worked out with today's ones.
  const bill = billShownBy(req.headers) ? await readBillRules(store, now) : null;
  const bag = await priceBag(store, parsed.lines, uid, now, bill);
  if (!bag.ok) return json({ ok: false, error: bag.error }, bag.status);
  const small = `Orders under ₹${bill?.noDiscountBelow} don't get discounts.`;
  if (!bag.discountsAllowed && rawCode) return json({ ok: false, error: small }, 400);
  const result = bag.discountsAllowed
    ? await resolveBag(store, { rawCode, lines: bag.lines, uid, phone: customer?.phone ?? null, deviceId: deviceIdOf(req.headers), now, ...(bill ? { firstOrderDiscount: bill.firstOrderDiscount } : {}) })
    : ({ ok: true, chosen: null } as const);
  if (!result.ok) {
    if (result.badCode) await noteWrongCoupon(store, uid, ip, now);
    return json({ ok: false, error: result.error }, 400);
  }
  const c = result.chosen;
  // The free gift this customer's next order gets. A failed read leaves it out of the cart; the order still carries it.
  const delivery = uid ? await readDeliveryRules(store, now) : null;
  const gift = uid && delivery && giftsInUse(delivery) ? await readGiftDue(store, uid, delivery).catch(() => null) : null;
  return json({
    ok: true,
    subtotal: bag.subtotal,
    flashSavings: bag.flashSavings,
    items: bag.items,
    ...(gift ? { gift: giftView(gift.reasons) } : {}),
    chosen: c ? { source: c.source, code: c.code, offerId: c.offerId, discount: c.discount, label: c.label } : null,
    ...(bill ? { bill: { rules: bill, discountsAllowed: bag.discountsAllowed, deliveryFee: billDeliveryFee(bill, bag.subtotal - (c?.discount ?? 0)) } } : {}),
  });
}
